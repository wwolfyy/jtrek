/**
 * src/commands/cross-review.js implements `jtrek cross-review`, which starts the cross-family reviewer of a
 * finished feature or plan section and prints the report it returns.
 *
 * The review procedure installed in the project has four stages, and a fifth that runs only when
 * the owner chooses fixes in the report of the fourth. The second stage, the cross-family review,
 * runs once before the report and again after the fixes when they changed code or an instruction.
 * It must be made by an agent from a different family of models from the one that wrote the code, because models of
 * one family tend to share blind spots (`R-000417`). A session cannot start such an agent from
 * inside its own harness, so this command starts another lab's command-line agent as a separate
 * process, read-only and without interaction (`R-000413`). The rule that the two families differ
 * is enforced here, in code, rather than by the wording of the procedure.
 *
 * The `cross_review` block of `jtrek.json` names the agent to start, the family of the model that
 * writes the project's code, the family of the reviewer's model and, optionally, the model to ask
 * for. The owner chose to record both families there rather than infer the writer's family from the
 * model a session runs on. A project that changes the model writing its code therefore changes the
 * setting too.
 *
 * This command gathers everything that the reviewer's section of the cross-family stage procedure
 * asks the reviewer to read into one instruction, and passes it on the agent's standard input. It
 * first did so because it was not known whether each agent's read-only mode lets the agent run
 * `git` or `jtrek query` itself. The first real review with agy showed that a refused command can
 * end the review without a report, so the instruction also names the few commands the reviewer may
 * run, and explains how to read the store with `jtrek query` and `jtrek history` (R-000567 to
 * R-000569). `git` is not among those commands, so the command hands the reviewer the diff of a
 * feature. The diff was first part of the instruction. An agent can cut a long message short, so the
 * diff is now written into files that the instruction names, and each file ends with a token that
 * the report has to hold (R-000767 to R-000770). `src/review-change.js` explains both. For a plan
 * section, the instruction lists the changed files instead of handing over their diff, and the
 * reviewer reads them itself.
 *
 * The command writes nothing in the project. The files of a feature's diff are written to the
 * system's temporary directory and removed when the reviewer ends (R-000771). A command that is
 * stopped by SIGINT, SIGTERM or SIGHUP while the reviewer runs stops the reviewer and removes the
 * files before it ends (R-000792, R-000793). A command that is stopped by one of them before it
 * has started the reviewer starts none, and removes the files too (R-000806, R-000809). The reviewer's report
 * goes to stdout, and everything else to stderr. The report is printed whatever it says, and the
 * command then exits 1 unless the report ends with the closing line of a complete review (R-000685,
 * R-000686 and R-000731) and holds the token of every file of the diff (R-000770).
 *
 * Usage:
 *   jtrek cross-review --feature <slug> [--base <branch>]
 *   jtrek cross-review --section <slug> [--base <branch>]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { UsageError } from '../errors.js';
import { createLogger } from '../logger.js';
import { PLAN_FILENAME, sectionSpans } from '../plan.js';
import { changeFilesInstruction, removeChangeFiles, unreadChangedFiles, writeChangeFiles } from '../review-change.js';
import { SUPPORTED_AGENTS, deferStopSignals, runReviewer } from '../reviewer.js';
import { fieldDescriptions } from '../schema-doc.js';
import { countsTowardsSection } from '../spec.js';
import { ID_ORDER, createDatabase, fromRow, openStore } from '../store.js';
import { readText } from '../text.js';

const logger = createLogger('jtrek/cross-review');

export const USAGE = `
Usage:
  jtrek cross-review --feature <slug> [--base <branch>]   review a finished feature's branch
  jtrek cross-review --section <slug> [--base <branch>]   review a finished plan section

Starts the reviewer that the 'cross_review' block of jtrek.json names, read-only and without
interaction, gives it the section "For the cross-family reviewer" of the installed procedure of
the cross-family stage, docs/review-cross.md, together with the requirements and the change,
and prints its report. --base is the branch the work merges into, and is main by default.
Writes nothing in the project. For a feature, the change is written into files in the system's
temporary directory, which are removed when the reviewer ends.
`.trim();

const FAMILY_SETTINGS = ['writer_family', 'reviewer_family'];

const REQUIRED_SETTINGS = ['agent', ...FAMILY_SETTINGS];

const DEFAULT_BASE = 'main';

// A diff of a whole feature can be large, and the default limit of `execFileSync` is one megabyte,
// beyond which it fails.
const MAX_OUTPUT = 256 * 1024 * 1024;

export function parseArgs(argv) {
  const args = { feature: null, section: null, base: DEFAULT_BASE, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    switch (flag) {
      case '--feature':
      case '--section':
      case '--base':
        // A value that begins with a dash is the next flag, given where the value was left out.
        // No slug or branch can begin with one, because git refuses such a branch name (R-000590).
        if (!value || value.startsWith('-')) throw new UsageError(`${flag} needs a value.\n\n${USAGE}`);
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

  if ((args.feature === null) === (args.section === null)) {
    throw new UsageError(`Pass exactly one of --feature <slug> and --section <slug>.\n\n${USAGE}`);
  }
  return args;
}

/**
 * Returns the `cross_review` block of `jtrek.json`, after refusing one that cannot start a reviewer of
 * another family. Each refusal is thrown before any reviewer is started.
 */
