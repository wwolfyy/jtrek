/**
 * tools/driver/project.js — what the driver reads from, and does to, the project it drives.
 *
 * The project is a git repository that has adopted jtrek. The driver keeps its own files in the
 * directory `.driver/` at the project's root: the queue, the pause file, the log and the work it
 * set aside. That directory is kept out of git, because the driver decides whether a session
 * closed by asking git whether anything is uncommitted, and its own log must not count.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

/** The id of a record, as the queue file may name it. */
const RECORD_ID = /^R-\d+$/;

/** The three commands that the jtrek rules call the gates, as arguments to jtrek. */
const GATES = [['check'], ['build', '--check'], ['agent', '--check']];

/** How many of a failing gate's last output lines are passed on to the session that is resumed. */
const GATE_OUTPUT_LINES = 15;

/**
 * Returns the functions the driver uses on one project.
 *
 * `root` is the project's root directory. `jtrek` is the command line that runs jtrek, such as
 * `jtrek` or `node /path/to/bin/jtrek.js`. It is split on spaces, so a path that contains a space
 * does not work.
 */
export function openProject({ root, jtrek }) {
  const [jtrekCommand, ...jtrekArgs] = jtrek.split(/\s+/);
  const driverDir = path.join(root, '.driver');
  const config = JSON.parse(fs.readFileSync(path.join(root, 'jtrek.json'), 'utf8'));
  const workPath = path.join(root, config.store, 'work.json');

  const run = (command, args) => spawnSync(command, args, { cwd: root, encoding: 'utf8' });
  const runJtrek = (args) => run(jtrekCommand, [...jtrekArgs, ...args]);

  /** Runs git and returns its output, and throws when git fails. */
  function git(args) {
    const result = run('git', args);
    if (result.status !== 0) {
      throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
    }
    return result.stdout;
  }

  /**
   * Creates `.driver/` and keeps it out of git.
   *
   * The entry goes into `.git/info/exclude`, which git reads like a `.gitignore` file but which is
   * never committed. The project's own files are therefore left unchanged.
   */
  function prepare() {
    fs.mkdirSync(driverDir, { recursive: true });
    const absolute = path.resolve(root, git(['rev-parse', '--git-path', 'info/exclude']).trim());
    const current = fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8') : '';
    if (!current.split('\n').includes('.driver/')) {
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      fs.appendFileSync(absolute, `${current.endsWith('\n') || current === '' ? '' : '\n'}.driver/\n`);
    }
  }

  /**
   * Reads the queue: one record id per line, in the order the owner wants the tasks done.
   *
   * A line may carry text after the id, which is ignored, so that the owner can note what each
   * task is. Empty lines and lines that begin with `#` are skipped.
   */
  function readQueue(queuePath) {
    const ids = [];
    for (const line of fs.readFileSync(queuePath, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (trimmed === '' || trimmed.startsWith('#')) continue;
      const id = trimmed.split(/\s+/)[0];
      if (!RECORD_ID.test(id)) {
        throw new Error(`The queue line "${trimmed}" does not begin with a record id such as R-000123.`);
      }
      ids.push(id);
    }
    return ids;
  }

  /** The owner asks for a pause by creating the file `.driver/PAUSE`. */
  const pauseRequested = () => fs.existsSync(path.join(driverDir, 'PAUSE'));

  const head = () => git(['rev-parse', 'HEAD']).trim();

  /** Returns the current rows of the records with the given ids, read with `jtrek query`. */
  function queryRecords(ids) {
    for (const id of ids) {
      if (!RECORD_ID.test(id)) throw new Error(`"${id}" is not a record id.`);
    }
    const list = ids.map((id) => `'${id}'`).join(', ');
    const result = runJtrek(['query', '--query', `id IN (${list})`]);
    if (result.status !== 0) {
      throw new Error(`jtrek query failed for ${ids.join(', ')}: ${result.stderr.trim()}`);
    }
    return JSON.parse(result.stdout);
  }

  /**
   * Returns the state of a task as the driver needs it: its `status`, and `blockedBy`.
   *
   * `blockedBy` lists the records the task names under `depends_on` that are still unsettled,
   * which means neither `done` nor `abandoned`. A session that meets a question only the owner can
   * answer writes the question as a record and names it there, so a task with an entry in
   * `blockedBy` is waiting for the owner. The status is null when the store holds no such record.
   */
  function taskState(id) {
    const [record] = queryRecords([id]);
    if (!record) return { status: null, blockedBy: [] };
    const dependsOn = record.related?.depends_on ?? [];
    const blockedBy =
      dependsOn.length === 0
        ? []
        : queryRecords(dependsOn)
            .filter((other) => other.status !== 'done' && other.status !== 'abandoned')
            .map((other) => other.id);
    return { status: record.status, blockedBy };
  }

  /**
   * A checkout is open while `work.json` exists and carries no `checked_in` stamp. jtrek writes
   * that stamp at check-in and leaves the file in place.
   */
  function checkoutIsOpen() {
    if (!fs.existsSync(workPath)) return false;
    return !JSON.parse(fs.readFileSync(workPath, 'utf8')).checked_in;
  }

  /**
   * Lists what a closed session would not have left behind. An empty list means the session closed.
   *
   * Each entry has a `kind`, which is `checkout`, `tree` or `gates`, and a `text` that is shown to
   * the session when it is resumed.
   */
  function closeProblems() {
    const problems = [];
    if (checkoutIsOpen()) {
      problems.push({ kind: 'checkout', text: 'A checkout is open, because work.json was not checked in.' });
    }
    const status = git(['status', '--porcelain']).trim();
    if (status !== '') {
      problems.push({ kind: 'tree', text: `These files are not committed:\n${status}` });
    }
    for (const gate of GATES) {
      const result = runJtrek(gate);
      if (result.status !== 0) {
        const output = `${result.stdout}${result.stderr}`.trim().split('\n');
        problems.push({
          kind: 'gates',
          text: `The gate \`jtrek ${gate.join(' ')}\` fails:\n${output.slice(-GATE_OUTPUT_LINES).join('\n')}`,
        });
      }
    }
    return problems;
  }

  /**
   * Moves the unfinished work of a session that did not close out of the next session's way.
   *
   * Nothing is discarded. An open `work.json` is moved into `.driver/set-aside/`, and uncommitted
   * files go into a git stash whose message names the task. The owner can restore either one.
   */
  function setAside(taskId) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    if (checkoutIsOpen()) {
      const target = path.join(driverDir, 'set-aside', `${taskId}-${stamp}.work.json`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.renameSync(workPath, target);
    }
    if (git(['status', '--porcelain']).trim() !== '') {
      git(['stash', 'push', '--include-untracked', '-m', `driver: unfinished work of ${taskId}, ${stamp}`]);
    }
  }

  return { driverDir, prepare, readQueue, pauseRequested, head, taskState, closeProblems, setAside };
}
