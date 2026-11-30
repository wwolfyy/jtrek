---
name: jtrek-review-fix
description: Run the fix stage of the review of a finished feature or plan section, in a fresh session of its own, after the owner has chosen in the report which findings and other changes are fixed — take the fix task, fix each chosen record through the writing procedure with a failing test first and one commit per record, hand the fix commits to a final refactoring review, have the cross-family review and the arbitration run again when the fixes changed code or an instruction, append the list of fix commits to the review task with their merge danger first, put it to the owner, and on the go-ahead close the review task and merge without squashing. Use when the owner starts this stage after the report stage has opened a fix task, and again after each stage that reviews the fixes has finished.
argument-hint: "<feature slug> | section <plan slug>"
---
# Review stage — the fixes the owner chose

This procedure is the stage of the review that [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) sets up which runs after the owner's report, and only when the owner has chosen in that report which records are fixed before the merge. Terms such as **feature** and **requirement** are defined in [`{{GLOSSARY_DOC}}`]({{GLOSSARY_DOC}}). Run as the Claude Code skill, the invocation names what is reviewed: `$ARGUMENTS`.

The report stage, in [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}), records the owner's choice and opens a fix task. The task names each chosen record. Each of these records is a finding of the cross-family review, an objection that the refactoring review recorded, or a change the owner asked for, which the report stage recorded before it opened the task. In this stage a new session fixes each chosen record through [`{{CODING_DOC}}`]({{CODING_DOC}}), so that every fix starts from a failing test. The fixes are then reviewed before the owner reads them. A final refactoring review reads the fix commits against the coding standards, and the cross-family review and the arbitration run again when the fixes changed code or an instruction. The session then lists the fixes for the owner, and the owner's go-ahead on that list is the merge.

The fixes are made in a session of their own for two reasons. The report session's context is already filled by the report. And a fix task, like any task, can stop at the hard threshold and resume in the next session.

**The stage runs in more than one session.** The stages that review the fixes each need a fresh session, so this procedure ends its session at Step 2, and again at Step 3 when the review runs again. Step 1 also ends its session once the session has passed its soft threshold, and before a chosen record whose fix the session judges too large for what remains of it, as that step says. The owner then starts a new session for this procedure, which continues Step 1 while a chosen record is still to be fixed, and otherwise continues at the step that the fix task's "Where it stands" names. Step 2 and Step 3 append the step that comes next to "Where it stands" before they end a session.

---

## Before starting

- [ ] **This is a fresh session.** The owner started it for this stage, and its conversation holds nothing from before this procedure was invoked, apart from opening the session with [`{{OPENING_DOC}}`]({{OPENING_DOC}}). If it holds earlier work, stop and ask the owner to start a new session.
- [ ] **The fix task is open.** Find the fix task of this review with `jtrek query`. Its title begins "Fixes from the review of". If there is none, the owner chose no fixes, so stop and tell the owner. If the fix task itself is `in-progress`, an earlier session stopped in Step 4 or Step 5, and the fix task's note says where.
- [ ] **The stage's progress is read from the store.** The fix task names every chosen record under `related_to` in its `related`, and the status of each one says how far the stage got with it. A chosen record that was fixed is `done`. One that its failing test showed to be wrong is `abandoned`. One that an earlier session held when it stopped at the hard threshold is `in-progress`. That session held the record and not the fix task, so the fix task stayed `open`. List the chosen records that are neither `done` nor `abandoned` with `jtrek query --query "status NOT IN ('done', 'abandoned') AND id IN (SELECT value FROM json_each((SELECT related FROM current_records WHERE id = 'R-0142'), '$.related_to'))"`, with the fix task's id in place of `R-0142`. The list also holds the review task, which the fix task names under `related_to` beside the chosen records. If a chosen record is `in-progress`, read its note and its prose file and resume with it. Then continue Step 1 with the other listed records, in the order the fix task's prose file gives them. If the list holds no chosen record, Step 1 is finished. Steps 2 and 3 append the step that comes next to the "Where it stands" of the fix task's prose file, so continue at the step it names, or at Step 2 when it names none.
- [ ] **The review task is open.** The fix task names it under `related_to` in its `related`, beside the chosen records. If the review task is `done`, the branch has already merged, so stop and tell the owner.
- [ ] **The session's model is compared with the one `jtrek.json` names.** Run `jtrek review-model --stage fix --model <name>`, with the name of the model this session runs on. Every session of this stage runs it, because the stage runs in more than one session. If the command warns that `jtrek.json` names another model for the stage, tell the owner before going on, and continue only when the owner says so. The section "The model each stage runs on" of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) explains the setting.
- [ ] **The tests and the gates pass before any fix.** Run them once. A failure now was not caused by this stage, so stop and tell the owner rather than fixing it as part of a chosen record.