function reviewSettings(store) {
  const settings = store.config?.cross_review;
  if (!settings) {
    throw new Error(
      `jtrek.json has no 'cross_review' block, so no reviewer is named. Add one, such as ` +
        `"cross_review": { "agent": "codex", "writer_family": "anthropic", "reviewer_family": "openai" }.`
    );
  }
  const missing = REQUIRED_SETTINGS.filter((key) => !settings[key]);
  if (missing.length > 0) {
    throw new Error(`The 'cross_review' block in jtrek.json lacks ${missing.join(', ')}.`);
  }
  if (!SUPPORTED_AGENTS.includes(settings.agent)) {
    throw new Error(
      `The 'cross_review' block in jtrek.json names the agent '${settings.agent}', which jtrek cannot ` +
        `start. The supported agents are ${SUPPORTED_AGENTS.join(', ')}.`
    );
  }
  // A family that is not text, or is only spaces, names no family, so the two could not be told
  // apart (R-000591). Spaces at either end are ignored when the two are compared (R-000466).
  const unnamed = FAMILY_SETTINGS.filter(
    (key) => typeof settings[key] !== 'string' || settings[key].trim() === ''
  );
  if (unnamed.length > 0) {
    throw new Error(
      `The 'cross_review' block in jtrek.json gives ${unnamed.join(' and ')} a value that names no ` +
        `family. Each must be text, such as "anthropic" or "openai".`
    );
  }
  if (settings.writer_family.trim().toLowerCase() === settings.reviewer_family.trim().toLowerCase()) {
    throw new Error(
      `The 'cross_review' block in jtrek.json places the reviewer in the writer's own family ` +
        `'${settings.writer_family}'. The reviewer must come from a different family of models, ` +
        `because models of one family tend to share blind spots.`
    );
  }
  // The model is optional, and a block that leaves it out or sets it to null gives none. A model
  // that is given has to be text that names something. Any other value would reach the agent after
  // `--model` as a meaningless word, or would be left out without telling the caller (R-000791).
  const { model } = settings;
  if (model !== undefined && model !== null && (typeof model !== 'string' || model.trim() === '')) {
    throw new Error(
      `The 'cross_review' block in jtrek.json gives model a value that names no model. It must be ` +
        `text, such as "o3", or be left out.`
    );
  }
  return settings;
}

/**
 * Returns the text of the document `name` that `jtrek agent install` writes into the store's `docs`
 * directory, together with its path. A missing document is refused with a message that says what the
 * instruction takes from it, given as `purpose`, and how to restore it, rather than with the operating
 * system's bare "no such file" error, which says neither (R-000689, R-000710).
 */
function installedDoc(store, name, purpose) {
  const docPath = path.join(store.dir, 'docs', name);
  if (!fs.existsSync(docPath)) {
    throw new Error(
      `${docPath} is missing. The reviewer's instruction takes ${purpose} from it. ` +
        "Run 'jtrek agent install' to restore it."
    );
  }
  return { docPath, text: readText(docPath) };
}

