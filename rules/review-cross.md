---
name: jtrek-review-cross
description: Run the cross-family stage of the review of a finished feature or plan section, in a fresh session of its own — take the stage's task, start an agent from another family of models with jtrek cross-review, record every finding it reports as a record of its own, and append what the stage did to the review task. Use when the owner starts this stage after the refactoring stage has finished or been skipped.
argument-hint: "<feature slug> | section <plan slug>"
---
# Review stage — the cross-family review

This procedure is the second of the stages of the review that [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) sets up. Terms such as **feature** and **requirement** are defined in [`{{GLOSSARY_DOC}}`]({{GLOSSARY_DOC}}). Run as the Claude Code skill, the invocation names what is reviewed: `$ARGUMENTS`. The command this stage runs is `jtrek cross-review`.

An agent from a different family of models from the writer's reads the refactored code against the requirements and the architecture document, and reports findings without changing anything. Models of one family tend to share blind spots, so a reviewer from the writer's own family is likely to miss what the writer missed. The session starts that agent and records what it reports.

---

## Before starting

- [ ] **This is a fresh session.** The owner started it for this stage, and its conversation holds nothing from before this procedure was invoked, apart from opening the session with [`{{OPENING_DOC}}`]({{OPENING_DOC}}). If it holds earlier work, stop and ask the owner to start a new session.
- [ ] **The stage's task is open, and the session takes it.** Find the cross-family task of this review with `jtrek query`, and take it with `jtrek checkout --id`, unless the opening procedure already took it. If there is none, the owner skipped the stage or the review was never set up, so stop and tell the owner. If it is `in-progress`, read its note and its prose file and continue from where it stopped.
- [ ] **The stage before this one has finished.** The task the stage's task names under `depends_on` must be `done` or `abandoned`. If it is not, stop and tell the owner which task comes first. When there is no such task, the owner skipped the refactoring review, so the reviewer reads code that was never refactored, and the section that Step 3 writes says so.
- [ ] **The session's model is compared with the one `jtrek.json` names.** Run `jtrek review-model --stage cross --model <name>`, with the name of the model this session runs on. This is the model of the session, and not the model of the reviewer that Step 1 starts. If the command warns that `jtrek.json` names another model for the stage, tell the owner before going on, and continue only when the owner says so. The section "The model each stage runs on" of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) explains the setting.

---

## Step 1 — Start the cross-family reviewer

Start a reviewer from a family of models other than the writer's, with the instruction to follow the section "For the cross-family reviewer" at the end of this document for the feature or section named. Another lab's command-line coding agent, run without interaction and with read-only access, is such a reviewer. A reviewer from the writer's family does not count, whatever model it runs on.

Start it with `jtrek cross-review --feature <slug>`, or with `jtrek cross-review --section <slug>` for a plan section, and add `--base <branch>` when the work merges into a branch other than `main`. The command reads the `cross_review` block of `jtrek.json`, which names the agent to start (`claude`, `codex`, `gemini` or `agy`, the Antigravity CLI), the family of the models that write the project's code, the reviewer's family and, optionally, the model the reviewer runs on. It refuses a reviewer whose family is the writer's. It gives the agent that section together with the requirements and the change, runs it read-only and without interaction, and prints the report the agent returns. The change it gives leaves out the store's `registry.ndjson`, `registry.md`, `records` directory, hand-off and `docs` directory, because they record the work or are generated, and the instruction tells the reviewer so. For a feature, the change is not part of the instruction, because an agent can cut a long message short before the reviewer reads it. The command writes the change into a directory in the system's temporary directory, as one file for each changed file, names those files in the instruction, and removes the directory when the reviewer ends. A command that is stopped by the signal SIGINT, SIGTERM or SIGHUP while the reviewer runs, as Ctrl-C or a time limit of the session's tooling stops it, first stops the reviewer and removes the directory. It passes the first such signal on to the reviewer and waits for the reviewer to end. A reviewer may ignore that signal, so the command ends the reviewer with SIGKILL when it receives a second one. Only the reviewer itself is ended, and a process that the reviewer started is not. A command that receives such a signal after it has written the directory and before it has started the reviewer starts no reviewer, removes the directory and says that it was stopped before the reviewer was started. A command stopped by SIGKILL can do neither, so the reviewer keeps running and the directory stays. Each file ends with a token, and the instruction asks the reviewer to list in its report the token of every file it read to the end. The instruction also explains how to read the store with `jtrek query` and `jtrek history`, lists the columns a query can name with their meanings from [`{{SCHEMA_DOC}}`]({{SCHEMA_DOC}}), and names the only commands the reviewer may run: `jtrek query`, `jtrek history`, `ls`, `cat` and `grep`. When that section is run by hand, leave the same files out of the diff handed over, with `:(exclude)` pathspecs.

