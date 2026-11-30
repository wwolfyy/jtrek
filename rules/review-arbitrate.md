---
name: jtrek-review-arbitrate
description: Run the arbitration stage of the review of a finished feature or plan section, in a fresh session of its own — take the stage's task, check each cross-family finding and each objection the refactoring review recorded against the code a batch at a time and give it a verdict, confirmed, uncertain or disputed, without removing any, add each verdict to its record, and append what the stage did to the review task. Use when the owner starts this stage after the earlier stages have finished or been skipped.
argument-hint: "<feature slug> | section <plan slug>"
---
# Review stage — the arbitration of the findings

This procedure is the third of the stages of the review that [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) sets up. Terms such as **feature** and **requirement** are defined in [`{{GLOSSARY_DOC}}`]({{GLOSSARY_DOC}}). Run as the Claude Code skill, the invocation names what is reviewed: `$ARGUMENTS`.

The cross-family reviewer may run on a less capable model than the writer, because it has to come from another lab, so some of its findings may be wrong or unimportant. In this stage the session acts as the arbitrator. It checks each finding against the code and gives it one of three verdicts: confirmed, uncertain or disputed. The verdict advises the owner and settles nothing. The owner still reads every finding and decides which are fixed. The session may run on the best model available, and it may come from the writer's family.

The arbitrator also gives a verdict to each objection that the refactoring review recorded. Such an objection is one that no coding standard covers, such as a costly design, a misleading name or a risky pattern, and the refactoring review recorded it without changing the code. Everything this procedure says about a finding holds for an objection too, unless a sentence says otherwise. The arbitrator usually comes from the same family of models as the refactoring reviewer, and a model tends to agree with what a model of its own family concluded. A confirmed objection is therefore weaker evidence than a confirmed finding of the cross-family reviewer, and the owner's report says so.

---

## Before starting

- [ ] **This is a fresh session, and it did not write the code.** The owner started it for this stage, and its conversation holds nothing from before this procedure was invoked, apart from opening the session with [`{{OPENING_DOC}}`]({{OPENING_DOC}}). If it holds earlier work, stop and ask the owner to start a new session.
- [ ] **The stage's task is open, and the session takes it.** Find the arbitration task of this review with `jtrek query`, and take it with `jtrek checkout --id`, unless the opening procedure already took it. If there is none, the owner skipped the stage or the review was never set up, so stop and tell the owner. If it is `in-progress`, read its note and its prose file, which say which findings already have a verdict, and continue with the rest.
- [ ] **The stages before this one have finished.** The task the stage's task names under `depends_on` must be `done` or `abandoned`. If it is neither, stop and tell the owner which task comes first.
- [ ] **The session's model is compared with the one `jtrek.json` names.** Run `jtrek review-model --stage arbitrate --model <name>`, with the name of the model this session runs on. If the command warns that `jtrek.json` names another model for the stage, tell the owner before going on, and continue only when the owner says so. The section "The model each stage runs on" of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) explains the setting.
- [ ] **There is something to arbitrate.** The section "Refactoring review" in the review task's prose file lists the ids of the objections, and the section "Cross-family review" lists the ids of the findings. A stage that was skipped, was `abandoned` or recorded nothing contributes none. When neither stage contributes any, close the stage's task at `done` with a note saying why there was nothing to arbitrate, and end the session as Step 3 describes.

---

## The arbitrator's limits

These limits exist because an arbitrator of the writer's family is the one most likely to dismiss exactly the findings that the writer's family cannot see.

