/**
 * src/reviewer.js starts another lab's command-line agent as the cross-family reviewer, hands it an
 * instruction, and returns the report it gives back.
 *
 * `jtrek cross-review` decides what the reviewer reads, and this module decides how each supported
 * agent is started and how its report is read out of what it prints. The two change for different
 * reasons. The instruction changes when the review procedure changes, while the arguments and the
 * output format change when an agent's command-line interface changes, as agy's did (R-000561).
 */

import { spawn } from 'node:child_process';
import { createLogger } from './logger.js';
import { startCommand } from './program.js';

const logger = createLogger('jtrek/cross-review');

/**
 * The supported agents, each with the arguments that run it read-only, without interaction, and
 * reading its instruction from standard input. Gemini CLI runs in interactive mode unless it is
 * given -p, and it appends the text given with -p to what it reads on standard input. A short line
 * pointing at the instruction is therefore passed with -p, and the instruction itself still arrives
 * on standard input (R-000494). The first real review, which `R-000463` holds, confirms these flags
 * against the agents themselves.
 */
const AGENT_ARGS = {
  claude: ['-p', '--permission-mode', 'plan'],
  codex: ['exec', '--sandbox', 'read-only'],
  gemini: ['--approval-mode', 'plan', '-p', 'Follow the instruction above.'],
  agy: ['--input-format', 'stream-json', '--output-format', 'stream-json'],
};

export const SUPPORTED_AGENTS = Object.keys(AGENT_ARGS);

/**
 * The Antigravity CLI, `agy`, does not read plain text on standard input. It reads JSON messages
 * there, one per line, only when its input and its output are both `stream-json`, and it then
 * reports as a stream of JSON events, one per line, ending with a `result` event that carries a
 * status and the whole response (R-000561, R-000562). It runs without `--mode`, because in plan mode
 * it answers every request with a plan to approve rather than with a review. Without a terminal and
 * without `--mode`, it reads files but refuses every tool action that would need permission, such
 * as writing a file or running a command, which keeps it read-only. A refusal can leave the
 * response empty while the status is still SUCCESS and the exit code still 0, so an empty response
 * is treated as a failure (R-000563). The owner's probes of agy 1.4.7 on 2026-10-25 established each
 * of these points, and `R-000463` records them.
 *
 * The agents not listed here read the instruction as plain text and print the report as it is.
 */
const AGENT_STREAMS = {
  agy: {
    input: (instruction) => `${JSON.stringify({ event: 'user', message: { content: instruction } })}\n`,
    report: agyReport,
    failure: agyFailure,
  },
};

// A reviewer's report can be long, and agy prints every event of its run before the report. The
// limit is the number of characters of output that are kept. A reviewer that prints more is stopped,
// so that a reviewer which never stops printing cannot use up the machine's memory.
const MAX_OUTPUT_CHARS = 256 * 1024 * 1024;

/**
 * The signals with which a terminal, a shell or a session's tooling asks a command to stop. While a
 * reviewer runs, the command passes the first of them it receives on to the reviewer (R-000793), and
 * ends the reviewer with SIGKILL when it receives a second (R-000800). SIGKILL is not among them,
 * because no process can react to it.
 */
const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

/**
 * Keeps this process running when it receives one of `STOP_SIGNALS` before the reviewer has been
 * started, and remembers the first such signal. The caller calls it before it writes anything that
 * it has to remove again. It returns an object with two functions:
 *
 * - `received` returns a promise of the first signal received so far, or of null when there was
 *   none. The caller asks it just before it starts the reviewer, and starts no reviewer when a
 *   signal is returned (R-000809).
 * - `end` removes the listener. The caller calls it once the reviewer has ended.
 *
 * Node.js ends a process at once on a signal that nothing listens for, and no code of the process
 * runs after that, so a caller that had written files could not remove them (R-000803). With a
 * listener, Node.js keeps the signal until the code that is running has returned, and only then
 * calls the listener. A caller that never waited would therefore not learn of a signal before it
 * had started the reviewer. `received` waits for one turn of the event loop for that reason, which
 * lets Node.js call the listener for a signal that has already arrived.
 *
 * A signal can still arrive after that wait and before `runToEnd` has started the reviewer. Nothing
 * waits in that stretch, so `runToEnd` has added its own listeners by the time Node.js delivers the
 * signal. They receive it and stop the reviewer (R-000793), and the caller cleans up once the
 * reviewer has ended (R-000806). An earlier version relied on that for every signal, so a reviewer
 * that ignored the signal ran a whole review that had been stopped before it began (R-000808).
 */