/**
 * The heading of the section of the cross-family stage's procedure that is written for the reviewer
 * (R-000705). The rest of that procedure is for the session that runs the stage, and it tells that
 * session to take a task, record findings and commit, which a reviewer told to write nothing must
 * not read as its own instruction. The command therefore sends this section alone.
 */
const REVIEWER_HEADING = 'For the cross-family reviewer';

/**
 * Returns the section of the installed cross-family stage procedure that is written for the
 * reviewer, from its heading to the next heading of the same level.
 */
function reviewerSection(store) {
  const purpose = `the section "${REVIEWER_HEADING}"`;
  const { docPath, text } = installedDoc(store, 'review-cross.md', purpose);
  const start = text.search(new RegExp(`^## ${REVIEWER_HEADING}\\b`, 'm'));
  if (start === -1) {
    throw new Error(`${docPath} has no ${purpose}. Run 'jtrek agent install' to restore it.`);
  }
  const next = text.slice(start + 1).search(/^## /m);
  return text.slice(start, next === -1 ? text.length : start + 1 + next).trim();
}

/**
 * The commands the reviewer may run (R-000569). None of them can write a file. They are the commands
 * the owner allowed in the settings of the agent agy on 2026-10-25, because agy ends the whole review
 * with an empty response when it refuses a command, as `R-000463` records. Codex's read-only sandbox
 * lets all of them run, because none of them writes.
 */
const ALLOWED_COMMANDS = ['jtrek query', 'jtrek history', 'ls', 'cat', 'grep'];

/**
 * Returns one line per column a `jtrek query` predicate can name, with the meaning the installed
 * schema document gives it (R-000568). The columns are read from the schema that `jtrek query`
 * runs against, so the list cannot name a column the query would refuse. A column the document does
 * not describe is refused rather than listed without a meaning, because the installed document is
 * then out of date.
 */
function columnLines(store) {
  const { docPath, text } = installedDoc(store, 'schema.md', 'the meaning of each column a query can name');
  const descriptions = fieldDescriptions(text);
  const db = createDatabase({ schemaPath: store.schemaPath });
  let columns;
  try {
    columns = db.prepare('PRAGMA table_info(current_records)').all().map((column) => column.name);
  } finally {
    db.close();
  }
  return columns.map((name) => {
    if (!descriptions.has(name)) {
      throw new Error(`${docPath} does not describe the column '${name}'. Run 'jtrek agent install' to restore it.`);
    }
    return `- \`${name}\` — ${descriptions.get(name)}`;
  });
}

/**
 * Returns the part of the instruction that says how to read the store (R-000567), which columns a
 * query can name (R-000568), which commands the reviewer may run (R-000569), and how to read a file
 * or an output that a command would return only in part (R-000773, R-000774).
 */
function storeAndCommands(store) {
  return [
    '## Reading the store, and the commands allowed',
    `You may run only these commands: ${ALLOWED_COMMANDS.map((command) => `\`${command}\``).join(', ')}. ` +
      'Running any other command can end the review without a report, because the command is refused ' +
      'and the refusal can end your turn.',
    // The Antigravity CLI gave its model only about 10 KB of the output of `cat` on a large file, the
    // beginning and the end with a marker between them, while its own file-reading tool returned the
    // whole file over several calls (R-000772). The two paragraphs below tell the reviewer to prefer
    // that tool (R-000773) and to read what a shortened output left out (R-000774). They are written
    // for any agent, because it is not known which of the other agents shorten a command's output.
    'Read a file with your own file-reading tool when you have one, rather than with `cat`. Such a tool ' +
      'returns a long file in parts and says when more remains, so the whole file can be read.',
    'The output of a command may reach you shortened, with a marker in place of the part left out, ' +
      'because some agents pass on only the beginning and the end of a long output. When an output holds ' +
      'such a marker, read the part left out before you rely on that output. If the marker or a line ' +
      'beside it names a file that holds the whole output, read that file. Otherwise run the command ' +
      'again so that it prints less, such as `jtrek query` with fewer ids or `grep` with a narrower ' +
      'pattern.',
    'Read the records of the store with the three commands below. `jtrek query` and `jtrek history` ' +
      'read the store and write nothing. Do not read `registry.ndjson` itself, because it also holds ' +
      'every earlier revision of each record.',
    [
      '- `jtrek query --id <id>` prints the current revision of the record `<id>` as JSON. `--id` can be given more than once.',
      '- `jtrek query --query "<SQL predicate>"` prints the current revision of every record that matches the predicate, ' +
        'as JSON. The predicate is placed after `WHERE` in a query of the current revision of every record, as in ' +
        '`jtrek query --query "type = \'requirement\' AND status = \'done\'"`.',
      '- `jtrek history --id <id>` prints every revision of the record `<id>`, oldest first, as JSON.',
    ].join('\n'),
    'A predicate can name these columns. `supersedes` and `files` hold JSON arrays, which SQLite reads ' +
      'with `json_each`, as in `EXISTS (SELECT 1 FROM json_each(supersedes) WHERE value = \'R-0142\')` and ' +
      '`EXISTS (SELECT 1 FROM json_each(files) WHERE value = \'src/main.js\')`. `related` holds a JSON object ' +
      'that maps each kind of relation to an array of ids. `json_each(related)` returns those arrays rather ' +
      'than the ids inside them, so a predicate written with it matches nothing. Read `related` with ' +
      '`json_tree` to find an id under any kind, as in ' +
      '`EXISTS (SELECT 1 FROM json_tree(related) WHERE value = \'R-0142\')`, or with a path that names one ' +
      'kind, as in `EXISTS (SELECT 1 FROM json_each(related, \'$.implements\') WHERE value = \'R-0142\')`.',
    columnLines(store).join('\n'),
  ].join('\n\n');
}

