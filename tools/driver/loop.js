/**
 * tools/driver/loop.js — the driver's loop, with everything it touches passed in.
 *
 * The driver is a program that runs agent sessions one after another while the owner is away. It
 * works through a queue, which is a list of record ids that the owner wrote in advance. For each
 * id it starts one session, waits for the session's process to exit, and then checks whether the
 * session closed properly.
 *
 * This file holds only the decisions: when to stop, when to resume a session, and what to call the
 * outcome of a task. It starts no process and reads no file. Every such action is a function in
 * `deps`, which `cli.js` fills with the real ones and the tests fill with fakes. That is what lets
 * the tests cover the limits without running an agent.
 *
 * The design is a cut-down form of the one in the development repository's record R-000695.
 */

/** A session is resumed at most this many times before the driver gives up on it. */
export const MAX_RESUMES = 2;

/** A record in one of these statuses still has work to do, so the driver starts a session for it. */
const STARTABLE = new Set(['open', 'in-progress']);

/**
 * Returns the reason the driver must stop before starting another session, or null.
 *
 * The limits are checked between sessions and never during one. A session that is already running
 * is bounded separately, by the timeout and the budget that `sessionBounds` hands to it.
 */
function reasonToStop({ limits, deps, state }) {
  if (deps.pauseRequested()) return 'The owner asked for a pause.';
  if (state.sessions >= limits.maxSessions) {
    return `The limit of ${limits.maxSessions} session(s) is reached.`;
  }
  if (deps.now() - state.startedAt >= limits.maxMinutes * 60_000) {
    return `The limit of ${limits.maxMinutes} minute(s) is reached.`;
  }
  if (limits.maxUsd !== null && state.costUsd >= limits.maxUsd) {
    return `The spending limit of ${limits.maxUsd} USD is reached.`;
  }
  if (state.notDoneInARow >= limits.maxNotDoneInARow) {
    return `${state.notDoneInARow} task(s) in a row did not finish, so the work is not moving.`;
  }
  return null;
}

/**
 * Returns how long the next session may run and how much it may spend.
 *
 * A session gets whichever is smaller: the limit for one session, or what is left of the limit for
 * the whole run. Without this, the last session of a night could run far past the run's limit.
 */
function sessionBounds({ limits, deps, state }) {
  const minutesLeft = limits.maxMinutes - (deps.now() - state.startedAt) / 60_000;
  return {
    timeoutMinutes: Math.max(1, Math.min(limits.sessionMinutes, minutesLeft)),
    budgetUsd: limits.maxUsd === null ? null : Math.max(0, limits.maxUsd - state.costUsd),
  };
}

/** Adds one finished session or resume to the run's totals. */
function countSession(state, result) {
  state.sessions += 1;
  state.costUsd += result.costUsd ?? 0;
  state.tokens += result.tokens ?? 0;
}

/**
 * Runs one task: one session, and up to `MAX_RESUMES` resumes while the session has not closed.
 *
 * `deps.closeProblems()` returns a list of what a closed session would not have left behind, such
 * as an open checkout or uncommitted files. An empty list means that the session closed. The
 * driver checks this instead of reading the session's last message, because a session that asks a
 * question in prose and ends its turn exits in the same way as one that finished.
 *
 * A resume needs the session's id. A resume also counts as a session, so it is not started once
 * a limit is reached.
 */
async function runTask({ taskId, limits, deps, state }) {
  const headBefore = deps.head();
  let result = await deps.startSession({ taskId, ...sessionBounds({ limits, deps, state }) });
  countSession(state, result);
  let problems = await deps.closeProblems();
  let resumes = 0;

  while (
    problems.length > 0 &&
    resumes < MAX_RESUMES &&
    result.sessionId &&
    reasonToStop({ limits, deps, state }) === null
  ) {
    resumes += 1;
    deps.log({ event: 'resume', taskId, attempt: resumes, problems: problems.map((p) => p.text) });
    result = await deps.resumeSession({
      taskId,
      sessionId: result.sessionId,
      lastMessage: result.lastMessage,
      problems,
      ...sessionBounds({ limits, deps, state }),
    });
    countSession(state, result);
    problems = await deps.closeProblems();
  }

  return { headBefore, problems, resumes, sessionId: result.sessionId };
}

/**
 * Runs the driver over `queue` until the queue is empty or a reason to stop comes up.
 *
 * Each task is attempted once in a run. A task that did not finish is therefore not retried until
 * the owner starts the driver again, which keeps one stuck task from using up the night.
 *
 * A task can be waiting for the owner. That is the case when it names, under `depends_on`, a
 * record that is still unsettled, which is how a session leaves a question only the owner can
 * answer. `deps.taskState` reports those records as `blockedBy`. A task that is already waiting
 * gets no session, because the session could only find the same question unanswered. A task that
 * a session left waiting has the outcome `waiting`, and it does not count toward the limit on
 * tasks in a row that did not finish, because the session did what it was told to do.
 *
 * A session that did not close leaves an open checkout or uncommitted files behind. The next
 * session would then start in another task's unfinished work. The driver therefore calls
 * `deps.setAside`, which moves that work out of the way and keeps it, before it goes on.
 *
 * Failing gates are treated differently when the working tree is otherwise clean. They then mean
 * that a commit damaged the store, and every later session would build on the damage. The driver
 * stops there and leaves the decision to the owner.
 *
 * Returns the reason for stopping, the totals and one entry per task.
 */
export async function runDriver({ queue, limits, deps }) {
  const state = { startedAt: deps.now(), sessions: 0, costUsd: 0, tokens: 0, notDoneInARow: 0 };
  const tasks = [];
  let reason = 'The queue is empty.';

  for (const taskId of queue) {
    const stop = reasonToStop({ limits, deps, state });
    if (stop) {
      reason = stop;
      break;
    }

    const before = await deps.taskState(taskId);
    if (!STARTABLE.has(before.status) || before.blockedBy.length > 0) {
      const outcome = STARTABLE.has(before.status) ? 'waiting' : 'skipped';
      deps.log({ event: 'skip', taskId, outcome, ...before });
      tasks.push({ taskId, outcome, ...before });
      continue;
    }

    deps.log({ event: 'task-start', taskId, status: before.status });
    const { headBefore, problems, resumes, sessionId } = await runTask({
      taskId,
      limits,
      deps,
      state,
    });

    const after = await deps.taskState(taskId);
    let outcome = 'not-finished';
    if (problems.length > 0) outcome = 'not-closed';
    else if (after.status === 'done') outcome = 'done';
    else if (after.blockedBy.length > 0) outcome = 'waiting';

    const entry = {
      taskId,
      outcome,
      status: after.status,
      blockedBy: after.blockedBy,
      sessionId,
      resumes,
      headBefore,
      headAfter: deps.head(),
      problems: problems.map((p) => p.text),
    };
    tasks.push(entry);
    deps.log({ event: 'task-end', ...entry, costUsd: state.costUsd, sessions: state.sessions });
    if (outcome === 'done') state.notDoneInARow = 0;
    else if (outcome !== 'waiting') state.notDoneInARow += 1;

    if (problems.length > 0) {
      if (problems.every((p) => p.kind === 'gates')) {
        reason = `The gates fail on committed work after ${taskId}, so the store may be damaged.`;
        break;
      }
      await deps.setAside(taskId);
      deps.log({ event: 'set-aside', taskId });
    }
  }

  const totals = { sessions: state.sessions, costUsd: state.costUsd, tokens: state.tokens };
  const summary = { reason, ...totals, tasks };
  deps.log({ event: 'stop', reason, ...totals });
  return summary;
}