export function deferStopSignals() {
  let first = null;
  const remember = (signal) => {
    first ??= signal;
  };
  for (const signal of STOP_SIGNALS) process.on(signal, remember);
  return {
    async received() {
      await new Promise((resolve) => setImmediate(resolve));
      return first;
    },
    end() {
      for (const signal of STOP_SIGNALS) process.off(signal, remember);
    },
  };
}

/**
 * Parses one line of agy's output as an event. A line that is not a JSON object is refused rather
 * than skipped, so that output the command cannot read is never dropped without notice (R-000572).
 * A line such as `null`, `7` or an array is valid JSON but is no event, so it is refused too.
 */
function agyEvent(line) {
  let event;
  try {
    event = JSON.parse(line);
  } catch (error) {
    throw new Error(`The reviewer 'agy' printed a line that is not JSON, so no report was produced: ${line}`, {
      cause: error,
    });
  }
  if (event === null || typeof event !== 'object' || Array.isArray(event)) {
    throw new Error(`The reviewer 'agy' printed a line that is not a JSON object, so no report was produced: ${line}`);
  }
  return event;
}

/** Returns the payload of the final `result` event in agy's output, or undefined when there is none. */
function agyResult(stdout) {
  return stdout
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map(agyEvent)
    .findLast((event) => event.event === 'result')?.result;
}

/**
 * Returns what the final `result` event says about a run that exited non-zero, or null when agy
 * printed no such event. agy 1.4.7 exits 1 when the status is ERROR, and the reason is only in the
 * event, so without this the command would report the exit code alone (R-000592).
 */
function agyFailure(stdout) {
  const result = agyResult(stdout);
  if (!result) return null;
  return `its result event reported the status ${result.status}${result.error ? `: ${result.error}` : ''}`;
}

/** Returns the response of the final `result` event in agy's output, or throws naming the reviewer. */
function agyReport(stdout) {
  const result = agyResult(stdout);
  if (!result) {
    throw new Error("The reviewer 'agy' ended without a result event, so no report was produced.");
  }
  if (result.status !== 'SUCCESS') {
    throw new Error(
      `The reviewer 'agy' ended with the status ${result.status}` +
        `${result.error ? `: ${result.error}` : ''}, so no report was produced.`
    );
  }
  if (!result.response?.trim()) {
    throw new Error("The reviewer 'agy' returned an empty response, so no report was produced.");
  }
  return result.response;
}

/**
 * Arguments an agent needs on Windows only, after those in `AGENT_ARGS`. Without a Windows sandbox,
 * Codex refuses every command in read-only mode as "blocked by policy", so the reviewer cannot read
 * the store. The unelevated sandbox lets read-only commands run and still denies writes, which probes
 * of Codex 0.167.2 on 2026-11-12 established (R-000677). The value is unquoted because a double quote
 * is refused when a wrapper is started through cmd.exe (R-000668), and Codex reads a value that is not
 * TOML as a literal string.
 */
const WINDOWS_AGENT_ARGS = {
  codex: ['-c', 'windows.sandbox=unelevated'],
};

/**
 * Returns the arguments that start the agent `agent`, one of `SUPPORTED_AGENTS`, as the reviewer,
 * asking for the model `model` when one is given. `platform` defaults to that of the running process.
 */
export function reviewerArgs(agent, model, { platform = process.platform } = {}) {
  return [
    ...AGENT_ARGS[agent],
    ...(platform === 'win32' ? (WINDOWS_AGENT_ARGS[agent] ?? []) : []),
    ...(model ? ['--model', model] : []),
  ];
}

