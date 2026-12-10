/**
 * tools/harness/codex.js — how Codex is started for each kind of use.
 *
 * It is the counterpart of `claude.js` and offers the same two uses. `work` runs a session that
 * may change the project, and `answer` runs one read-only request that replies in a fixed JSON
 * shape. This file is the only one that knows Codex's command line and output.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runProcess } from './run.js';

/** The lab whose models this harness runs. Two roles on one family tend to agree with each other. */
export const family = 'openai';

/**
 * Codex reports the tokens a session used and not what they cost, so a spending limit in USD
 * cannot be enforced on it.
 */
export const reportsCost = false;

/**
 * Builds the arguments for a working session. The prompt is passed on standard input, which the
 * final `-` selects.
 *
 * `--dangerously-bypass-approvals-and-sandbox` is needed because Codex's sandbox for writing,
 * `workspace-write`, forbids every write inside `.git`. A session in that sandbox cannot commit,
 * and committing is what closes a task. The flag also removes the sandbox's block on the network.
 * Unlike Claude Code, Codex has no option that denies one command, so `git push` is kept from a
 * Codex session only by the instruction not to push.
 *
 * A session is resumed with the subcommand `resume` and its id. Codex chooses the id of a new
 * session itself and prints it as the first event, so `parseWork` reads it from the output.
 */
export function workArgs({ sessionId, resume, model }) {
  const args = ['exec'];
  if (resume) args.push('resume', sessionId);
  args.push('--dangerously-bypass-approvals-and-sandbox', '--json');
  if (model) args.push('--model', model);
  args.push('-');
  return args;
}

/**
 * Reads what a working session printed, which is one JSON event per line.
 *
 * The session's id is in the event `thread.started`, and the agent's last message is the last
 * item of the type `agent_message`. The events are printed as the session runs, so a session that
 * was killed at its timeout has still printed its id, and it can be resumed. A line that is not
 * JSON is skipped, because Codex may print other lines between the events.
 *
 * The tokens are added up over the session's turns. Codex's `input_tokens` already includes the
 * input that was read from the cache, so input plus output is every token the model processed,
 * which is what `claude.js` counts as well.
 */
export function parseWork(stdout) {
  let sessionId = null;
  let lastMessage = null;
  let tokens = 0;
  for (const line of stdout.split('\n')) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type === 'thread.started') sessionId = event.thread_id;
    if (event.type === 'item.completed' && event.item?.type === 'agent_message') {
      lastMessage = event.item.text;
    }
    if (event.type === 'turn.completed') {
      tokens += (event.usage?.input_tokens ?? 0) + (event.usage?.output_tokens ?? 0);
    }
  }
  return { sessionId, lastMessage, tokens, costUsd: null };
}

/**
 * Runs one working session, or one resume of a session when `sessionId` is given.
 *
 * Resolves with the session's id, its last message, the tokens it used and whether it timed out.
 * The cost in USD is always null. `budgetUsd` is accepted and ignored, because Codex has no option
 * that limits a session's spending, and the driver refuses a spending limit for this harness
 * before any session starts.
 */
export async function work({ command, cwd, prompt, sessionId = null, model, timeoutMinutes }) {
  const args = workArgs({ sessionId, resume: sessionId !== null, model });
  const { stdout, exitCode, timedOut } = await runProcess({
    command,
    args,
    cwd,
    input: prompt,
    timeoutMinutes,
  });
  const parsed = parseWork(stdout);
  return { ...parsed, sessionId: parsed.sessionId ?? sessionId, timedOut, exitCode };
}

/**
 * Builds the arguments for a read-only request that must reply in the shape of a schema.
 *
 * - `--sandbox read-only` lets the agent read the project and keeps it from changing anything.
 * - `--output-schema` names a file holding the schema, and makes the last message one JSON object
 *   of that shape.
 * - `--output-last-message` writes that message to a file, which is where the reply is read from.
 * - `--json` makes standard output a list of events, of which only the count of tokens is used.
 * - The instruction is passed on standard input, which `-` selects.
 */
export function answerArgs({ schemaPath, replyPath, model }) {
  const args = [
    'exec',
    '--sandbox',
    'read-only',
    '--output-schema',
    schemaPath,
    '--output-last-message',
    replyPath,
    '--json',
  ];
  if (model) args.push('--model', model);
  args.push('-');
  return args;
}

/**
 * Runs one read-only request, and returns its reply as JSON text with the tokens it used.
 *
 * Throws when Codex exits with an error, times out or writes no reply.
 */
export async function answer({ command, cwd, instruction, schema, model, timeoutMinutes }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jtrek-standin-'));
  try {
    const schemaPath = path.join(dir, 'schema.json');
    const replyPath = path.join(dir, 'reply.json');
    fs.writeFileSync(schemaPath, JSON.stringify(schema));
    const { stdout, exitCode, timedOut } = await runProcess({
      command,
      args: answerArgs({ schemaPath, replyPath, model }),
      cwd,
      input: instruction,
      timeoutMinutes,
    });
    if (timedOut) throw new Error(`${command} did not reply within ${timeoutMinutes} minute(s).`);
    if (exitCode !== 0) throw new Error(`${command} exited with ${exitCode}.`);
    if (!fs.existsSync(replyPath)) throw new Error(`${command} wrote no reply.`);
    return { reply: fs.readFileSync(replyPath, 'utf8'), tokens: parseWork(stdout).tokens };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