⚠️ **When the command refuses or fails, the cross-family review has not run.** That happens when `jtrek.json` has no `cross_review` block, or when the agent is not installed or exits with an error. Do not start a reviewer of the writer's family in its place. Write in the section of Step 3 that the cross-family review did not run and why, so that the owner's report says so at the top and the owner reads more closely. The owner may run the section "For the cross-family reviewer" by hand in another lab's agent and hand back what it reports.

⚠️ **When the command prints a report and exits 1, the reviewer did not complete the review.** The section "For the cross-family reviewer" asks the reviewer to end its report with a closing line, and the command exits 1 when the report ends with the line of a review that did not complete, or with neither line. For a feature, it also exits 1 when the report ends with the line of a complete review but lacks the token of a file that holds the change. The reviewer then did not read that file to its end, and the error names each changed file concerned. It still prints the report, and its error names the reason. Record the findings in that report as Step 2 says, and write in the section of Step 3 that the review did not complete and why.

⚠️ **With the agent `agy`, the review produces a report only if `agy`'s settings allow the five commands the reviewer may run.** `jtrek cross-review` starts `agy` without a terminal, so `agy` cannot ask for permission, and it refuses every command its settings do not allow. A refused command ends the whole review with an empty response, and the command then fails with "The reviewer 'agy' returned an empty response". The rules are read from `permissions.allow` in `~/.gemini/antigravity-cli/settings.json`, which is not the settings file of Gemini CLI, and they must hold these five entries:

```json
{ "permissions": { "allow": ["command(ls)", "command(cat)", "command(grep)", "command(jtrek query)", "command(jtrek history)"] } }
```

`agy` has no option that passes settings for one run, so these rules apply to every use of `agy` on the machine. Do not add a rule for `git`. The commands `git diff`, `git log` and `git show` accept `--output=<file>` and write that file, so allowing `git` would let the reviewer write. Ask the owner before changing that file, because it belongs to the owner's machine rather than to the project.

⚠️ **When `jtrek cross-review --section` warns that the merge of a feature was not found, the review covered only part of the section.** The command finds a feature's merge only by the subject git writes for it by default, so it misses a merge made through a GitHub pull request, a merge whose subject was edited, and a feature that has not merged. It still starts the reviewer, and it names each such feature in the instruction. Write in the section of Step 3 which features the reviewer was not shown, so that the owner can review their files another way.

---

## Step 2 — Record every finding

First append the reviewer's whole report to the stage task's prose file, in a dated section. The report then survives a stop before every finding is recorded.

Then write each finding into the checkout as a `bug` or `change` record, as R4 in [`{{RULES_DOC}}`]({{RULES_DOC}}) requires, with the review task under `related_to` in its `related`. Every finding is recorded, including one the session believes is wrong. The record's prose file holds the reviewer's claim in the reviewer's own words, and the place in the code it names. The arbitration stage, in [`{{REVIEW_ARBITRATE_DOC}}`]({{REVIEW_ARBITRATE_DOC}}), adds a verdict to each of these records. The owner decides in [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) which findings must be fixed before the merge.