/**
 * Starts the program that `command` describes in the directory `cwd`, writes `input` to its standard
 * input, and returns a promise of how it ended, once it has ended. The promise is never rejected.
 * Its value holds:
 *
 * - `error`, when the program could not be started;
 * - `status` and `signal`, the exit code and the signal the program ended with, one of which is null;
 * - `stdout`, what the program printed on standard output, up to the first chunk that passed
 *   `MAX_OUTPUT_CHARS`;
 * - `printedTooMuch`, which is true when the program printed more than `MAX_OUTPUT_CHARS` characters and
 *   was ended for it;
 * - `stoppedBy`, the first of `STOP_SIGNALS` that this process received while the program ran, or
 *   null when it received none;
 * - `inputError`, the error with which the pipe to the program's standard input failed, when the
 *   program was ended for it, or null when the pipe did not fail.
 *
 * The program is started without waiting for it, where an earlier version waited with `spawnSync`.
 * Node.js runs no other code during `spawnSync`, so it could not react to a signal that asked this
 * process to stop. It ended at once instead, which left the reviewer running and left the caller no
 * chance to clean up (R-000785). While the program runs here, the first signal of `STOP_SIGNALS`
 * that this process receives is passed on to the program, and this process goes on waiting for the
 * program to end (R-000793). A second signal ends the program with SIGKILL (R-000800). The caller
 * therefore cleans up only after the program has ended.
 *
 * A program that prints more than `MAX_OUTPUT_CHARS` characters is ended with SIGKILL, and the promise
 * is still settled only once the program has ended (R-000799). SIGKILL is used because a program
 * may ignore SIGTERM, and a program that went on printing would be left running after this process
 * has ended. Only the program itself is ended, and a process that the program started is not.
 *
 * A program whose standard input fails with an error other than EPIPE is ended with SIGKILL in the
 * same way, and the promise is again settled only once the program has ended (R-000805). The program
 * may have read only a part of `input`, so what it would go on to print could not be trusted. An
 * earlier version settled the promise as soon as the pipe failed, which let the caller clean up and
 * end while the program was still running (R-000802).
 */
function runToEnd(command, { cwd, input }) {
  return new Promise((resolve) => {
    const child = spawn(command.file, command.args, {
      shell: command.shell,
      cwd,
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    let stdout = '';
    let stoppedBy = null;
    let printedTooMuch = false;
    let inputError = null;
    let ended = false;

    // The first signal is passed on as it is, which lets the program end in its own way. A program
    // may ignore all of `STOP_SIGNALS`, so a second signal ends it with SIGKILL, which no process
    // can ignore (R-000800). Without that, only SIGKILL sent to this process would end the wait,
    // and this process cannot react to SIGKILL, so the program would be left running.
    const stopProgram = (signal) => {
      child.kill(stoppedBy === null ? signal : 'SIGKILL');
      stoppedBy ??= signal;
    };
    for (const signal of STOP_SIGNALS) process.on(signal, stopProgram);

    // A program that cannot be started reports both an error and its end, so only the first of the
    // two decides the result.
    const end = (result) => {
      if (ended) return;
      ended = true;
      for (const signal of STOP_SIGNALS) process.off(signal, stopProgram);
      resolve({ error: null, status: null, signal: null, ...result, stdout, stoppedBy, printedTooMuch, inputError });
    };

    child.on('error', (error) => end({ error }));
    child.on('close', (status, signal) => end({ status, signal }));

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      // What the program prints while it is being ended is not kept, so that the memory used stays
      // within the limit.
      if (printedTooMuch) return;
      stdout += chunk;
      if (stdout.length <= MAX_OUTPUT_CHARS) return;
      printedTooMuch = true;
      child.kill('SIGKILL');
    });

    // A program that ends before it has read all of its input closes the pipe, and the write then
    // fails with EPIPE. EPIPE is therefore not treated as a failure, and how the program ended is
    // still reported by the two events above. Any other error of the pipe is a failure, for which
    // the program is ended. The promise is not settled here, because the program is still running
    // at this moment, and the event that reports its end settles it (R-000805). The listener is
    // needed in either case, because Node.js ends a process on a stream's error that nothing
    // listens for.
    child.stdin.on('error', (error) => {
      if (error.code === 'EPIPE') return;
      inputError = error;
      child.kill('SIGKILL');
    });
    child.stdin.end(input);
  });
}

