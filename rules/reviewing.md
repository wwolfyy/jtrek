---
name: jtrek-review
description: Set up the review of a finished feature or plan section before it merges — establish what is reviewed, open a review task and a task for each stage the owner does not skip, and end the session, so that each stage then runs in a fresh session of its own. Use when the owner says a feature or a plan section is finished, or runs /jtrek-review with a feature's slug or "section" and a plan section's slug.
argument-hint: "<feature slug> | section <plan slug> [--skip refactor,cross,arbitrate]"
---
# Review — a finished feature or plan section, before it merges

This procedure sets up the review of a finished **feature**, or of a finished plan section, before it merges into the main branch. Terms such as **feature**, **feature branch** and **requirement** are defined in [`{{GLOSSARY_DOC}}`]({{GLOSSARY_DOC}}). Run as the Claude Code skill, the invocation names what is reviewed and which stages are skipped: `$ARGUMENTS`.

The agent that writes code makes it work and does not read the coding standards. It writes a failing test and then the least code that passes it, and it cleans up only the code it wrote during the task, as [`{{CODING_DOC}}`]({{CODING_DOC}}) says. Making the code meet the project's coding standards is left to this review. The review has four stages, run in this order, and a fifth that runs only when the owner chooses fixes. Each stage has a procedure of its own:

1. **The refactoring review**, in [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}). A session that has not seen the writing refactors the code to meet the coding standards and commits. It records each objection that no standard covers, and changes no code for it.
2. **The cross-family review**, in [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}). An agent from a different family of models from the writer's reviews the refactored code against the requirements and the architecture document, and the session records each finding. The section "For the cross-family reviewer" at the end of that document is that agent's procedure.
3. **The arbitration**, in [`{{REVIEW_ARBITRATE_DOC}}`]({{REVIEW_ARBITRATE_DOC}}). A session that has not seen the writing checks each finding and each objection against the code and gives it a verdict, and it removes none of them.
4. **The owner's report**, in [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}). A session writes a report that opens with the merge danger. The owner's go-ahead is the merge, or the owner chooses which findings and other changes are fixed first.
5. **The fixes**, in [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}), only when the owner chose them in the report. A session fixes each chosen record through [`{{CODING_DOC}}`]({{CODING_DOC}}), with a failing test first and one commit per record. The fixes are then reviewed in turn: the refactoring review runs a second time over the fix commits, as the final refactoring review, and the cross-family review and the arbitration run again when the fixes changed code or an instruction. The session then lists the fixes for the owner, and the owner's go-ahead on that list is the merge. If the owner chooses more fixes instead, a second fix task runs the same way, and no third one starts unless the owner orders it.

**Each stage runs in a session of its own**, which the owner starts, and each has a task record of its own. There are two reasons for this. A new session has not seen the code being written, which gives the refactoring review and the arbitration the fresh view they need. And a stage that is a record of its own can stop at the hard threshold and resume in the next session, as [`{{SESSION_DOC}}`]({{SESSION_DOC}}) describes for any record. A session that the owner opens with [`{{OPENING_DOC}}`]({{OPENING_DOC}}) to choose the stage still counts as new, because opening a session reads the store and the hand-off and sees no code being written.

This procedure does what has to happen once, before any stage runs. It runs in a new session, which the owner starts once the owner has said that the work is finished and the session that wrote the code has closed. A session's context fills as it writes code, so the set-up and the stages after it each start with a context of their own. The procedure ends the session it runs in.

[`{{MAP_REVIEW_DOC}}`]({{MAP_REVIEW_DOC}}) draws the whole review on one page, from the set-up to the owner's report. Its flowchart shows where each step sits, and its table shows which principles each step holds. The writing that comes before the review, and the owner's review of work that names no feature, are drawn in [`{{MAP_WORK_DOC}}`]({{MAP_WORK_DOC}}) instead.

---

## Which stages run

Every stage runs unless the owner skips it. The owner skips a stage by naming it after `--skip` in the invocation, as in `/jtrek-review review --skip cross`, or by saying so in another agent. The names are `refactor`, `cross` and `arbitrate`, and several are separated by commas. The arbitration checks both the refactoring review's objections and the cross-family reviewer's findings, so it runs when either of those stages runs. Skipping both of them also skips the arbitration, because there is then nothing to check. The owner's report always runs, because the owner's go-ahead is the merge. The set-up opens no task for the fix stage, so the fix stage is never named after `--skip`. The report stage opens its task only when the owner chooses fixes.

A stage that is skipped, or that fails to run, leaves the code less reviewed than the owner may assume. The owner's report therefore names it at the top.

---

## Step 1 — Establish what is reviewed

The owner decides when a feature or a plan section is finished. Then:

- **For a feature**, work on its branch, `feature/<slug>`. The change is everything the branch added since it left the main branch, which `git diff main...HEAD` shows. For a feature whose branch was opened again after an earlier merge, that diff holds only the work done since it was opened again, and the earlier work is not reviewed a second time. If the project's main branch has another name, use that name instead of `main`. The requirements are the feature's, which `jtrek query --query "type = 'requirement' AND feature = '<slug>'"` lists.
- **For a plan section**, all of its features have merged already, so there is no single branch to diff. Create a branch named `review/<slug>` from the main branch. The change is the current state of every file that the section's feature branches changed. For each of the section's features, `git log --merges --first-parent --grep "feature/<slug>" main` finds the commit that merged it, and `git diff --name-only <commit>^1 <commit>` lists the files it changed. The requirements are those whose `plan` names the section. The section's purpose and its "done when" in [`{{PLAN_DOC}}`]({{PLAN_DOC}}) are read too.

Before going on, check two things:

