#!/usr/bin/env node

/**
 * tools/standin/ask.js — the command a working session runs to ask the owner's stand-in.
 *
 * Usage: node tools/standin/ask.js --project <dir> --task <record id> < question.txt
 *
 * The question is read from standard input. The command hands it to the stand-in together with
 * the owner's guide, prints what the session should do, and appends the question and its outcome
 * to `.driver/questions.md` in the project, which the owner reads on waking. It also appends one
 * line to the driver's own log, `.driver/log.ndjson`, with the tokens the stand-in used, so that
 * the driver can report what the stand-in cost in a run.
 *
 * Which harness and which model the stand-in runs on is the role `standin` in the project's
 * `.driver/config.json`, which `../harness/roles.js` reads.
 *
 * It exits with 0 for both verdicts, `answer` and `escalate`. It exits with a failure when the
 * stand-in gave no readable reply, and the session is told to treat a failure as `escalate`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createLogger } from '../../src/logger.js';
import { harnessOf, readRoles } from '../harness/roles.js';
import { REPLY_SCHEMA, buildInstruction, logEntry, messageForSession, parseReply } from './standin.js';

const logger = createLogger('standin');

/** A stand-in that has not replied after this long is stopped, and the question counts as failed. */
const TIMEOUT_MINUTES = 5;

const HELP = `Usage: node tools/standin/ask.js --project <dir> --task <record id> < question.txt

Asks the owner's stand-in the question on standard input, and prints its answer.

  --project <dir>   The project the session works in.
  --task <id>       The record the session is working on, such as R-000123.
  --guide <file>    The owner's guide. Default: <project>/.driver/guide.md

The harness and the model the stand-in runs on are the role "standin" in .driver/config.json.
`;

async function main() {
  const { values } = parseArgs({
    options: {
      project: { type: 'string' },
      task: { type: 'string' },
      guide: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return;
  }
  if (!values.project || !values.task) {
    throw new Error('--project and --task are required. Run with --help for the options.');
  }

  const root = path.resolve(values.project);
  const guidePath = values.guide ? path.resolve(values.guide) : path.join(root, '.driver', 'guide.md');
  const logPath = path.join(root, '.driver', 'questions.md');
  const standin = readRoles(root).standin;
  const guide = fs.readFileSync(guidePath, 'utf8');
  const question = fs.readFileSync(0, 'utf8');
  if (question.trim() === '') throw new Error('The question on standard input is empty.');

  const append = ({ outcome, answer, reason, tokens }) => {
    const time = new Date().toISOString();
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(
      logPath,
      logEntry({ time, taskId: values.task, question, standin, outcome, answer, reason, tokens })
    );
    const event = { time, event: 'standin-question', taskId: values.task, outcome, tokens };
    fs.appendFileSync(path.join(root, '.driver', 'log.ndjson'), `${JSON.stringify(event)}\n`);
  };

  let reply;
  let tokens = 0;
  try {
    const answered = await harnessOf(standin).answer({
      command: standin.command,
      cwd: root,
      instruction: buildInstruction({ guide, question, taskId: values.task }),
      schema: REPLY_SCHEMA,
      model: standin.model,
      timeoutMinutes: TIMEOUT_MINUTES,
    });
    tokens = answered.tokens;
    reply = parseReply(answered.reply);
  } catch (error) {
    append({ outcome: 'failed', answer: '', reason: error.message, tokens });
    logger.error(error.stack ?? String(error));
    throw error;
  }

  append({ outcome: reply.verdict, answer: reply.answer, reason: reply.reason, tokens });
  process.stdout.write(messageForSession(reply));
}

await main();