Do not check the fix task out yet. Each fix in Step 1 is a check-out and check-in of its own, and the fix task is checked out in Step 4, once every fix is committed and reviewed.

If the session was opened with [`{{OPENING_DOC}}`]({{OPENING_DOC}}), that procedure has already checked the fix task out. Run `jtrek checkin` before Step 1. Nothing in the fix task was changed, so the check-in writes no row and only closes the checkout. Without it, `jtrek checkout` refuses the first chosen record, because it refuses while another checkout is open.

---

## Step 1 — Fix each chosen record

Take the chosen records in the order the fix task's prose file lists them.

**Before taking each record, check whether this session takes it.** The session takes no further record in either of these two cases:

- **The session has passed its soft threshold.** [`{{SESSION_DOC}}`]({{SESSION_DOC}}) says what the soft threshold is. In Claude Code, the hook `jtrek threshold` tells the session when it passes that threshold. Another agent gets no such signal, so its session watches its own size.
- **The session judges that the record's fix will not fit in what remains before the hard threshold.** Read the record's row and its prose file with `jtrek query` before judging, which takes nothing. The judgement weighs two things: how large the fix is likely to be, and how much of the session is already used. A fix is likely to be large when it changes several files, needs several requirements, or changes the plan or the architecture document. A fix that needs the owner's agreement is not large for that reason alone, because one agreed requirement may need only a few lines of code. A record that is the first one a session takes is always taken, because no session has more room than a fresh one.

In either case, close the session with [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}), whose "Start here" names the fix task, and tell the owner to start a new session for this procedure. Step 1 is then not finished, and the new session continues it with the next chosen record. No command checks either case, because no jtrek command can see how full a session is or how large a fix will be. A record whose fix turns out larger than the session judged can still reach the hard threshold, and the last paragraph of this step covers that stop.

For each record this session takes:

1. **Check out the record** with `jtrek checkout --id`, and read its prose file. For a finding, the prose file holds the reviewer's claim and, if the arbitration ran, its verdict. For an objection, it holds the refactoring reviewer's objection and, if the arbitration ran, its verdict.
2. **Fix it through [`{{CODING_DOC}}`]({{CODING_DOC}})**, which in Claude Code is `/jtrek-code`. That procedure decides whether the fix needs a requirement first, and a requirement needs the owner's agreement before any code is written for it. Write a failing test first. A finding that the code breaks a requirement in force is a bug, so the failing test reproduces it. A finding about a test that cannot detect what it claims to is fixed in the test itself, and the test must be seen failing against code broken on purpose. An objection that the refactoring review recorded may be fixed by a change that alters no behaviour a user could observe. Such a fix has no failing test to start from, so the existing tests must pass before and after it, as that procedure says of such a change.
3. **Stop on the record rather than bend it.** If the failing test cannot be written because the behaviour the finding describes does not occur, the finding is wrong. Add a revision of it at `abandoned` with `outcome: rejected`, whose `note` says what the test showed and names the model this session runs on, and fix nothing. If the fix would need more than the record and its requirements state, ask the owner as Step 5 of [`{{CODING_DOC}}`]({{CODING_DOC}}) says.
4. **Close the record and commit.** Add a revision of the record at `done` whose `note` names the test that now passes and the model this session runs on. Run the whole test suite and the gates, run `jtrek checkin` and `jtrek build`, and commit on the branch with a message that begins "Review fix:" and names the record's id. Each record is a commit of its own, so the owner can read each fix apart from the others. The commit leaves the working tree clean before the next record is taken, so a stop at the hard threshold loses at most the record in hand. Write no list of the fixed records anywhere else. The record's status in the store says that it is fixed, and `git log` finds its commit by the record's id.