- [ ] **The tests and the gates pass** on the branch. A review of code that does not yet work reviews the wrong thing.
- [ ] **`{{STORE}}/coding-standards.md` exists**, unless the refactoring review is skipped. The refactoring review has nothing to refactor against without it. If it is missing, stop and tell the owner that the file has to be written first.

If the tests or the gates fail, record each failure as a `bug` record with `jtrek checkout --new`, as R4 in [`{{RULES_DOC}}`]({{RULES_DOC}}) requires, and open no review task. Do not fix the failure in this session. The fix is the feature's own work, so it is made on the branch through [`{{CODING_DOC}}`]({{CODING_DOC}}), which fixes the code rather than the test, and the set-up runs again once the fix is in. Whichever check fails, tell the owner what failed and close the session with [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}).

---

## Step 2 — Open the review task and a task for each stage

Run `jtrek checkout --new` and write these records:

- **The review task**, a `task` titled "Review of feature `<slug>`" or "Review of plan section `<slug>`", at `open`. Its prose file opens with what is reviewed, the range of commits the change covers, and the stages the owner skipped. It also names `/jtrek-review-report` and [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}), which run the report. Each stage appends a dated section of its own to this file, headed with the stage's name, and the owner's report goes there as well. The report stage closes this task when the owner gives the go-ahead, or the fix stage does when the owner chose fixes.
- **One `task` for each stage that runs**, apart from the report and the fixes, at `open`. They are titled "Refactoring review of feature `<slug>`", "Cross-family review of feature `<slug>`" and "Arbitration of the findings on feature `<slug>`", with "plan section" in place of "feature" where a section is reviewed. Each prose file names the skill and the procedure that run the stage, such as `/jtrek-review-refactor` and [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}), says what the stage is for and which review it belongs to, and ends with a "Where it stands" section that the stage's session appends to.

Every one of them takes the section's slug as its `plan`. In `related`, each stage task names the review task under `related_to`, and names the task of the stage that runs before it under `depends_on`. The review task names every stage task under `depends_on`, because the report is written from what the stages found. A stage the owner skipped gets no task, and the review task's prose file names it.

Then run `jtrek checkin` and `jtrek build`, and commit on the branch.

---

## Step 3 — End the session

Close the session with [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}). The hand-off's "Start here" names the stage tasks in the order they run, followed by the review task.

Tell the owner to start a new session for the first stage, rather than resuming this one. The owner either invokes the stage directly, or opens the session with [`{{OPENING_DOC}}`]({{OPENING_DOC}}) and chooses the stage's task, whose prose file names the procedure to follow. In Claude Code, the stages run as `/jtrek-review-refactor`, `/jtrek-review-cross`, `/jtrek-review-arbitrate` and `/jtrek-review-report`, followed by `/jtrek-review-fix` when the owner chooses fixes, each in a session of its own. A stage the owner decides to skip after this point has its task closed as `abandoned`, with a note saying that the owner skipped it. A stage the owner decides to run after it was skipped gets a task in the session that runs it.

---

## The model each stage runs on

`jtrek.json` may name the model that the session of each stage runs on, in a `review` block:

```json
"review": {
  "models": {
    "refactor": "…",
    "cross": "…",
    "arbitrate": "…",
    "report": "…",
    "fix": "…",
    "final-refactor": "…"
  }
}
```

The six keys name the refactoring review, the cross-family review, the arbitration, the owner's report, the fix stage and the final refactoring review. Each key is optional. The key `cross` names the session that runs the cross-family stage. The reviewer which that session starts is named by `model` in the `cross_review` block instead, because `jtrek cross-review` starts that reviewer itself and passes it the model.

jtrek does not start the session of a stage, so it cannot choose the model the session runs on. Each stage's procedure therefore has the session run this command under "Before starting", with the stage's key and the name of the model the session runs on:

```bash
jtrek review-model --stage arbitrate --model <name>
```

The command prints the model that the block names for the stage, and it warns on standard error when the session's model is a different one. It exits 0 either way, and it says so when the block names no model for the stage. It warns rather than refuses because the session may have had no way to run on the named model, and a refusal would then stop the review for a reason the session cannot remedy.

- **When the command warns**, the session tells the owner before it does any of the stage's work. The owner either starts the stage again on the named model or tells the session to continue.
- **Every stage records the model it ran on**, whether or not the command warned. It writes the model into the `note` of the revision that closes its task, where `jtrek query` finds it, and into the section it appends to the review task's prose file.
- **The owner's report names each stage that ran on a model other than the one named**, beside the stages that did not run.

⚠️ **The session reports its own model, and jtrek cannot verify the report.** The command catches a session that ran on another model and said so. It does not catch a session that named its model wrongly.

---

## The merge danger

The owner's report opens with the merge danger, and so does the owner's review of work that names no feature, in Step 6 of [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}). Both use this section.

Say whether the change is a one-way door, meaning a change that is hard to reverse, or a two-way door, meaning one that can simply be reverted. Then say how large its blast radius is, meaning how much it can affect if it is wrong. Name each one-way door the change contains. These are one-way doors in every project:

- a change to anything an agent reads as an instruction, such as the documents under `{{STORE}}/docs/`, `AGENTS.md` or `CLAUDE.md`;
- a change to the plan, to a feature heading of the spec or to a requirement's `statement`;
- a test that verifies a requirement in force being deleted, skipped or weakened, including an assertion removed or a real dependency replaced by a mock;
- an expected value in an existing test changing;
- a change to shared test infrastructure, such as the test runner, shared helpers or fixtures.

A test change is a one-way door even though git can revert it, because the danger is that nobody notices it, so it is never reverted. The architecture document names a project's own one-way doors, such as a change to a file format the product stores.
