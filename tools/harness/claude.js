/**
 * tools/harness/claude.js — how Claude Code is started for each kind of use.
 *
 * A harness is used in two ways here. `work` runs a session that may change the project, which is
 * what the coder does. `answer` runs one request that may only read the project and must reply in
 * a fixed JSON shape, which is what the owner's stand-in does. This file is the only one that
 * knows Claude Code's command line and output, and `codex.js` is its counterpart for Codex.
 */

import { randomUUID } from 'node:crypto';
import { runProcess } from './run.js';

/** The lab whose models this harness runs. Two roles on one family tend to agree with each other. */
export const family = 'anthropic';

/** Claude Code reports what a session cost in USD, so a spending limit can be enforced on it. */
export const reportsCost = true;

/**
 * The commands a working session is denied even though it runs without permission prompts.
 *
 * A session has to edit files and run commands with nobody there to approve them, so it runs in
 * the mode that asks for no permission. Pushing is the one action whose effect leaves the machine,
 * so it stays with the owner.
 */
const DENIED_TOOLS = ['Bash(git push *)'];

/**
 * The files that neither a working session nor a read-only request may open with the Read tool.
 *
 * A project keeps its API keys in a file named `.env`, or in a file whose name begins with `.env.`,
 * at the project's root. A working session runs without permission prompts, and a read-only request
 * has the Read tool, so without these rules either could open that file and a key could then appear
 * in a log or in an answer. The rules are given here so that the protection does not depend on each
 * project's own settings. They cover the Read tool only. A working session can still run a shell
 * command such as `cat .env`, which nothing here refuses.
 */
const DENIED_KEY_FILES = ['Read(./.env)', 'Read(./.env.*)'];

/** The tools a read-only request may use. None of them writes a file or runs a command. */
const READ_ONLY_TOOLS = 'Read,Grep,Glob';

/**
 * Builds the arguments for a working session.
 *
 * A new session is given an id chosen here. The id is therefore known even when the session is
 * killed at its timeout and prints nothing, and the session can still be resumed. A resumed
 * session is named with `--resume` instead, because Claude Code refuses both flags together.
 */
export function workArgs({ prompt, sessionId, resume, model, budgetUsd }) {
  const args = [
    '--print',
    prompt,
    '--output-format',
    'json',
    '--permission-mode',
    'bypassPermissions',
    '--disallowedTools',
    ...DENIED_TOOLS,
    ...DENIED_KEY_FILES,
    resume ? '--resume' : '--session-id',
    sessionId,
  ];
  if (model) args.push('--model', model);
  if (budgetUsd !== null) args.push('--max-budget-usd', String(budgetUsd));
  return args;
}

/**
 * Adds up the tokens that one run of Claude Code used, from the JSON object it printed.
 *
 * `modelUsage` holds one entry per model the run called, and a run can call more than one. Each
 * entry counts four kinds of token: input that was sent fresh, input written to the cache, input
 * read from the cache, and output. All four are added, so the figure is every token the models
 * processed. Codex's figure in `codex.js` is counted the same way, which makes the two comparable.
 */
export function totalTokens(parsed) {
  let tokens = 0;
  for (const usage of Object.values(parsed.modelUsage ?? {})) {
    tokens +=
      (usage.inputTokens ?? 0) +
      (usage.cacheCreationInputTokens ?? 0) +
      (usage.cacheReadInputTokens ?? 0) +
      (usage.outputTokens ?? 0);
  }
  return tokens;
}

/**
 * Reads what a working session printed, which is one JSON object when it exits by itself.
 *
 * A session that was killed, or that crashed, prints no JSON. Its cost is then unknown and is
 * reported as null, which the driver counts as zero. A spending limit can therefore be exceeded
 * by the cost of such sessions, and the limit on the number of sessions bounds that. The tokens
 * of such a session are unknown in the same way and are reported as zero.
 */
export function parseWork(stdout) {
  try {
    const parsed = JSON.parse(stdout);
    return {
      costUsd: parsed.total_cost_usd ?? null,
      lastMessage: parsed.result ?? null,
      tokens: totalTokens(parsed),
    };
  } catch {
    return { costUsd: null, lastMessage: null, tokens: 0 };
  }
}

/**
 * Runs one working session, or one resume of a session when `sessionId` is given.
 *
 * Resolves with the session's id, its cost in USD, its last message, and whether it timed out.
 */
export async function work({ command, cwd, prompt, sessionId = null, model, budgetUsd, timeoutMinutes }) {
  const id = sessionId ?? randomUUID();
  const args = workArgs({ prompt, sessionId: id, resume: sessionId !== null, model, budgetUsd });
  const { stdout, exitCode, timedOut } = await runProcess({ command, args, cwd, timeoutMinutes });
  return { sessionId: id, timedOut, exitCode, ...parseWork(stdout) };
}

/**
 * Builds the arguments for a read-only request that must reply in the shape of `schema`.
 *
 * - `--tools` leaves the agent only the tools that read files, which is what makes it read-only.
 * - `--disallowedTools` refuses the Read tool on the files that hold the project's keys.
 * - `--strict-mcp-config` with no configuration named starts it without the connectors to outside
 *   services that the user's own settings would add. Some of those can write.
 * - `--json-schema` makes Claude Code return an object of the given shape as `structured_output`.
 * - The instruction is passed on standard input, because an instruction that holds the owner's
 *   guide can be longer than a command line allows.
 */
export function answerArgs({ schema, model }) {
  const args = [
    '--print',
    '--output-format',
    'json',
    '--tools',
    READ_ONLY_TOOLS,
    '--disallowedTools',
    ...DENIED_KEY_FILES,
    '--strict-mcp-config',
    '--json-schema',
    JSON.stringify(schema),
  ];
  if (model) args.push('--model', model);
  return args;
}

/**
 * Runs one read-only request, and returns its reply as JSON text with the tokens it used.
 *
 * Throws when Claude Code exits with an error, times out or returns no object of the schema's
 * shape.
 */
export async function answer({ command, cwd, instruction, schema, model, timeoutMinutes }) {
  const { stdout, exitCode, timedOut } = await runProcess({
    command,
    args: answerArgs({ schema, model }),
    cwd,
    input: instruction,
    timeoutMinutes,
  });
  if (timedOut) throw new Error(`${command} did not reply within ${timeoutMinutes} minute(s).`);
  if (exitCode !== 0) throw new Error(`${command} exited with ${exitCode}: ${stdout.slice(-500)}`);
  const parsed = JSON.parse(stdout);
  const structured = parsed.structured_output;
  if (structured === undefined || structured === null) {
    throw new Error(`${command} returned no reply in the agreed shape.`);
  }
  return { reply: JSON.stringify(structured), tokens: totalTokens(parsed) };
}
