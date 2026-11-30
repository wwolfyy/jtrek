/**
 * src/review-change.js writes the change of a feature into files that the cross-family reviewer
 * reads, and checks from the reviewer's report that every one of them was read to its end.
 *
 * `jtrek cross-review` once put the whole output of `git diff` into the reviewer's instruction. An
 * agent may cut a long message short. The Antigravity CLI, agy 1.5.19, kept the first 191,583 bytes
 * of a message of 360,475 bytes and put the marker `<truncated 168892 bytes>` in place of the rest,
 * as a probe with synthetic text showed on 2026-11-28 (`R-000748`). A reviewer that did not notice
 * the marker then reviewed part of the change and reported the review complete. The change is
 * therefore written into files, which every supported agent can read in parts, and the instruction
 * only names them (R-000767).
 *
 * The change is divided into one file for each changed file, rather than into one large file or
 * into parts of a fixed size. A reviewer can then look up the change to a file by that file's name,
 * and the check below can name the changed files that were not read.
 *
 * Each file ends with a token, which is random text made for that file in that run (R-000768). The
 * instruction asks the reviewer to list in its report the token of every file it read to the end
 * (R-000769), and no token is written anywhere else. A report that lacks a token therefore shows
 * that the end of that file did not reach the reviewer (R-000770). The reviewer's own statement that
 * the review is complete cannot show this, because a reviewer whose input was cut short may not
 * know that it was. The token does not prove that the reviewer read the lines before it. It catches
 * a file that was cut short or never opened, which is the failure that occurred.
 *
 * The files are written to the system's temporary directory, outside the project, so that they
 * never appear in the project's working tree, and they are removed when the reviewer ends
 * (R-000771).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLogger } from './logger.js';

const logger = createLogger('jtrek/cross-review');

/** The start of the name of the directory that holds the files of one change. */
const DIRECTORY_PREFIX = 'jtrek-cross-review-';

/**
 * The line of `git diff` that begins the part for one changed file. No other line of the output can
 * begin with this text, because every line of a file's content begins with a space, a plus sign, a
 * minus sign or a backslash.
 */
const FILE_HEADER = /^(?=diff --git )/m;

/**
 * Divides the output of `git diff` into the part for each changed file, in the order git printed
 * them. An empty output has no part.
 *
 * Git prints two blocks, one straight after the other, for a path whose kind changed, as when a
 * regular file is replaced by a symbolic link at the same path. The first block deletes the old
 * file and the second creates the new one. Both begin with the same header line, because the
 * header names only the path, and `git diff --name-only` lists that path once. Two blocks in
 * succession with the same header line are therefore joined into one part, so that the parts still
 * agree in number with the changed files (R-000780). Two different changed files never share a
 * header line, so no other blocks are joined.
 */
function partsOf(diff) {
  const parts = [];
  let previousHeader = null;
  for (const block of diff.split(FILE_HEADER)) {
    if (block === '') continue;
    const header = block.split('\n', 1)[0];
    if (header === previousHeader) parts[parts.length - 1] += block;
    else parts.push(block);
    previousHeader = header;
  }
  return parts;
}

/** Returns the last line of a file of the change, which holds its token (R-000768). */
function tokenLine(token) {
  return `END OF THE CHANGE TO THIS FILE. TOKEN: ${token}\n`;
}

/**
 * Writes the change of a feature into a new directory, one file for each changed file, and returns
 * the directory together with a description of each file: the changed file it is for, its own path,
 * and its token. Returns null when the change is empty, and then writes nothing.
 *
 * `diff` is the output of `git diff` for the change, and `changedFiles` lists the files it changes,
 * in the same order, as `git diff --name-only` prints them for the same arguments. The two must
 * agree in number, because each part is named by the entry at its position. They can disagree only
 * if git prints the two in different ways, and the change is then refused rather than handed to the
 * reviewer under the wrong names.
 *
 * The directory can be read and written by the current user only, which is how `mkdtemp` creates
 * it, and each file is written with the same restriction, because the change may hold code that is
 * not public.
 */
export function writeChangeFiles(diff, changedFiles) {
  const parts = partsOf(diff);
  if (parts.length !== changedFiles.length) {
    throw new Error(
      `git lists ${changedFiles.length} changed file(s), but its diff holds ${parts.length} part(s), so ` +
        'the parts cannot be named and the change was not given to the reviewer.'
    );
  }
  if (parts.length === 0) return null;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), DIRECTORY_PREFIX));
  const width = Math.max(4, String(parts.length).length);
  try {
    const files = parts.map((part, index) => {
      const file = {
        changedFile: changedFiles[index],
        path: path.join(dir, `${String(index + 1).padStart(width, '0')}.diff`),
        token: `jtrek-${crypto.randomBytes(6).toString('hex')}`,
      };
      // A part ends with a newline unless git printed none, so one is added when it is missing,
      // and the token is always on a line of its own.
      fs.writeFileSync(file.path, `${part}${part.endsWith('\n') ? '' : '\n'}${tokenLine(file.token)}`, {
        mode: 0o600,
      });
      return file;
    });
    return { dir, files };
  } catch (error) {
    // The caller learns of the directory only from the value returned, so a failure part-way
    // through would leave the directory behind with part of the change in it.
    logger.error(`The files of the change could not be written to ${dir}, so the directory was removed.`);
    removeChangeFiles({ dir });
    throw error;
  }
}

/**
 * Removes the directory that `writeChangeFiles` returned, with the files in it (R-000771). `change`
 * is null for a review that wrote no file, and nothing is then removed.
 */
export function removeChangeFiles(change) {
  if (change === null) return;
  fs.rmSync(change.dir, { recursive: true, force: true });
}

/**
 * Returns the part of the instruction that tells the reviewer where the change is and how to
 * confirm that it was read (R-000767, R-000769). `range` is the range that was given to `git diff`,
 * which the text names so that the reviewer knows what the files hold.
 */
export function changeFilesInstruction(change, range) {
  if (change === null) {
    return `\`git diff ${range}\` without those files is empty, so the feature changed no file that is reviewed here.`;
  }
  return [
    `The change is the output of \`git diff ${range}\` without those files. It is not in this message, ` +
      'because a long message can be cut short before it reaches you. It is in the directory ' +
      `\`${change.dir}\`, which is outside the project, in one file for each changed file:`,
    change.files.map((file) => `- \`${file.path}\` holds the change to \`${file.changedFile}\`.`).join('\n'),
    'Read every one of these files to its last line. One read may return only part of a file and say ' +
      'so, and the rest is then read with further reads.',
    'The last line of each file holds a token. In your report, before the closing line, write one line ' +
      'that begins `CHANGE FILES READ:` and lists the token of every file that you read to its last line. ' +
      'Leave out the token of a file that you did not read to its end. `jtrek cross-review` looks for each ' +
      'token in the report, and a review whose report lacks one is not taken as complete.',
  ].join('\n\n');
}

/**
 * Returns the changed files whose token the report does not hold (R-000770), in the order of the
 * change. `change` is null for a review that wrote no file, and no file is then unread.
 */
export function unreadChangedFiles(report, change) {
  if (change === null) return [];
  return change.files.filter((file) => !report.includes(file.token)).map((file) => file.changedFile);
}
