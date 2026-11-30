/**
 * src/commands/review-model.js implements `jtrek review-model`, which compares the model a stage of
 * the review ran on with the model that `jtrek.json` names for that stage.
 *
 * The review of a finished feature or plan section runs in stages, and each stage runs in a session
 * of its own. The `review` block of `jtrek.json` may name a model for each stage, under `models`.
 * jtrek does not start those sessions, so it cannot choose the model one runs on. The session
 * instead gives this command its stage and the model it runs on, and the command warns when that
 * model is not the one the block names.
 *
 * The command warns and never refuses. The owner decided this on 2026-11-28, and R-000754 records
 * it. The sessions will later be started by a program rather than by a person, and the named model
 * may not be available to that program. A refusal would then stop the review for a reason that the
 * program cannot remedy.
 *
 * The command writes nothing. The stage's procedure tells the session to write the model into the
 * note of the stage's task and into the section the stage appends to the review task's prose file.
 *
 * The command cannot verify the model it is given. A session reports its own model, so the command
 * catches a session that ran on another model and said so, but not one that named its model wrongly.
 *
 * Usage:
 *   jtrek review-model --stage <stage> --model <name>
 */

import { UsageError } from '../errors.js';
import { createLogger } from '../logger.js';

const logger = createLogger('jtrek/review-model');

/**
 * The names a stage of the review is given by, in the order the stages run. Each is also a key of
 * `review.models` in `jtrek.json`. `cross` names the session that runs the cross-family stage. The
 * reviewer that session starts is named by `cross_review.model` instead, because `jtrek cross-review`
 * starts that reviewer itself and passes it the model.
 */
const STAGES =['refactor', 'cross', 'arbitrate', 'report', 'fix', 'final-refactor'];

export const USAGE = `
Usage:
  jtrek review-model --stage <stage> --model <name>

Compares <name>, the model the session of a review stage runs on, with the model that
'review.models' in jtrek.json names for that stage. Prints both, and warns on standard error when
they differ. Exits 0 either way. <stage> is one of ${STAGES.join(', ')}.
Writes nothing.
`.trim();

export function parseArgs(argv) {
  const args = { stage: null, model: null, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    switch (flag) {
      case '--stage':
      case '--model':
        // A value that begins with a dash is the next flag, given where the value was left out. No
        // stage begins with a dash, and no model name known to this project does (R-000788).
        // A value that holds only spaces names nothing. Without this check the command would print
        // an empty model name, and it would exit 0 without a warning in a project whose
        // `jtrek.json` names no model for the stage (R-000789).
        if (!value || value.trim() === '' || value.startsWith('-')) throw new UsageError(`${flag} needs a value.\n\n${USAGE}`);
        args[flag.slice(2)] = value;
        i += 1;
        break;
      case '--help':
      case '-h':
        args.help = true;
        return args;
      default:
        throw new UsageError(`Unknown argument '${flag}'.\n\n${USAGE}`);
    }
  }

  const missing = ['stage', 'model'].filter((key) => args[key] === null).map((key) => `--${key}`);
  if (missing.length > 0) {
    throw new UsageError(`Pass both --stage and --model. Missing: ${missing.join(', ')}.\n\n${USAGE}`);
  }
  if (!STAGES.includes(args.stage)) {
    throw new UsageError(
      `'${args.stage}' is not a stage of the review. The stages are ${STAGES.join(', ')}.\n\n${USAGE}`
    );
  }
  return args;
}

/**
 * Returns the model that `review.models` in `jtrek.json` names for `stage`, with the spaces at
 * either end removed, or null when it names none. A value that is not text, or that holds only
 * spaces, names no model.
 */
function namedModel(config, stage) {
  const named = config?.review?.models?.[stage];
  return typeof named === 'string' && named.trim() !== '' ? named.trim() : null;
}

export function run(argv, store) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }

  const given = args.model.trim();
  const named = namedModel(store.config, args.stage);
  const setting =
    named === null ? 'jtrek.json names no model for this stage.' : `jtrek.json names the model '${named}' for this stage.`;
  process.stdout.write(`Stage '${args.stage}' runs on the model '${given}'. ${setting}\n`);

  if (named !== null && named.toLowerCase() !== given.toLowerCase()) {
    logger.warn(
      `The stage '${args.stage}' runs on the model '${given}', but jtrek.json names the model '${named}' ` +
        `for it. Tell the owner before the stage's work begins, and write the model the stage ran on ` +
        `into the note of the stage's task and into the section it appends to the review task.`
    );
  }
  return 0;
}
