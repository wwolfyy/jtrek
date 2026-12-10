#!/usr/bin/env node

/**
 * tools/driver/cli.js — the command that runs the driver against one project.
 *
 * Usage: node tools/driver/cli.js --project <dir> [options]
 *
 * It reads the options and the roles, connects the loop in `loop.js` to the coder's harness and
 * the real project, and prints what happened. The roles say which harness and which model do each
 * job, and `../harness/roles.js` reads them from `.driver/config.json` in the project. Every event is also appended to `.driver/log.ndjson` in the project,
 * one JSON object per line, which is what the owner reads in the morning.
 */

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createLogger } from '../../src/logger.js';
import { configPath, harnessOf, readRoles } from '../harness/roles.js';
import { runDriver } from './loop.js';
import { openProject } from './project.js';
import { AUTONOMY_LEVELS, resumePrompt, startPrompt } from './prompts.js';

const logger = createLogger('driver');

const HELP = `Usage: node tools/driver/cli.js --project <dir> [options]

Runs one agent session per task in the queue, one after another, until the queue is empty or a
limit is reached. To pause it between sessions, create the file .driver/PAUSE in the project.

Which harness and which model do the work is read from .driver/config.json in the project, for
example {"coder": {"harness": "codex", "model": "..."}, "standin": {"harness": "claude"}}.
Without that file the coder runs on claude and the stand-in on codex, each on its default model.

  --project <dir>          The project to work in. It must be a git repository that uses jtrek.
  --queue <file>           The queue: one record id per line. Default: <project>/.driver/queue.txt
  --max-sessions <n>       Stop after this many sessions, resumes included. Default: 20
  --max-minutes <n>        Stop after this many minutes in total. Default: 480
  --session-minutes <n>    End a session that runs longer than this. Default: 45
  --max-usd <n>            Stop once the sessions have cost this much. Default: no limit.
                           Only a coder on claude reports its cost, so this is refused on codex.
  --max-not-done <n>       Stop after this many tasks in a row that did not finish. Default: 3
  --jtrek <command>        How to run jtrek. Default: jtrek

The owner's stand-in answers a session's questions from a guide the owner wrote. It is in use
when the guide exists, and every question and answer is appended to .driver/questions.md.

  --guide <file>           The owner's guide. Default: <project>/.driver/guide.md
  --autonomy <level>       How much the coder settles by itself: low or high. Default: high
                           low:  every question the coder would ask the owner goes to the stand-in.
                           high: the coder reads the guide itself, and consults the stand-in only
                                 when nothing written answers a question whose wrong answer would
                                 be expensive to redo.
                           A choice that is hard to undo or costs money goes to the owner at both.
`;

/** Reads a numeric option, and throws when the value is not a positive number. */
function positiveNumber(name, value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`--${name} needs a positive number, and "${value}" is not one.`);
  }
  return number;
}

function readOptions(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      project: { type: 'string' },
      queue: { type: 'string' },
      'max-sessions': { type: 'string', default: '20' },
      'max-minutes': { type: 'string', default: '480' },
      'session-minutes': { type: 'string', default: '45' },
      'max-usd': { type: 'string' },
      'max-not-done': { type: 'string', default: '3' },
      jtrek: { type: 'string', default: 'jtrek' },
      guide: { type: 'string' },
      autonomy: { type: 'string', default: 'high' },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) return { help: true };
  if (!values.project) throw new Error('--project is required. Run with --help for the options.');

  if (!AUTONOMY_LEVELS.includes(values.autonomy)) {
    throw new Error(`--autonomy is ${AUTONOMY_LEVELS.join(' or ')}, and "${values.autonomy}" is neither.`);
  }

  const root = path.resolve(values.project);
  return {
    autonomy: values.autonomy,
    root,
    queuePath: values.queue ? path.resolve(values.queue) : path.join(root, '.driver', 'queue.txt'),
    jtrek: values.jtrek,
    guidePath: values.guide ? path.resolve(values.guide) : path.join(root, '.driver', 'guide.md'),
    limits: {
      maxSessions: positiveNumber('max-sessions', values['max-sessions']),
      maxMinutes: positiveNumber('max-minutes', values['max-minutes']),
      sessionMinutes: positiveNumber('session-minutes', values['session-minutes']),
      maxUsd: values['max-usd'] === undefined ? null : positiveNumber('max-usd', values['max-usd']),
      maxNotDoneInARow: positiveNumber('max-not-done', values['max-not-done']),
    },
  };
}

/**
 * Returns the command line a session runs to ask the owner's stand-in, or null.
 *
 * The stand-in is in use when the owner's guide exists, because without a guide it has nothing to
 * answer from. The command names every path in full, so that it works from whichever directory
 * the session runs it in. The task's id is left out here, and the start message adds it. The
 * command names no harness, because `ask.js` reads the stand-in's role from the project itself.
 */
function askCommand(options) {
  if (!fs.existsSync(options.guidePath)) return null;
  const askPath = path.resolve(import.meta.dirname, '..', 'standin', 'ask.js');
  return ['node', askPath, '--project', options.root, '--guide', options.guidePath].join(' ');
}

