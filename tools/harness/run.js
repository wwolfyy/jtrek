/**
 * tools/harness/run.js — starts one process of a coding harness and waits for it to exit.
 *
 * A coding harness is the command line program that runs a model as an agent, such as Claude Code
 * or Codex. Every harness is started in the same way, and only its arguments and its output
 * differ. This file holds what is the same, and `claude.js` and `codex.js` hold what differs.
 */

import { spawn } from 'node:child_process';

/**
 * Runs `command` with `args` in `cwd`, and resolves when the process has exited.
 *
 * `input` is written to the process's standard input, which is closed afterwards. A process that
 * runs longer than `timeoutMinutes` is sent SIGTERM. The harness's own progress lines on standard
 * error go to this process's standard error, so that they are visible while it runs.
 *
 * Resolves with what the process printed on standard output, its exit code and whether it timed
 * out. Rejects only when the process cannot be started, for example because the command does not
 * exist.
 */
export function runProcess({ command, args, cwd, input = null, timeoutMinutes }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'inherit'] });
    let stdout = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, timeoutMinutes * 60_000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    // A process that exits before it has read its input closes the pipe, which Node reports as an
    // error on the stream. The exit code already reports that failure, so the error is not raised.
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve({ stdout, exitCode, timedOut });
    });
  });
}