/**
 * Returns the current revision of every requirement whose `column` holds `value`, except one that
 * was abandoned or superseded. Such a requirement no longer describes the product, so the reviewer
 * is not asked to judge the code against it, and a section does not look for the merge of a feature
 * that only such requirements tie to it (R-000474, R-000476, R-000593). The test is the one the spec
 * uses to tie a feature to its section. The value comes from the command line, so it is passed to
 * SQLite as a parameter rather than written into the query. `column` is always one of this module's
 * own constants.
 */
function requirementsWhere(store, column, value) {
  const { db } = openStore({ registryPath: store.registryPath, schemaPath: store.schemaPath });
  try {
    return db
      .prepare(
        `SELECT * FROM current_records WHERE type = 'requirement' AND ${column} = ? ORDER BY ${ID_ORDER}`
      )
      .all(value)
      .map(fromRow)
      .filter(countsTowardsSection);
  } finally {
    db.close();
  }
}

function requirementList(requirements) {
  if (requirements.length === 0) return 'No requirement names it.';
  return requirements.map((r) => `- ${r.id} (${r.status}): ${r.statement}`).join('\n');
}

// Every caller puts `--end-of-options` before the values that come from the command line. Without
// it, git would read such a value as one of its own options when it began with a dash, as a base
// branch named `--output=<file>` would.
function git(store, args) {
  return execFileSync('git', args, {
    cwd: store.projectRoot,
    encoding: 'utf8',
    maxBuffer: MAX_OUTPUT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/**
 * The files of the store that are left out of the change handed to the reviewer, relative to the
 * store's directory (R-000475, R-000477). The first four record the work, and the reviewer is given
 * the requirements directly. The `docs` directory holds documents that `jtrek agent install`
 * generates. The plan, the spec, the architecture document and the coding standards stay in the
 * change, because the reviewer's section asks the reviewer to judge whether the documents still describe the code.
 */
const LEFT_OUT = ['registry.ndjson', 'registry.md', 'records/', 'jtrek_handoff.md', 'docs/'];

/** Returns the left-out files as paths relative to the project root, with `/` as the separator. */
function leftOutPaths(store) {
  const storeDir = path.relative(store.projectRoot, store.dir).split(path.sep).join('/');
  return LEFT_OUT.map((file) => (storeDir ? `${storeDir}/${file}` : file));
}

/** Returns the pathspecs that restrict a git command to everything except the left-out files. */
function leftOutPathspecs(store) {
  return ['--', '.', ...leftOutPaths(store).map((file) => `:(exclude)${file.replace(/\/$/, '')}`)];
}

/** Returns the sentence that tells the reviewer which files were left out, on a single line. */
function leftOutNote(store) {
  const files = leftOutPaths(store).map((file) => `\`${file}\``);
  return (
    `The store's files ${files.slice(0, -1).join(', ')} and ${files.at(-1)} were left out of the ` +
    'change on purpose, because they record the work or are generated, and the requirements are ' +
    'given above. Do not report their absence as missing work.'
  );
}

/**
 * The options that make `git diff` print its own plain diff whatever the git configuration says
 * (R-000776). `writeChangeFiles` divides the output at the header line that git prints before the
 * part for each changed file, so the output must hold that line unchanged for every changed file.
 * Three settings in a user's or a repository's configuration break that, and each option below
 * overrides one of them:
 *
 * - `color.ui=always` or `color.diff=always` puts an escape sequence in front of each header line.
 * - `diff.external` replaces git's diff with the output of another program.
 * - `diff.submodule=log` or `diff.submodule=diff` prints the log or the diff of a submodule in
 *   place of the two lines that name its old and its new commit. `short` is git's default.
 */
const PLAIN_DIFF = ['--no-color', '--no-ext-diff', '--submodule=short'];

/**
 * Returns the instruction for the review of a feature, together with the files that hold the
 * feature's change, which the caller removes once the reviewer has ended (R-000771). `change` is
 * null when the feature changed no file.
 *
 * The files are written last, after every part of the instruction that can be refused, such as a
 * missing installed document. A run that is refused therefore writes no file.
 */
function featureInstruction(store, slug, base) {
  const range = `${base}...feature/${slug}`;
  const selection = ['--end-of-options', range, ...leftOutPathspecs(store)];
  const diff = git(store, ['diff', ...PLAIN_DIFF, ...selection]);
  // `-z` ends each name with a NUL character and prints it as it is. Without it, git puts a name
  // that holds an unusual character between double quotes and escapes it.
  const changedFiles = git(store, ['diff', '--name-only', '-z', ...selection]).split('\0').filter(Boolean);
  const before = [
    `# Cross-family review of the feature \`${slug}\``,
    'Follow the procedure below. The requirements and the change it asks you to read are given after it.',
    reviewerSection(store),
    storeAndCommands(store),
    `## The requirements of the feature \`${slug}\``,
    requirementList(requirementsWhere(store, 'feature', slug)),
    '## The change',
    leftOutNote(store),
  ];
  const change = writeChangeFiles(diff, changedFiles);
  return { instruction: [...before, changeFilesInstruction(change, range)].join('\n\n'), change };
}

/** Returns the plan section's heading and text, or throws when the plan has no such section. */
function sectionText(store, slug) {
  const planPath = path.join(store.dir, PLAN_FILENAME);
  const text = fs.existsSync(planPath) ? readText(planPath) : null;
  const span = sectionSpans(text).find((section) => section.slug === slug);
  if (!span) throw new Error(`The plan at ${planPath} has no section '${slug}'.`);
  return text.slice(span.start, span.end).trim();
}

/**
 * Returns every file changed by a merge into `base` of one of the given feature branches, together
 * with the branches whose merge was found.
 *
 * A merge is recognised by the subject git writes for it, "Merge branch 'feature/<slug>'", which
 * is the only place a merge commit names the branch it merged once that branch is deleted. A merge
 * whose subject was rewritten, or one made through a GitHub pull request, is therefore not found.
 * The caller reports each branch missing from `found`, so that a partial list is never silent
 * (R-000495).
 */
function mergedFiles(store, base, branches) {
  const merges = git(store, ['log', '--first-parent', '--merges', '--format=%H %s', '--end-of-options', base]);
  const hashes = [];
  const found = new Set();
  for (const line of merges.split('\n').filter(Boolean)) {
    const [hash, ...subject] = line.split(' ');
    const merged = subject.join(' ').match(/^Merge branch '([^']+)'/)?.[1];
    if (!branches.has(merged)) continue;
    found.add(merged);
    hashes.push(hash);
  }
  if (hashes.length === 0) return { files: [], found };

  // One `git log` lists the files each merge changed against its first parent, which is what a
  // `git diff` of the merge against its first parent lists, without starting git once per merge.
  const changed = git(store, [
    'log',
    '--no-walk=unsorted',
    '--diff-merges=first-parent',
    '--name-only',
    '--format=',
    '--end-of-options',
    ...hashes,
    ...leftOutPathspecs(store),
  ]);
  const files = new Set(changed.split('\n').filter(Boolean));
  return { files: [...files].sort(), found };
}

function sectionInstruction(store, slug, base) {
  // The documents and the section are read first, because each throws when it is missing. A run
  // that is going to be refused then prints no warning about a missing merge before the refusal,
  // which would bury the reason nothing ran under warnings about something else (R-000711).
  const procedure = reviewerSection(store);
  const storeDescription = storeAndCommands(store);
  const section = sectionText(store, slug);
  const requirements = requirementsWhere(store, 'plan', slug);
  const branches = new Set(
    requirements.filter((r) => r.feature).map((r) => `feature/${r.feature}`)
  );
  const { files, found } = mergedFiles(store, base, branches);
  const missing = [...branches].filter((branch) => !found.has(branch)).sort();
  const missingLines = missing.map(
    (branch) => `- The merge of \`${branch}\` into \`${base}\` was not found, so its files are not listed.`
  );
  for (const branch of missing) {
    logger.warn(
      `The merge of '${branch}' into '${base}' was not found, so the reviewer is not shown its files.`
    );
  }
  const instruction = [
    `# Cross-family review of the plan section \`${slug}\``,
    'Follow the procedure below. The section, its requirements and the files it changed are given after it.',
    procedure,
    storeDescription,
    '## The plan section',
    section,
    `## The requirements of the plan section \`${slug}\``,
    requirementList(requirements),
    '## The change',
    leftOutNote(store),
    files.length === 0
      ? `No merge into \`${base}\` of a branch of this section's features was found, so no file is listed.`
      : `These files were changed by merges into \`${base}\` of the branches of this section's ` +
        `features. Read them yourself.\n\n${files.map((file) => `- ${file}`).join('\n')}`,
    ...(missing.length === 0
      ? []
      : [
          'The change above is incomplete. Say in the report which part of the section was not ' +
            `reviewed for this reason.\n\n${missingLines.join('\n')}`,
        ]),
  ].join('\n\n');
  // A section's instruction lists the changed files and hands over no diff, so no file is written.
  return { instruction, change: null };
}

/**
 * The two lines with which the reviewer's section of the cross-family stage procedure asks the
 * reviewer to end its report (R-000712). A reviewer that could not review once printed an apology and exited 0, and the command
 * then passed it on as a clean review (R-000681). The closing line is what lets the command tell a
 * review that found nothing from a review that never happened, for every agent.
 */
const COMPLETE_LINE = 'END OF REVIEW: complete';
const NOT_COMPLETED_PREFIX = 'END OF REVIEW: not completed, because ';

/**
 * Returns the report's closing line, which is its last line that is not blank. Whitespace around it
 * is removed, and so is markdown emphasis wrapped around the whole line, such as `**` or backticks,
 * because models often add these (R-000685). Returns an empty string for a report with no such line.
 *
 * Emphasis counts as wrapped around the line only when the run of emphasis characters that opens the
 * line also closes it, in reverse order, so that `**` and a backtick opening the line must be closed
 * by a backtick and `**`. Characters at the end of a line that no matching run opens belong to the
 * reason the line gives, such as the closing backtick of a file name, and are kept (R-000703).
 */
function closingLine(report) {
  const last = (report.split('\n').findLast((line) => line.trim() !== '') ?? '').trim();
  const opening = last.match(/^[*_`]*/)[0];
  const closing = [...opening].reverse().join('');
  if (opening === '' || last.length < opening.length * 2 || !last.endsWith(closing)) return last;
  return last.slice(opening.length, last.length - closing.length).trim();
}

/**
 * Throws, naming the agent, unless the report ends with the line of a complete review. A report that
 * ends with the line of a review that did not complete fails with the reason it gives (R-000686). A
 * report that ends with neither line, or is empty, fails too (R-000731). The caller prints the report
 * before calling this, so that any findings in it can still be recorded.
 */
function requireCompleteReview(agent, report) {
  const line = closingLine(report);
  if (line === COMPLETE_LINE) return;
  const reason = line.startsWith(NOT_COMPLETED_PREFIX) ? line.slice(NOT_COMPLETED_PREFIX.length).trim() : '';
  if (reason) {
    throw new Error(
      `The reviewer '${agent}' reported that it did not complete the review, because "${reason}". ` +
        'Its report was printed on standard output, and any findings in it still count.'
    );
  }
  throw new Error(
    `The reviewer '${agent}' returned a report that did not end with the closing line '${COMPLETE_LINE}' or ` +
      `'${NOT_COMPLETED_PREFIX}<reason>', so the review cannot be taken as complete. Whatever the ` +
      'reviewer returned was printed on standard output.'
  );
}

/**
 * Throws, naming the agent and each changed file concerned, when the report lacks the token of a
 * file of the change (R-000770). The caller has already established that the report ends with the
 * closing line of a complete review, and has printed the report.
 */
function requireWholeChangeRead(agent, report, change) {
  const unread = unreadChangedFiles(report, change);
  if (unread.length === 0) return;
  throw new Error(
    `The reviewer '${agent}' reported the review complete, but its report lacks the token of ` +
      `${unread.length} of the ${change.files.length} file(s) that hold the change. Each file ends with its ` +
      'token, so the reviewer did not read these to the end, and the review cannot be taken as complete. ' +
      `The change to each of these files is concerned: ${unread.join(', ')}. The report was printed on ` +
      'standard output, and any findings in it still count.'
  );
}

/**
 * Returns the error the command ends with when the given signal asked it to stop before it had
 * started the reviewer (R-000810, R-000812). When the signal also ended the git that the command
 * was running, `gitError` is the error which that git raised. It is attached as the cause, so that
 * the error this one replaces is not lost.
 */
function stoppedBeforeReviewer(signal, gitError) {
  return new Error(
    `jtrek cross-review was stopped by ${signal} before the reviewer was started, so no reviewer was ` +
      'started and no report was produced.',
    { cause: gitError }
  );
}

/**
 * Runs the command and returns a promise of its exit code. The command waits for the reviewer
 * without blocking, so that it can react when it is asked to stop while the reviewer runs
 * (`src/reviewer.js` explains how). `bin/jtrek.js` waits for the promise.
 */
export async function run(argv, store) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }

  const settings = reviewSettings(store);
  // The files of a feature's change are written before the reviewer is started. A signal that
  // asks the command to stop in between must not end it at once, because the files would then
  // stay behind (R-000806). `deferStopSignals` explains how the signal is handled instead.
  const stopSignals = deferStopSignals();
  let change = null;
  let report;
  try {
    let instruction;
    try {
      ({ instruction, change } = args.feature
        ? featureInstruction(store, args.feature, args.base)
        : sectionInstruction(store, args.section, args.base));
    } catch (error) {
      // Building the instruction runs git, and Ctrl-C in a terminal sends SIGINT to git as well as
      // to this command. Git then ends on the signal, and `execFileSync` throws an error that names
      // that signal and reads as a failure of git. When this command received the same signal, it
      // was stopped, and it says so in place of reporting a failure of git (R-000812). An error of
      // git that names no signal, or another signal, is a real failure and is passed on.
      if (error.signal && error.signal === (await stopSignals.received())) throw stoppedBeforeReviewer(error.signal, error);
      throw error;
    }
    // A command that was asked to stop before the review began starts no reviewer (R-000809), and
    // says so (R-000810). Starting the reviewer and stopping it straight away would not be enough,
    // because a reviewer may ignore the signal and would then run the whole review.
    const stoppedBy = await stopSignals.received();
    if (stoppedBy) throw stoppedBeforeReviewer(stoppedBy);
    report = await runReviewer({
      agent: settings.agent,
      family: settings.reviewer_family,
      model: settings.model,
      instruction,
      cwd: store.projectRoot,
    });
  } finally {
    // The files are removed however the reviewer ended, including when it could not be started,
    // when the command was asked to stop and stopped the reviewer (R-000792), and when it was
    // asked to stop before it had started one (R-000806).
    removeChangeFiles(change);
    stopSignals.end();
  }
  process.stdout.write(report);
  requireCompleteReview(settings.agent, report);
  requireWholeChangeRead(settings.agent, report, change);
  return 0;
}