---

## Step 3 — Record what the stage did, and end the session

Append a dated section headed "Cross-family review" to the review task's prose file. Say whether the review ran, and if it did not, why. Name the agent and the model that reviewed, and the model this session ran on, and list the id of each finding record. Name any feature the reviewer was not shown. The owner's report is written from this section. If the report has already been written, add what this stage found to it as well.

Then add a revision of the stage's task at `done`, whose `note` names the agent and the model that reviewed and the model this session ran on, gives the number of findings, and says that the section "Cross-family review" was appended to the review task's prose file. Append to the task's "Where it stands". Run `jtrek checkin` and `jtrek build`, and commit on the branch. Close the session with [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}), whose "Start here" names the next stage's task. When this stage ran again after the owner's chosen fixes, as Step 3 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) arranges, the next task is the arbitration task whose title ends "after the fixes", or the fix task when there is none.

---

## For the cross-family reviewer — sent by jtrek cross-review, not followed by this session

The session that runs this stage does not follow this section. `jtrek cross-review` sends it, and only it, to the cross-family reviewer as that reviewer's whole procedure.

To the reviewer: write nothing, meaning no edit, no commit and no record.

**Read:**

- [ ] **The requirements.** For a feature, read every requirement whose `feature` is the feature's slug, with `jtrek query --query "type = 'requirement' AND feature = '<slug>'"`. For a plan section, read every requirement whose `plan` is the section's slug, and the section's purpose and "done when" in [`{{PLAN_DOC}}`]({{PLAN_DOC}}).
- [ ] **The architecture document.** Read the parts of [`{{ARCHITECTURE_DOC}}`]({{ARCHITECTURE_DOC}}) that name the feature or the section. A part that says it is only designed describes no code yet, so code missing from it is not a defect.
- [ ] **The change**, as the instruction states it, after the refactoring review.

**Look for each of these.** A finding is a statement that something is wrong, rather than a preference.

- [ ] **The code does not do what a requirement states**, or does more than any requirement states. Behaviour that no requirement states was never agreed to.
- [ ] **A test cannot detect what it claims to.** Find the test cases that name each requirement. Three kinds of test pass while checking nothing: a test that only restates the implementation, a test that reads a source file as text instead of running the code, and a test that asserts on a mock instead of on what the product does.
- [ ] **The code departs from the architecture document**, or the document no longer describes the code.
- [ ] **The code has a defect**, such as a wrong branch, a missing case, an error swallowed, or a value that cannot be what the code assumes.
- [ ] **The change opens a security weakness.** Examples are a command or its arguments built from text the change does not control, such as a model name, a file name or a record's contents; a path that can lead outside the project; a file written with wider permissions than it needs; a secret, token or credential that is printed, logged or committed; and text from a reviewer, a record or a file that is acted on as an instruction. Say how the weakness could be used, and by whom.
- [ ] **For a plan section**: the features do not fit together, or the section does not meet its purpose and its "done when".
- [ ] **Anything else an experienced engineer would object to in the change**, such as an operation that leaves files or records inconsistent when it fails partway through, or a design that will be costly to change. Say what the objection would cost if it were left as it is, because an objection that names no cost is a preference.

**Report** each finding, most serious first. Say what is wrong and where, as a file and line, and name what it breaks: a requirement's id, a part of the architecture document, or the section's purpose. Say how sure the finding is when it rests on something the review could not check. If there is no finding, say so and list what was read. Do not invent a finding to show that the review was thorough.

**End the report with exactly one of these two lines**, as its last line:

- `END OF REVIEW: complete`, when every step above was carried out, whether or not there is a finding.
- `END OF REVIEW: not completed, because <reason>`, when any part of the review could not be carried out, such as a command that was refused or a file that could not be read. Give the reason in place of `<reason>`, and report any findings above it as usual.

`jtrek cross-review` reads this line to tell a review that found nothing from a review that did not run, so a report without it counts as a review that did not complete.