/**
 * Starts the agent `agent`, one of `SUPPORTED_AGENTS`, in the directory `cwd`, asking for the model
 * `model` when one is given, and returns a promise of the report it gives for `instruction`. `family`
 * is the reviewer's family of models, which the line about starting the reviewer names. `platform`
 * and `env` default to those of the running process. The promise is rejected when the agent cannot
 * be started, cannot be given the instruction (R-000804), prints more than `MAX_OUTPUT_CHARS` characters
 * (R-000798), exits with a failure, or gives no report. It is also rejected when this process was asked to stop while the agent ran, and the
 * agent has then been stopped too (R-000793).
 *
 * The line saying that the reviewer is starting is logged only after `startCommand` has accepted the
 * arguments. `startCommand` can refuse them on Windows (R-000668), and a line logged before it would
 * then say that a reviewer was starting when none was (R-000680, R-000691). The line keeps the name of
 * `jtrek cross-review`'s logger, which printed it before it moved here, so the output is unchanged.
 */
export async function runReviewer({ agent, family, model, instruction, cwd, platform = process.platform, env = process.env }) {
  const agentArgs = reviewerArgs(agent, model, { platform });
  const stream = AGENT_STREAMS[agent];
  const command = startCommand(agent, agentArgs, { platform, env });
  logger.info(`Starting the reviewer '${agent}' (${family}).`);
  const result = await runToEnd(command, { cwd, input: stream ? stream.input(instruction) : instruction });

  // A command that was asked to stop gives no report, even if the reviewer printed one while it
  // was being stopped, because the caller asked for the review to end and not for its result.
  if (result.stoppedBy) {
    throw new Error(
      `jtrek cross-review was stopped by ${result.stoppedBy}, so the reviewer '${agent}' was stopped ` +
        'and no report was produced.'
    );
  }
  if (result.error) {
    throw new Error(`The reviewer '${agent}' could not be started: ${result.error.message}`, {
      cause: result.error,
    });
  }
  // A reviewer whose standard input failed did start, so this case is reported apart from a
  // reviewer that could not be started (R-000804).
  if (result.inputError) {
    throw new Error(
      `The reviewer '${agent}' could not be given the instruction: ${result.inputError.message}, so it was ` +
        'stopped and no report was produced.',
      { cause: result.inputError }
    );
  }
  // This case is reported apart from a reviewer that could not be started, because this reviewer
  // did start and ran (R-000798).
  if (result.printedTooMuch) {
    throw new Error(
      `The reviewer '${agent}' printed more than ${MAX_OUTPUT_CHARS} characters on standard output, so it was ` +
        'stopped and no report was produced.'
    );
  }
  if (result.status !== 0) {
    const how = result.status === null ? `was stopped by ${result.signal}` : `exited with code ${result.status}`;
    // Reading the output of a reviewer that failed can itself fail, because the output may hold a
    // line that the adapter cannot read, such as a plain error message or an event cut short when
    // the reviewer was stopped. The adapter's error quotes that line but does not know how the
    // reviewer ended. It is therefore thrown again with `how` in front of it, so that the exit code
    // or the signal is not lost (R-000747, R-000766).
    let detail = null;
    try {
      if (stream) detail = stream.failure(result.stdout);
    } catch (error) {
      throw new Error(`The reviewer '${agent}' ${how}, and its output could not be read. ${error.message}`, {
        cause: error,
      });
    }
    throw new Error(`The reviewer '${agent}' ${how}${detail ? `, and ${detail}` : ''}, so no report was produced.`);
  }

  return stream ? stream.report(result.stdout) : result.stdout;
}
