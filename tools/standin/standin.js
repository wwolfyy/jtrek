/**
 * tools/standin/standin.js — what the stand-in is told, and how its reply is read.
 *
 * The stand-in is a fresh agent that answers a working session's question in the owner's place
 * while the owner is away. It knows only what this file hands it: a guide the owner wrote for the
 * project, the question, and the project's files, which it may read and may not change.
 *
 * The stand-in gives one of two verdicts. `answer` means it decided, and the session acts on the
 * answer. `escalate` means the decision is the owner's, and the session writes the question down
 * for the owner instead. This file starts no process. A harness module under `../harness/` runs
 * the agent, and `ask.js` connects the two.
 */

export const VERDICTS = ['answer', 'escalate'];

/**
 * The shape the stand-in's reply must have, as a JSON Schema.
 *
 * The agent is started with this schema, so its reply is one JSON object and not prose. `reason`
 * is required for both verdicts, because the owner reads it in the morning to judge the answer.
 */
export const REPLY_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: VERDICTS },
    answer: { type: 'string' },
    reason: { type: 'string' },
  },
  required: ['verdict', 'answer', 'reason'],
  additionalProperties: false,
};

/**
 * Builds the whole instruction for the stand-in.
 *
 * The rule about choices that are hard to undo or cost money is stated here even though the
 * working session is told the same rule. A session can misjudge its own question, and the
 * stand-in is the second place where such a question is caught.
 */
export function buildInstruction({ guide, question, taskId }) {
  return `You answer a question in the place of a project's owner, who is away and cannot be reached. An AI coding agent is working on task ${taskId} in the current directory, with nobody watching, and it has stopped on the question below. It will act on your reply at once.

You may read the project's files to understand the question. Do not change any file and do not run anything that changes the project.

Reply with one JSON object that has three fields:
- "verdict" is "answer" when you decide the question, and "escalate" when the owner must decide it.
- "answer" is what the agent should do, in one or two plain sentences. Leave it empty when the verdict is "escalate".
- "reason" says why, in one or two sentences, and names the part of the guide you relied on if there is one.

Rules, in this order:
1. Use the verdict "escalate" when the choice would be hard to undo or would cost money. Deleting data, using a paid service, publishing or deploying anything outside this machine, sending anything to other people, and changing the project's goal are such choices. This holds even when the guide seems to allow the choice.
2. When the owner's guide answers the question, give that answer.
3. When the guide does not answer it and the choice is easy to undo, choose the simplest option that fits the project's goal as the guide states it, and say in "reason" that the guide did not cover it.
4. When you cannot tell what the question is about, use the verdict "escalate".

# The owner's guide

${guide.trim()}

# The agent's question

${question.trim()}
`;
}

/**
 * Reads the stand-in's reply, and throws when it is not a verdict in the agreed shape.
 *
 * A reply that cannot be read is never treated as an answer. `ask.js` lets the error end the
 * command with a failure, and the working session is told to treat a failure as `escalate`.
 */
export function parseReply(text) {
  let reply;
  try {
    reply = JSON.parse(text);
  } catch (error) {
    throw new Error(`The stand-in's reply is not JSON: ${text.slice(0, 200)}`, { cause: error });
  }
  if (!VERDICTS.includes(reply?.verdict)) {
    throw new Error(`The stand-in's reply has no verdict of ${VERDICTS.join(' or ')}.`);
  }
  if (typeof reply.answer !== 'string' || typeof reply.reason !== 'string') {
    throw new Error("The stand-in's reply lacks the text fields answer and reason.");
  }
  if (reply.verdict === 'answer' && reply.answer.trim() === '') {
    throw new Error("The stand-in's reply has the verdict answer and an empty answer.");
  }
  return { verdict: reply.verdict, answer: reply.answer.trim(), reason: reply.reason.trim() };
}

/** What the working session reads on standard output after it asked. */
export function messageForSession({ verdict, answer, reason }) {
  if (verdict === 'answer') {
    return `ANSWER from the owner's stand-in: ${answer}
Reason: ${reason}
Act on this answer. Write the question and this answer into the task's prose file, so that the owner can find them.
`;
  }
  return `ESCALATE: the owner's stand-in did not decide this question, because the owner must.
Reason: ${reason}
Do not make this choice. Write the question as a record of type question for the owner, as the session's first message says.
`;
}

/**
 * One question and its outcome, as an entry of the Markdown log the owner reads on waking.
 *
 * `outcome` is a verdict, or `failed` when the stand-in gave no readable reply. A failed question
 * is logged too, because the owner needs to know that the session got no answer. `standin` is the
 * role that answered, so that the owner can tell which harness and model gave each answer.
 */
export function logEntry({ time, taskId, question, outcome, answer, reason, standin, tokens }) {
  const quoted = question.trim().split('\n').join('\n> ');
  const model = standin.model ?? 'its default model';
  return `## ${time} — ${taskId} — ${outcome}

> ${quoted}

- **Answer:** ${answer || 'None.'}
- **Reason:** ${reason || 'None.'}
- **Answered by:** ${standin.harness}, on ${model}, using ${tokens} tokens.

`;
}
