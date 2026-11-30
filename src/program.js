/**
 * src/program.js decides how to start a program that is named rather than given by its path, such
 * as the reviewer `jtrek cross-review` starts (R-000560).
 *
 * On Windows, Node finds a program given by its bare name on PATH only as a `.exe` or `.com` file.
 * npm, however, installs an agent such as Codex as a `.cmd` wrapper beside a shell script, so the
 * bare name is not found and starting it fails with ENOENT (R-000551). Finding the wrapper is not
 * enough by itself, because Node 24 refuses to start a `.cmd` or `.bat` file except through a shell.
 * On Windows this module therefore looks for the name with each extension that PATHEXT lists, in
 * each directory on PATH, and starts a wrapper it finds through the shell.
 *
 * A wrapper is therefore started from one command line, which this module builds and `cmd.exe`
 * splits into its parts again. Each part is put in double quotes,
 * so that a part holding a space, such as the prompt given to Gemini CLI or the path of a folder
 * like `Program Files`, stays one argument. A part that would reach the program changed even inside
 * quotes is refused rather than escaped, as `unsafeForShell` explains.
 *
 * On every other platform, the bare name is returned unchanged, and the operating system finds the
 * program as it always has.
 */

import fs from 'node:fs';
import path from 'node:path';

const WRAPPER_EXTENSIONS = new Set(['.cmd', '.bat']);

/**
 * The extensions searched on Windows when PATHEXT is not set (R-000669). Windows sets PATHEXT
 * itself, but an environment handed to jtrek can leave it out. The list holds only the four kinds
 * of file that can be started as a program or through `cmd.exe`. Windows's own default list also
 * names script types such as `.JS` and `.VBS`, which neither Node nor `cmd.exe` can start by name.
 */
const DEFAULT_PATHEXT = '.COM;.EXE;.BAT;.CMD';

/**
 * Returns why `cmd.exe`, or the program a wrapper starts, would receive `part` changed when it is
 * put in double quotes, or null when it would receive it unchanged (R-000668).
 *
 * `cmd.exe` expands `%NAME%` even inside double quotes (R-000577), and no escape for a percent sign
 * on a command line works in every case. A double quote inside a part would have to be escaped,
 * and whether `cmd.exe` then still keeps `&`, `|`, `<` and `>` inside the quotes cannot be confirmed
 * without running it (R-000584). A part ending in a backslash would put that backslash before the
 * closing quote, and the started program reads `\"` as a literal quote rather than as the end of
 * the part (R-000673). Refusing such a part is therefore the only handling that does not depend on
 * how `cmd.exe` parses a line. The fixed arguments of the supported agents hold none of these.
 */
function unsafeForShell(part) {
  if (part.includes('"')) return 'holds a double quote';
  if (part.includes('%')) return 'holds a percent sign';
  if (part.endsWith('\\')) return 'ends in a backslash';
  return null;
}

/**
 * Puts a part of a command line in double quotes for `cmd.exe`, so that a part holding a space
 * stays one argument. Throws when the part would reach the program changed, naming the part.
 */
function quoted(part) {
  const reason = unsafeForShell(part);
  if (reason !== null) {
    throw new Error(
      `The reviewer's wrapper cannot be started through cmd.exe with '${part}', because it ${reason}, ` +
        'and cmd.exe or the reviewer would receive it changed.'
    );
  }
  return `"${part}"`;
}

/**
 * Returns the first file on PATH named `name` followed by an extension PATHEXT lists, searching the
 * directories in PATH's order and, in each, the extensions in PATHEXT's order. Returns null when
 * there is none. The extension is lowercased because npm writes its wrappers in lower case.
 *
 * `jtrek cross-review` uses it to find the reviewer, and `jtrek agent` uses it to find the guard's
 * command on Windows (R-000725). One search serves both, so that a change such as R-000670 cannot
 * reach one of them and miss the other, as R-000702 found.
 */
export function findOnWindowsPath(name, env) {
  // An entry holding a space or a semicolon may be written inside double quotes, as in
  // "C:\Program Files\nodejs". The quotes are not part of the directory's name, so they are
  // removed before the name is joined to the entry (R-000670).
  const dirs = (env.PATH ?? '')
    .split(';')
    .map((dir) => dir.replaceAll('"', ''))
    .filter(Boolean);
  const extensions = (env.PATHEXT ?? DEFAULT_PATHEXT).split(';').filter(Boolean);
  for (const dir of dirs) {
    for (const extension of extensions) {
      const candidate = path.join(dir, name + extension.toLowerCase());
      if (fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()) return candidate;
    }
  }
  return null;
}

/**
 * Returns the file, the arguments and the shell option with which `spawnSync` starts the program
 * `name` with the arguments `args`. `platform` and `env` default to those of the running process.
 * For a wrapper started through the shell, `file` is the whole quoted command line and `args` is
 * empty.
 *
 * When the program is not found on Windows, the bare name is returned, so that starting it fails as
 * it would without this lookup and the caller reports that the program could not be started.
 */
export function startCommand(name, args, { platform = process.platform, env = process.env } = {}) {
  if (platform !== 'win32') return { file: name, args, shell: false };

  const found = findOnWindowsPath(name, env);
  if (found === null) return { file: name, args, shell: false };
  if (!WRAPPER_EXTENSIONS.has(path.extname(found))) return { file: found, args, shell: false };
  // Node joins a file and its arguments with spaces when it starts them through a shell, and since
  // Node 24 it prints a deprecation warning whenever arguments are passed separately that way. The
  // parts are therefore joined here, already quoted, and passed as one command line (R-000672).
  return { file: [found, ...args].map(quoted).join(' '), args: [], shell: true };
}