- **No finding is removed.** The arbitrator only adds a verdict, and every finding stays recorded. Do not merge findings, and leave the reviewer's wording as it is.
- **A finding is disputed only with evidence that the owner can check**, such as a test that passes and shows the behaviour, the lines of code that contradict the claim, the requirement the finding misread, or a throwaway reproduction. A finding that the arbitrator doubts only by reasoning stays uncertain, and the verdict states that reasoning as its leaning, as Step 2 says.
- **The arbitrator changes no code and no test.** Running a test is allowed. A throwaway reproduction is allowed too, as long as it changes no file of the project. It might be a short script run outside the repository, or a scratch repository made for the purpose. The verdict's evidence gives the command or the script and what it printed, so that the owner can run it again. The only things the arbitrator writes in the project are the verdicts in Step 2 and the section in Step 3.

---

## Step 1 — Read what the reviewer read

Read the section "Cross-family review" in the review task's prose file, and the reviewer's whole report in the cross-family stage task's prose file. Read the section "Refactoring review" too, and the prose file of each objection it lists. Then read the requirements, the parts of [`{{ARCHITECTURE_DOC}}`]({{ARCHITECTURE_DOC}}) that name the feature or the section, and the change, as the section "For the cross-family reviewer" of [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}) lists them.

---

## Step 2 — Give each finding its verdict, a batch at a time

Take the findings a few at a time, in the reviewer's order, and then the objections, in the order the section "Refactoring review" lists them. For each batch:

- Add the batch's finding records to the checkout with `jtrek checkout --add --id`.
- Read the code and the tests each finding names, and the whole of each file where a line cannot be judged without its surroundings. Give each finding exactly one verdict. **Confirmed** means that the code shows what the finding says. **Disputed** means that evidence shows the finding is wrong. **Uncertain** means neither. An uncertain verdict states which way the arbitrator leans and why, as in "uncertain, leans disputed, because …". The leaning lets the owner read the arbitrator's reasoning, but it advises only, and a leaning towards disputed does not count as a dispute.
- For an objection, check the factual claim it rests on, if it has one, and give the verdict that claim earns. For example, an objection that a pattern is risky claims that the pattern fails on some input, and an objection that a design is costly claims that the design repeats work. An objection that rests only on judgement, such as whether a name misleads, holds no claim that evidence could settle. It gets the verdict uncertain, with the arbitrator's leaning.
- Write the verdict into each finding's record. Its `note` states the verdict, and a dated section appended to its prose file gives the arbitrator's evidence beside the reviewer's claim. Do not change the reviewer's claim, and do not drop a finding the arbitrator disputes.
- Append to the stage task's "Where it stands" the ids that now have a verdict.

A finished batch is a point the stage can resume from, so a stop loses at most the batch in hand.

---

## Step 3 — Record what the stage did, and end the session

Append a dated section headed "Arbitration" to the review task's prose file. Name the model the arbitration ran on, and list each finding's id with its verdict, and with its leaning when the verdict is uncertain. List the disputed findings as a group of their own, each with the reviewer's claim beside the arbitrator's evidence. List the objections in the same way as a separate group, after the findings. The owner's report is written from this section. If the report has already been written, add the verdicts to it as well.

Then add a revision of the stage's task at `done`, whose `note` names the model and gives the number of findings and of objections with each verdict, and says that the section "Arbitration" was appended to the review task's prose file. Append to the task's "Where it stands" that the stage has finished. Run `jtrek checkin` and `jtrek build`, and commit on the branch. Close the session with [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}), whose "Start here" names the review task, for the owner's report.

---

## When the arbitration runs again after the fixes

Step 3 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) opens an arbitration task whose title ends "after the fixes", when the cross-family review ran again after the owner's chosen fixes or the final refactoring review recorded an objection. A fresh session follows this procedure for that task, with these differences:

- **Only what has no verdict yet is arbitrated.** These are the findings that the latest section "Cross-family review" of the review task's prose file lists, and the objections that the section "Final refactoring review" lists. A finding or an objection that an earlier arbitration gave a verdict keeps it.
- **The section is headed "Arbitration after the fixes"**, so that it can be told apart from the first run's section.
- **The fix stage comes next.** The hand-off's "Start here" names the fix task rather than the review task, and the owner starts a new session for [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}), which continues at its Step 4.
