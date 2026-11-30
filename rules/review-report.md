---
name: jtrek-review-report
description: Run the report stage of the review of a finished feature or plan section, which is the last stage unless the owner chooses fixes, in a fresh session of its own — take the review task, write the owner's report from the sections the earlier stages appended, opening with the merge danger and naming every stage that did not run, put it to the owner, and on the go-ahead close the review task and merge without squashing, or, when the owner chooses fixes, open a fix task for the fix stage. Use when the owner starts this stage after the other stages of the review have finished or been skipped.
argument-hint: "<feature slug> | section <plan slug>"
---
# Review stage — the owner's report and the merge

This procedure is the fourth of the stages of the review that [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) sets up, and the last unless the owner chooses fixes. Terms such as **feature** and **requirement** are defined in [`{{GLOSSARY_DOC}}`]({{GLOSSARY_DOC}}). Run as the Claude Code skill, the invocation names what is reviewed: `$ARGUMENTS`.

The session writes a report for the owner from what the earlier stages recorded, and the owner either gives the go-ahead, which is the merge, or chooses what is fixed first. The fixes are made by the fix stage, in [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}), rather than in this session. This stage always runs, whichever other stages the owner skipped. Its record is the review task itself, which the set-up opened. This stage closes it on the go-ahead, and the fix stage closes it when the owner chose fixes.

---

## Before starting

- [ ] **This is a fresh session.** The owner started it for this stage, and its conversation holds nothing from before this procedure was invoked, apart from opening the session with [`{{OPENING_DOC}}`]({{OPENING_DOC}}). If it holds earlier work, stop and ask the owner to start a new session.
- [ ] **The review task is open, and the session takes it.** Find it with `jtrek query`, and take it with `jtrek checkout --id`, unless the opening procedure already took it. If it is `in-progress`, an earlier session stopped while writing the report, so read its note and its prose file and continue from where it stopped.
- [ ] **Every other stage has finished.** Each task the review task names under `depends_on` must be `done` or `abandoned`. If one is not, stop and tell the owner which stage comes first.
- [ ] **The session's model is compared with the one `jtrek.json` names.** Run `jtrek review-model --stage report --model <name>`, with the name of the model this session runs on. If the command warns that `jtrek.json` names another model for the stage, tell the owner before going on, and continue only when the owner says so. The section "The model each stage runs on" of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) explains the setting.

---

## Step 1 — Write the owner's report

Append the report to the review task's prose file, in this order. Write it from the sections the stages appended, rather than from memory.

**1. The merge danger**, as the section "The merge danger" of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) describes it, naming each one-way door the change contains. Then name each stage that did not run, and say whether the owner skipped it or it failed to run, and why. The review task's prose file names the stages skipped at the set-up, and a stage task closed as `abandoned` names a stage skipped later. Name any feature that the cross-family reviewer was not shown. Then name each stage that ran on a model other than the one `jtrek.json` names for it, with both models, this stage included. Then state the model this report is written on, whether or not it differs from the one named, because the report is the section that this stage appends. The section each stage appended names the model it ran on, and the `review` block of `jtrek.json` names the model set for each stage, as the section "The model each stage runs on" of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) explains.

**2. A short summary** of what the change does, written for a reader who has not seen the code.

**3. Pseudo code and diagrams** of the parts that changed. Diagrams are written in Mermaid, so that a reader can see them as text and a later diff shows how they changed.

**4. The commits**, with the writer's listed apart from the refactoring review's. The refactoring review's commit messages begin with "Refactoring review:", which is how the two are told apart. Name any refactoring commit that was reverted, and the failure it caused.

**5. The findings**, one line each with its record id and its verdict, and the questions the refactoring review raised. List the objections that the refactoring review recorded as a group of their own, one line each with its record id and its verdict. Say that a confirmed objection is weaker evidence than a confirmed finding, because the arbitrator usually comes from the same family of models as the refactoring reviewer and tends to agree with it. A finding or an objection has no verdict when the arbitration did not run. List the disputed findings as a group of their own, with the reviewer's claim beside the arbitrator's evidence for each. A disputed finding that touches a one-way door is always read closely, because a wrong dispute there would let a hard-to-reverse defect merge.

---

## Step 2 — The owner decides, then the branch merges

Put the report in front of the owner. A two-way door with a small blast radius may be read lightly, and a one-way door is always read closely.

- **On the owner's go-ahead**, add a revision of the review task at `done` whose `note` records the approval and names the model the report was written on. Check in, run `jtrek build`, and commit on the branch. Then merge the branch into the main branch without squashing, so that each commit survives.
- **If the owner wants changes first**, this session makes none of them. The owner names the findings to fix by their ids, and may ask for other changes too. Record each other change that no record covers yet as a `bug` or `change` record, as R4 in [`{{RULES_DOC}}`]({{RULES_DOC}}) requires. Then write a fix task, a `task` titled "Fixes from the review of feature `<slug>`" or "Fixes from the review of plan section `<slug>`", at `open`, with the section's slug as its `plan`. In `related`, it names the review task and every chosen record under `related_to`. Its prose file names `/jtrek-review-fix` and [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}), lists the chosen records in the order they are to be fixed, and ends with a "Where it stands" section. Append to the report which records the owner chose. Add a revision of the review task that keeps it `open`, whose `note` names the fix task and the chosen records and names the model the report was written on. The task is not closed, because the fix stage closes it on the owner's go-ahead, and that later session cannot know which model wrote the report. Check in, run `jtrek build`, and commit on the branch.

**Mark no chosen record for a session of its own.** The list in the fix task's prose file gives only the order of the records. How large a fix will be cannot be known before the work starts, so make no estimate of it. The fix stage judges before it takes each record whether the fix fits in what remains of its session, because only that session knows how full it is.

Close the session with [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}). After the merge, its "Start here" names no task of the review. When the owner chose fixes, it names the fix task, and the owner starts a new session for it.