**A stop at the hard threshold during this step** follows [`{{SESSION_DOC}}`]({{SESSION_DOC}}) for the chosen record in hand, because that record is the one checked out. The fix task is not checked out then, so it takes no revision and stays `open`. The record's `note` names the fix task and says that the next session resumes with this procedure. The hand-off's "Start here" names both the record and the fix task.

---

## Step 2 — Hand the fixes to the final refactoring review

The fixes were written after the refactoring review ran, so no session has read them against the coding standards. The final refactoring review does that before the owner reads the fixes. It is the refactoring stage run a second time, in a fresh session, by [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}), and it reads only the commits made since the first fix commit.

The final refactoring review is skipped in two cases, and the section "Fixes" that Step 4 writes then names the skip and its reason:

- The owner skipped the refactoring review when the review was set up, which the review task's prose file says.
- No fix commit changed source code or a test. The coding standards then have nothing to judge.

When it is skipped, append to the fix task's "Where it stands" that Step 1 is finished and that the final refactoring review was skipped, and go on to Step 3 in this session. Otherwise:

1. **Open its task.** Run `jtrek checkout --new` and write a `task` titled "Final refactoring review of feature `<slug>`" or "Final refactoring review of plan section `<slug>`", at `open`, with the section's slug as its `plan`. In `related`, it names the review task and the fix task under `related_to`. Its prose file names `/jtrek-review-refactor` and [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}), says that it is the final refactoring review of this fix task's commits, names the first fix commit, and ends with a "Where it stands" section.
2. **Append to the fix task's "Where it stands"** that Step 1 is finished, that the final refactoring review comes next, and that this procedure then continues at Step 3.
3. **Check in and commit.** Run `jtrek checkin` and `jtrek build`, and commit on the branch with a message that begins "Fix task:".
4. **End the session.** Close it with [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}), whose "Start here" names the final refactoring task and then the fix task. Tell the owner to start a new session for the final refactoring review, and another new session for this procedure once it has finished.

---

## Step 3 — Decide whether the cross-family review and the arbitration run again

This step runs once the final refactoring task is `done` or `abandoned`, or straight after Step 2 when that review was skipped. If the task is still `open` or `in-progress`, stop and tell the owner that the final refactoring review comes first.

List the files changed since the first fix commit with `git diff --name-only <first fix commit>^ HEAD`. That list covers the fix commits and the final refactoring review's commits. Then apply this rule:

- **The cross-family review runs again when any of those files is source code, or a document that an agent reads as an instruction, or the source that such a document is generated from.** The first cross-family review read the change before the fixes, so nobody from another family of models has read the code or the instructions that the fixes changed.
- **It does not run again when the list holds only tests, records and other documents.** The section "Fixes" names the skip and gives the list as its reason.
- **It does not run again when the owner skipped it at the set-up**, which the review task's prose file says.
- **The arbitration runs again when the cross-family review does, or when the final refactoring review recorded an objection.** Otherwise there is nothing new to arbitrate.

When neither stage runs again, append that to the fix task's "Where it stands" with the reason, and go on to Step 4 in this session. Otherwise:

1. **Open a task for each stage that runs again.** Run `jtrek checkout --new` and write them as Step 2 of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) describes a stage's task, with "after the fixes" added to each title, as in "Cross-family review of feature `<slug>` after the fixes". Each names the review task and the fix task under `related_to`. The cross-family task names the final refactoring task under `depends_on` when there is one, and the arbitration task names the cross-family task under `depends_on` when there is one.
2. **Append to the fix task's "Where it stands"** which stages run again, and that this procedure then continues at Step 4.
3. **Check in and commit.** Run `jtrek checkin` and `jtrek build`, and commit on the branch with a message that begins "Fix task:".
4. **End the session.** Close it with [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}), whose "Start here" names the new tasks in the order they run and then the fix task. Each stage runs in a session of its own, by its own procedure, and the owner then starts a new session for this one.

