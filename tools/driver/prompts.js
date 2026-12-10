/**
 * tools/driver/prompts.js — the two fixed messages the driver sends to a session.
 *
 * A session the driver starts has no chat window, so nobody reads what it says and nobody answers
 * it. These messages are the only instruction such a session gets beyond the project's own files.
 * They are kept in one file because what a session does with a question depends on whether the
 * owner's stand-in is in use, and that difference belongs in exactly one place.
 */

/**
 * The levels of the coder's autonomy, which say how much the coder settles by itself when a
 * stand-in is in use.
 *
 * - `low`: the coder puts every question it would ask the owner to the stand-in, and it is told
 *   not to read the owner's guide. Every such decision then gets the judgement of a second agent
 *   and an entry in the log of questions, and each one costs a request to the stand-in.
 * - `high`: the coder reads the owner's guide itself and settles what the guide, the task or the
 *   project answers. It consults the stand-in only for a question that nothing written answers
 *   and whose wrong answer would be expensive to redo. This costs fewer requests, and the owner
 *   sees fewer of the coder's decisions in the log.
 *
 * A choice that is hard to undo or costs money goes to the owner at both levels.
 */
export const AUTONOMY_LEVELS = ['low', 'high'];

/**
 * The part of the start message that says what to do with a question.
 *
 * `ask` is the command line that asks the owner's stand-in, or null when no stand-in is in use.
 * The stand-in is an agent that answers in the owner's place from a guide the owner wrote, which
 * is the file at `guidePath`. With a stand-in, a session has a third way to settle a question,
 * between deciding by itself and leaving the question for the owner, and `autonomy` says how
 * often it takes that way. A choice that is hard to undo or costs money goes to the owner on every
 * path and is never put to the stand-in, which is told to refuse such a choice as well.
 */
function questionRules({ taskId, ask, autonomy, guidePath }) {
  const forOwner = `Write the question as a new record of type \`question\`, name that record under \`depends_on\` in the task's \`related\`, leave the task \`open\`, and stop working on the task.`;
  const hardToUndo = `When a choice is hard to undo or costs money, do not make it. Deleting data, using a paid service, publishing anything and changing the project's goal are such choices.`;
  const opening = '3. Do not ask a question in the chat, because nobody will see it.';
  if (!ask) {
    return `${opening}
   - When a choice is easy to undo, make it yourself and write the choice and its reason into the task's prose file.
   - ${hardToUndo} ${forOwner}`;
  }
  const howToAsk = `Pass the question on standard input to this command:
     \`${ask} --task ${taskId}\`
     The stand-in has not seen this session, so the question must say what is being decided, which options exist and which one you would choose and why. When the command prints ANSWER, act on the answer and write the question and the answer into the task's prose file. When it prints ESCALATE, or when it fails, treat the question as one for the owner: ${forOwner}`;
  if (autonomy === 'high') {
    return `${opening}
   - The owner wrote a guide for this project, which is the file \`${guidePath}\`. Read it before you start. It says what the project is for, what the owner prefers and what must never be done, and it takes precedence over your own preference.
   - Settle a question yourself whenever the guide, the task or the project's files answer it, and whenever the choice is easy to undo. Write the choice and its reason into the task's prose file.
   - ${hardToUndo} ${forOwner}
   - Consult the owner's stand-in only when both of these hold: nothing written answers the question, and a wrong choice would be expensive to redo, for example because later tasks would build on it. ${howToAsk}`;
  }
  return `${opening}
   - When a choice is easy to undo and the task or the project's files settle it, make it yourself and write the choice and its reason into the task's prose file.
   - ${hardToUndo} ${forOwner}
   - Any other question that you would ask the owner goes to the owner's stand-in, which answers from a guide the owner wrote. That guide is written for the stand-in, so do not read it yourself. ${howToAsk}`;
}

/**
 * The message that starts a session for one task.
 *
 * `jtrek` is the command line the session uses to run jtrek, for example `jtrek` or
 * `node /path/to/bin/jtrek.js`. It is passed in so that the session and the driver run the same
 * copy of jtrek against the store. `ask`, `autonomy` and `guidePath` are explained at
 * `questionRules`, and the last two matter only when `ask` is given.
 */
export function startPrompt({ taskId, jtrek, ask = null, autonomy = 'high', guidePath = null }) {
  return `This session runs unattended. No person reads this chat, and nobody can answer a question during the session.

The owner has already chosen the task for this session: ${taskId}. Do not choose another task, and do not ask which task to take. This message replaces the project's procedures for opening and closing a session, so do not run them and do not rewrite the hand-off.

Run jtrek as \`${jtrek}\`.

1. Take the task with \`${jtrek} checkout --id ${taskId}\`, read its prose file, and do the work it describes. Follow the project's instructions for tracking work.
2. Run the project's tests before you finish, and fix what the work broke.
${questionRules({ taskId, ask, autonomy, guidePath })}
4. Close the work:
   - Set the task to \`done\` if it is finished. If it is not finished and no question blocks it, set it to \`in-progress\` with a note that says where it stopped.
   - Run \`${jtrek} checkin\` and \`${jtrek} build\`, and then the gates: \`${jtrek} check\`, \`${jtrek} build --check\` and \`${jtrek} agent --check\`.
   - Commit everything in one commit whose message names ${taskId}. Do not push, do not merge and do not switch branches.

A program checks three things after this session exits: that no checkout is open, that \`git status\` shows nothing uncommitted, and that the gates pass. The session is finished only when all three hold.`;
}

/**
 * The message that resumes a session which exited without closing.
 *
 * It names what the driver found, and it quotes the session's last message back. The quote is
 * there because an agent that ended its turn on a question needs to see that the question went
 * unanswered.
 */
export function resumePrompt({ taskId, lastMessage, problems }) {
  const found = problems.map((problem) => `- ${problem.text}`).join('\n');
  const quoted = lastMessage
    ? `Your last message was:\n\n> ${lastMessage.trim().split('\n').join('\n> ')}\n\n`
    : '';
  return `The session for ${taskId} exited, but it has not closed. A program checked the project and found:

${found}

${quoted}Nobody read that message, and nobody will answer a question asked in the chat. Handle any question as the first message said, then finish the steps under "Close the work" so that no checkout is open, nothing is uncommitted and the gates pass.`;
}
