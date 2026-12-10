/**
 * tools/harness/roles.js — which harness and which model each role runs on.
 *
 * A role is a job that an agent does for the driver. The coder does the work of a task, and the
 * stand-in answers the coder's questions in the owner's place. Which harness and which model do
 * each job is the owner's choice, and it can differ from one machine to the next. It is read from
 * one file in the project, `.driver/config.json`, so that the driver and the command that asks
 * the stand-in read the same choice.
 *
 * The file is optional, and so is every part of it. An example that names everything:
 *
 *   {
 *     "coder":   { "harness": "claude", "model": "sonnet", "command": "claude" },
 *     "standin": { "harness": "codex",  "model": "gpt-5.6-luna", "command": "/opt/bin/codex" }
 *   }
 *
 * `harness` is one of the names in `HARNESSES`. `model` is passed to the harness as it is, and
 * without it the harness uses its own default. `command` is the harness's executable, for a
 * machine where it is not on the shell's `PATH`, and it defaults to the harness's name.
 */

import fs from 'node:fs';
import path from 'node:path';
import * as claude from './claude.js';
import * as codex from './codex.js';

/** The supported harnesses, by the name the configuration uses for them. */
export const HARNESSES = { claude, codex };

/**
 * The roles, each with the harness it runs on when the configuration does not say.
 *
 * The defaults put the two roles on different families of models, because an agent of the same
 * family as the coder tends to agree with it. A new role is added by adding an entry here.
 */
export const ROLE_DEFAULTS = { coder: 'claude', standin: 'codex' };

const ROLE_KEYS = ['harness', 'model', 'command'];

/** Returns the path of the configuration file of the project at `root`. */
export const configPath = (root) => path.join(root, '.driver', 'config.json');

/**
 * Turns the content of the configuration file into one complete entry per role.
 *
 * `config` is the parsed file, or an empty object when the project has none. Each role in the
 * result has `harness`, `command` and `model`, with `model` null when the harness's default is
 * wanted. Throws on a role, a key or a harness that is not known. A misspelt name would otherwise
 * be ignored, and the role would run on its default without the owner noticing.
 */
export function resolveRoles(config) {
  for (const role of Object.keys(config)) {
    if (!Object.hasOwn(ROLE_DEFAULTS, role)) {
      throw new Error(
        `The configuration names the role "${role}". The roles are ${Object.keys(ROLE_DEFAULTS).join(', ')}.`
      );
    }
  }
  const roles = {};
  for (const [role, defaultHarness] of Object.entries(ROLE_DEFAULTS)) {
    const entry = config[role] ?? {};
    for (const key of Object.keys(entry)) {
      if (!ROLE_KEYS.includes(key)) {
        throw new Error(
          `The role "${role}" has the key "${key}". The keys are ${ROLE_KEYS.join(', ')}.`
        );
      }
    }
    const harness = entry.harness ?? defaultHarness;
    if (!Object.hasOwn(HARNESSES, harness)) {
      throw new Error(
        `The role "${role}" names the harness "${harness}". The harnesses are ${Object.keys(HARNESSES).join(', ')}.`
      );
    }
    roles[role] = { harness, command: entry.command ?? harness, model: entry.model ?? null };
  }
  return roles;
}

/** Reads the roles of the project at `root`, using the defaults when it has no configuration. */
export function readRoles(root) {
  const file = configPath(root);
  const config = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  return resolveRoles(config);
}

/** Returns the module that runs the harness of a resolved role. */
export const harnessOf = (role) => HARNESSES[role.harness];