The cross-family reviewer reads the whole change again and not only the fixes, because `jtrek cross-review` gives it everything the branch changed. A finding it reports that an earlier record already covers is not recorded twice, as R4 in [`{{RULES_DOC}}`]({{RULES_DOC}}) says.

---

## Step 4 — List the fixes for the owner

This step runs once every task that Step 3 opened is `done` or `abandoned`. If one is still `open` or `in-progress`, stop and tell the owner which stage comes first.

Check out the fix task and the review task together, with `jtrek checkout --id` and `jtrek checkout --add --id`. Append a dated section headed "Fixes" to the review task's prose file, in this order:

1. **The merge danger of the fixes**, as the section "The merge danger" of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) describes it, naming each one-way door the fixes contain. A fix that changed a requirement's `statement`, or an expected value in an existing test, is a one-way door.
2. **Each stage that did not run after the fixes**, with the reason: the final refactoring review, the cross-family review or the arbitration. A stage that did not run leaves the fixes less reviewed than the owner may assume, so it is named before the fixes are. Then name each stage that ran on a model other than the one `jtrek.json` names for it, with both models. Then state the model that the fix stage ran on, whether or not it differs from the one named. The stage runs in more than one session, so give the model of the session that writes this section and each model that the `note` of a chosen record names, whether the record was fixed or not.
3. **The fix commits**, one line each with the record it fixes, listed apart from every commit before them. The prefix "Review fix:" is how they are told apart. Take the list from `git log --oneline --grep="^Review fix:"` rather than from memory, and keep the commits that name a chosen record of this fix task.
4. **Each chosen record that was not fixed**, with the reason, such as a finding that the failing test showed to be wrong. These are the chosen records at `abandoned`, and the `note` of each gives the reason.
5. **What the stages after the fixes found.** List the commits of the final refactoring review, and each new objection and each new finding with its verdict, as Step 1 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) lists them in the owner's report.

Put the section in front of the owner. Read it the way the owner's report is read: a two-way door with a small blast radius may be read lightly, and a one-way door is always read closely.

---

## Step 5 — The owner decides, then the branch merges

- **On the owner's go-ahead**, add a revision of the fix task at `done` whose `note` gives the number of records fixed and not fixed and names the model this session runs on. Add a revision of the review task at `done` whose `note` records the approval. Check in, run `jtrek build`, and commit on the branch. Then merge the branch into the main branch without squashing, so that each commit survives.
- **If the owner wants more changes first**, record each change that no record covers yet as a `bug` or `change` record, as R4 in [`{{RULES_DOC}}`]({{RULES_DOC}}) requires. Add a revision of this fix task at `done`, whose `note` gives the same figures and names the model this session runs on, and write a new fix task, titled as this one, that names the newly chosen records, as Step 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) describes. The review task stays open. Check in, run `jtrek build`, and commit on the branch. The new fix task runs in a new session of its own, through this whole procedure, so its fixes are reviewed as Steps 2 and 3 say.

**The cycle of fixes and review ends in one of two ways.** It ends when a pass leaves no finding that the owner chooses to fix, which is the owner's go-ahead above. It is also limited to two passes, where a pass is one fix task. Count the fix tasks that name the review task, this one included. If this is the second or a later one, do not write another fix task when the owner asks for more changes. Tell the owner that two passes of fixes have run, and put the remaining findings to the owner with three choices: merge with them left open, leave the branch unmerged, or order one more pass. A further fix task is written only on that explicit order, and its `note` records the order. Without the limit, each pass could produce findings that start another, and nothing would stop the review.

The stages that run again after the fixes are the ones Steps 2 and 3 name. No other stage runs again unless the owner asks for it, because the owner chose the fixes and reads them in the section "Fixes".

Close the session with [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}). Its "Start here" names the new fix task if there is one, and no task of the review after the merge.