/**
 * Refuses a combination of roles and limits that the driver could not honour.
 *
 * A spending limit is enforced by adding up what each session reports that it cost. A harness that
 * reports no cost would let the limit pass unnoticed, so the driver stops before the first session
 * instead of running with a limit that does nothing.
 */
function assertEnforceable({ roles, limits }) {
  if (limits.maxUsd !== null && !harnessOf(roles.coder).reportsCost) {
    throw new Error(
      `--max-usd cannot be enforced, because the coder runs on ${roles.coder.harness}, which does ` +
        'not report what a session cost. Use --max-sessions and --max-minutes instead.'
    );
  }
}

/**
 * Adds up what the stand-in used in this run, from the log.
 *
 * `ask.js` appends one event to the log for each question, with the tokens the stand-in used. The
 * events of this run are those written at or after `since`, which is the time of the run's first
 * event, because the log also holds earlier runs.
 */
function standinUsage(logPath, since) {
  const usage = { questions: 0, tokens: 0 };
  for (const line of fs.readFileSync(logPath, 'utf8').split('\n')) {
    if (line === '') continue;
    const entry = JSON.parse(line);
    if (entry.event === 'standin-question' && entry.time >= since) {
      usage.questions += 1;
      usage.tokens += entry.tokens ?? 0;
    }
  }
  return usage;
}

/** Returns a function that appends one event to the log file and prints it as one line. */
function createEventLog(logPath) {
  return (event) => {
    const line = JSON.stringify({ time: new Date().toISOString(), ...event });
    fs.appendFileSync(logPath, `${line}\n`);
    logger.info(line);
  };
}

async function main() {
  const options = readOptions(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(HELP);
    return;
  }

  const roles = readRoles(options.root);
  assertEnforceable({ roles, limits: options.limits });
  const coder = harnessOf(roles.coder);

  const project = openProject({ root: options.root, jtrek: options.jtrek });
  project.prepare();
  const queue = project.readQueue(options.queuePath);
  const logPath = path.join(project.driverDir, 'log.ndjson');
  const log = createEventLog(logPath);
  const ask = askCommand(options);
  const startedAt = new Date().toISOString();
  log({
    event: 'start',
    queue,
    limits: options.limits,
    roles,
    standin: ask !== null,
    autonomy: ask !== null ? options.autonomy : null,
  });
  if (ask !== null && coder.family === harnessOf(roles.standin).family) {
    logger.warn(
      `The coder and the stand-in both run on models of ${coder.family}, as ${configPath(options.root)} ` +
        'or the defaults say. A stand-in of the same family as the coder tends to agree with it.'
    );
  }

  /** Runs one session or resume, and logs it. `sessionId` is null for a new session. */
  async function session({ taskId, prompt, sessionId, timeoutMinutes, budgetUsd }) {
    const result = await coder.work({
      command: roles.coder.command,
      cwd: options.root,
      prompt,
      sessionId,
      model: roles.coder.model,
      budgetUsd,
      timeoutMinutes,
    });
    log({ event: 'session-end', taskId, resumed: sessionId !== null, ...result });
    return result;
  }

  const summary = await runDriver({
    queue,
    limits: options.limits,
    deps: {
      now: () => Date.now(),
      log,
      pauseRequested: project.pauseRequested,
      head: project.head,
      taskState: project.taskState,
      closeProblems: project.closeProblems,
      setAside: project.setAside,
      startSession: ({ taskId, timeoutMinutes, budgetUsd }) =>
        session({
          taskId,
          prompt: startPrompt({
            taskId,
            jtrek: options.jtrek,
            ask,
            autonomy: options.autonomy,
            guidePath: options.guidePath,
          }),
          sessionId: null,
          timeoutMinutes,
          budgetUsd,
        }),
      resumeSession: ({ taskId, sessionId, lastMessage, problems, timeoutMinutes, budgetUsd }) =>
        session({
          taskId,
          prompt: resumePrompt({ taskId, lastMessage, problems }),
          sessionId,
          timeoutMinutes,
          budgetUsd,
        }),
    },
  });

  process.stdout.write(`\nThe driver stopped. ${summary.reason}\n`);
  process.stdout.write(`Sessions: ${summary.sessions}. Cost: ${summary.costUsd.toFixed(2)} USD.\n`);
  const standin = standinUsage(logPath, startedAt);
  log({ event: 'usage', coderTokens: summary.tokens, standinTokens: standin.tokens, questions: standin.questions });
  process.stdout.write(
    `Tokens: ${summary.tokens} by the coder, and ${standin.tokens} by the stand-in ` +
      `for ${standin.questions} question(s).\n`
  );
  for (const task of summary.tasks) {
    const waitsOn = task.blockedBy?.length ? `, waits on ${task.blockedBy.join(', ')}` : '';
    process.stdout.write(`  ${task.taskId}  ${task.outcome}  (status: ${task.status}${waitsOn})\n`);
  }
}

await main();
