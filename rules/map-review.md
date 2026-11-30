# Review map — the review of a finished feature or plan section

> {{SHARED:generated-banner}}

This document draws the review of a finished feature or plan section, which is red in [`{{MAP_OVERALL_DOC}}`]({{MAP_OVERALL_DOC}}). The review has a set-up, four stages, and a fifth stage that runs only when the owner chooses fixes in the report. Each of them runs in a session of its own. The set-up starts in a new session once the session that wrote the code has closed. The map begins once the owner has chosen the set-up or a stage, and it ends when that session ends. It is written for people. An agent follows the procedure that each card names, and does not act on the map's summary of it. Terms such as **feature**, **feature branch** and **requirement** are defined in [`{{GLOSSARY_DOC}}`]({{GLOSSARY_DOC}}).

The map has three parts. The flowchart shows the nodes and what passes between them. Below it, a card for each node says what starts the node, what it may change, what it does, what it reads and what it produces. The table at the end says which principles each node applies or checks.

**Keep the three parts in step.** No command compares them. When a node is added, removed or renamed, change the flowchart, its card and its column of the table in the same commit, and change the procedure the card names. When the overall map changes a node that this map draws, change this map too. When a document a node reads is renamed or replaced, search this file for its path.

---

## The flowchart

Every node named with a letter has a card below. A rectangle with double sides is a run of the tests and the gates, and a plain rectangle is any other node. A diamond is a question, and a rounded box is where the map begins or ends. The label on an arrow is what passes along it. A red node does the review's own work, and a white node is a step that sessions of every kind take, such as taking a task or checking it in.

The second line of a node, where there is one, says how the node is started. `[[ /name ]]` names the skill whose procedure the node follows, and `( CLI: command )` names the jtrek command that the node runs. A command marked as a hook is run by the agent's harness rather than by the session. Skills and hooks exist only in Claude Code, so in another agent a skill's name stands for the procedure document that the node's card names, and the node a hook starts is started by the session watching its own size.

Each box with a title is one session, which follows the procedure its title names. No arrow leads from one box to another, because each stage starts in a new session. Two things carry the order instead. Each stage's task names the task of the stage before it under `depends_on`, and the hand-off's "Start here" names the next stage when a session closes. The dashed box holds the stages, and the hard threshold can fire in any of them.

```mermaid
flowchart TD
  %%{init: {"flowchart": {"wrappingWidth": 260, "subGraphTitleMargin": {"top": 6, "bottom": 18}}}}%%
  IN(["The owner chose the review's set-up, or one of its stages"]) --> QS{"Which one?"}
  QS -->|"the set-up"| S1
  QS -->|"the refactoring review"| A1
  QS -->|"the cross-family review"| B1
  QS -->|"the arbitration"| J1
  QS -->|"the report"| P1
  QS -->|"the fixes"| F1
  subgraph SETUP ["S — Set up the review [[ /jtrek-review ]]"]
    S1["S1 — Establish what is reviewed"] --> S2[["S2 — Tests and gates"]]
    S2 -->|"a pass"| S3["S3 — Write the review task, and a task for each stage<br/>( CLI: jtrek checkout --new )"]
  end
  subgraph STAGES [" "]
    subgraph REF ["A — Refactoring review [[ /jtrek-review-refactor ]]"]
      A1["A1 — Take the stage's task<br/>( CLI: jtrek checkout )"] --> A2["A2 — Refactor the whole change, one commit per refactoring"]
      A2 --> A3[["A3 — Tests and gates"]]
      A3 -->|"a failure"| QA{"Second attempt made?"}
      QA -->|"no"| A2
      QA -->|"yes"| A4["A4 — Revert the commits that fail"]
    end
    subgraph CROSS ["B — Cross-family review [[ /jtrek-review-cross ]]"]
      B1["B1 — Take the stage's task<br/>( CLI: jtrek checkout )"] --> B2["B2 — Start the reviewer<br/>( CLI: jtrek cross-review )"]
      B2 -->|"its report"| B3["B3 — Record the report, and each finding as a record"]
    end
    subgraph ARB ["J — Arbitration [[ /jtrek-review-arbitrate ]]"]
      J1["J1 — Take the stage's task<br/>( CLI: jtrek checkout )"] --> QJ{"Findings or objections to arbitrate?"}
      QJ -->|"yes"| J2["J2 — Give a batch of findings or objections their verdicts"]
      J2 -->|"another batch"| J2
    end
    subgraph REP ["P — Owner's report [[ /jtrek-review-report ]]"]
      P1["P1 — Take the review task<br/>( CLI: jtrek checkout )"] --> P2["P2 — Write the report, merge danger first"]
      P2 --> O["O — Owner's decision"]
      O -->|"fixes chosen"| X["X — Record the other changes, and write the fix task"]
      O -->|"go-ahead"| M["M — Write the review task at done"]
    end
    subgraph FIX ["F — Fixes [[ /jtrek-review-fix ]]"]
      F1["F1 — Check the fix task, then take the next chosen record<br/>( CLI: jtrek checkout )"] --> F2["F2 — Fix the record, failing test first, and commit it"]
      F2 -->|"another record, which this session may take"| F1
      F1 -->|"no chosen record is left, and a stage has still to review the fixes"| FR
      F1 -->|"no chosen record is left, and every stage that reviews the fixes has finished"| F3
      F2 -->|"the last record"| FR["FR — Open the tasks of the stages that review the fixes"]
      FR -->|"no stage is left to run"| F3["F3 — List the fixes, merge danger first"]
      F3 --> FO["FO — Owner's decision on the fixes"]
      FO -->|"more changes wanted"| FX["FX — Close the fix task, and write the next one"]
      FO -->|"go-ahead"| FM["FM — Write the fix task and the review task at done"]
    end
  end
  A3 -->|"a pass"| R
  A4 --> R
  B2 -->|"it refuses or fails"| R
  B3 --> R
  QJ -->|"no"| R
  J2 -->|"the last batch"| R
  S3 -->|"the new tasks, in work.json"| R
  R["R — Check in, build and commit<br/>( CLI: jtrek checkin, then jtrek build )"] -->|"after the owner's go-ahead"| MG["MG — Merge without squashing"]
  R -->|"otherwise"| E
  MG --> E
  S2 -->|"a failure, so the owner is told"| E
  M --> R
  X --> R
  FX --> R
  FM --> R
  FR -->|"a stage reviews the fixes next, in a session of its own"| R
  F2 -->|"the soft threshold is passed, or the next fix will not fit in the session"| E
  E["E — Close the session<br/>[[ /jtrek-handoff ]]"] -->|"'Start here' names what comes next"| END(["The session ends"])
  STAGES -->|"the hard threshold fires"| H["H — Stop at the hard threshold<br/>( CLI: jtrek threshold, as a hook )"]
  H -->|"an in-progress task"| END

  classDef review fill:#ffc9c9,stroke:#1e1e1e,color:#1e1e1e
  class S1,S3,A2,A4,B2,B3,J2,P2,X,M,F2,FR,F3,FX,FM,MG review
  style STAGES fill:none,stroke:#888,stroke-dasharray:4 4
  style SETUP fill:none,stroke:#1e1e1e
  style REF fill:none,stroke:#1e1e1e
  style CROSS fill:none,stroke:#1e1e1e
  style ARB fill:none,stroke:#1e1e1e
  style REP fill:none,stroke:#1e1e1e
  style FIX fill:none,stroke:#1e1e1e
```

---

## The questions

- **Which one?** The owner answers it, either by invoking the skill of the set-up or of a stage, or by choosing a task in [`{{OPENING_DOC}}`]({{OPENING_DOC}}) whose prose file names the procedure to follow. Every stage runs unless the owner skips it, as the section "Which stages run" of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) says. The arbitration runs when the refactoring review or the cross-family review runs, and is skipped with both of them. The owner's report always runs. A stage the owner skipped has no task, so it is never offered. The fixes have a task only when the owner chose fixes in the report, which opened it in node X.
- **Second attempt made?** The refactoring review's session answers it, as Step 3 of [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}) says. The writer's code passed before the refactoring began, so a failure now was caused by a refactoring commit. The session gets one attempt to fix or revert the commits that caused it, and no more.
- **Findings or objections to arbitrate?** The arbitration's session answers it from the sections "Refactoring review" and "Cross-family review" in the review task's prose file, which list the objection records and the finding records. A stage that was abandoned, did not run, or recorded nothing contributes none.

---

## The nodes

### S1 — Establish what is reviewed

- **Started by:** The owner starts this node by starting a new session for the set-up, once the owner has said that a feature or a plan section is finished and the session that wrote the code has closed. In Claude Code the session runs `/jtrek-review`, whose argument names what is reviewed and the stages to skip. [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) is its procedure.
- **May change:** It creates a branch named `review/<slug>` from the main branch when a plan section is reviewed.
- **Does:** For a feature, it works on the branch `feature/<slug>`. The change is everything the branch added since it left the main branch, which `git diff main...HEAD` shows, and the requirements are those whose `feature` is the feature's slug. For a plan section, all of its features have merged already, so there is no single branch to diff. The change is then the current state of every file that the section's feature branches changed, which the session finds from the commits that merged them. The requirements are those whose `plan` names the section. Step 1 of the procedure gives the commands.
- **Reads:** It reads [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) and the requirements. For a plan section, it also reads the section's purpose and its "done when" in [`{{PLAN_DOC}}`]({{PLAN_DOC}}).
- **Produces:** It produces the change and the requirements that the stages will review.

### S2 — Tests and gates

- **Started by:** The set-up's session starts this node once it knows what is reviewed, as the checklist at the end of Step 1 of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) says.
- **May change:** It changes nothing.
- **Does:** It runs the whole test suite and the three gates that [`{{RULES_DOC}}`]({{RULES_DOC}}) lists, because a review of code that does not yet work reviews the wrong thing. It also checks that `{{STORE}}/coding-standards.md` exists, unless the refactoring review is skipped, because that stage has nothing to refactor against without it. When a test or a gate fails, the session records each failure as a `bug` record, because rule R4 in [`{{RULES_DOC}}`]({{RULES_DOC}}) gives every finding a row, and it does not fix the failure. The fix is the feature's own work, made on the branch through [`{{MAP_WORK_DOC}}`]({{MAP_WORK_DOC}}), whose writer fixes the code rather than the test, and the set-up runs again once the fix is in. When either check fails, the session opens no review task, tells the owner what failed, and closes.
- **Reads:** It reads the code, the tests and the store.
- **Produces:** It produces a pass, or a `bug` record for each failure and a list of the failures for the owner.

### S3 — Write the review task, and a task for each stage

- **Started by:** The set-up's session starts this node when the tests and the gates pass, in Step 2 of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}).
- **May change:** It writes `{{STORE}}/work.json` and the new tasks' prose files.
- **Does:** It runs `jtrek checkout --new` and writes the review task, titled "Review of feature `<slug>`" or "Review of plan section `<slug>`". The review task's prose file states what is reviewed, the range of commits, the stages the owner skipped, and the skill and procedure that run the report. It then writes one task for each stage that runs, apart from the report. Each stage task's prose file names the skill and the procedure that run the stage. Each stage task names the review task under `related_to`, and the stage task before it under `depends_on`. The review task names every stage task under `depends_on`, because the report is written from what the stages found.
- **Reads:** It reads [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) and [`{{SCHEMA_DOC}}`]({{SCHEMA_DOC}}).
- **Produces:** It produces the open review task and an open task for each stage that runs, in `work.json`.

### A1, B1, J1 and P1 — Take the task

- **Started by:** The owner starts each of these nodes by starting a new session for the stage. The session either runs the stage's skill directly or opens with [`{{OPENING_DOC}}`]({{OPENING_DOC}}) and chooses the stage's task. "Before starting" in each stage's procedure is the procedure for this node.
- **May change:** It writes `{{STORE}}/work.json`.
- **Does:** It checks that the session is fresh, which means that its conversation holds nothing from before the stage's procedure was invoked apart from opening the session. The refactoring review and the arbitration need a session that has not seen the code being written. It checks that the stage before has finished, which means that the task named under `depends_on` is `done` or `abandoned`. The report checks every stage task the review task names. It then finds the task with `jtrek query` and takes it with `jtrek checkout --id`, unless the opening procedure already took it. If there is no task, the owner skipped the stage or the review was never set up. If the task is `in-progress`, an earlier session stopped at the hard threshold, and this one continues from the task's note and prose file. The refactoring review also checks that `{{STORE}}/coding-standards.md` exists. It also runs `jtrek review-model` with the stage's key and the model the session runs on. When the command warns that `jtrek.json` names another model for the stage, the session tells the owner and continues only when the owner says so. When any check fails, the session stops before changing anything and tells the owner why.
- **Reads:** It reads its own conversation, the store, and the review task's prose file, which states the change.
- **Produces:** It produces an open checkout of the stage's task, or of the review task for the report.

### A2 — Refactor the whole change, one commit per refactoring

- **Started by:** The refactoring review's session starts this node once it holds the task, in Step 1 of [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}). It starts it again for the second attempt, when node A3 finds a failure.
- **May change:** It changes the code and commits. In the store, it may write a record for a defect it finds, and a record for each objection that no coding standard covers.
- **Does:** It refactors the whole change until the code meets the coding standards, and it runs the whole test suite before starting and after each refactoring. It adds no behaviour and weakens no test, though it may make a test that checks nothing check something. It commits each refactoring separately, with a message that begins "Refactoring review:" and names the standard it meets, so that a stop loses at most the refactoring in hand. A defect that cannot be fixed without changing behaviour gets a record of its own and is left unfixed. An objection that no coding standard covers is recorded as an open `change` record, and no code is changed for it. On the second attempt, it fixes or reverts the commits that caused the failure.
- **Reads:** It reads `{{STORE}}/coding-standards.md`, the change, and the whole of each changed file where a line cannot be judged without its surroundings.
- **Produces:** It produces one commit per refactoring, a record for each objection that no standard covers, and any genuine questions for the owner.

### A3 — Tests and gates

- **Started by:** The refactoring review's session starts this node when the refactoring is finished, in Step 2 of [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}), and again after the second attempt.
- **May change:** It changes nothing.
- **Does:** It runs the whole test suite and the three gates over the refactored code, because the refactored code is what the later stages and the owner read.
- **Reads:** It reads the code, the tests and the store.
- **Produces:** It produces a pass, or a list of the failures and the commits that caused them.

### A4 — Revert the commits that fail

- **Started by:** The refactoring review's session starts this node when the tests or the gates still fail after the second attempt, in Step 3 of [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}).
- **May change:** It commits reverts.
- **Does:** It reverts only the commits that fail, and keeps the ones that pass. The reverted commits stay in the branch's history. The owner decides in node O whether the revert stands, or whether the refactoring is redone. A refactoring that is redone is a change the owner asks for, so node X records it and names it in the fix task, and node F2 makes it.
- **Reads:** It reads the failures and the commits that caused them.
- **Produces:** It produces revert commits, and the names of the reverted commits and their failures for node R to record.

### B2 — Start the reviewer

- **Started by:** The cross-family review's session starts this node once it holds the task, in Step 1 of [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}).
- **May change:** It changes nothing. The reviewer makes no edit, no commit and no record.
- **Does:** It runs `jtrek cross-review --feature <slug>`, or `--section <slug>` for a plan section. The command reads the `cross_review` block of `jtrek.json`, refuses a reviewer from the writer's family of models, and starts the named agent read-only and without interaction. It gives the agent the section "For the cross-family reviewer" of [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}), the requirements and the change, leaving out the store's own files. The agent reads the change against the requirements and the architecture document and reports what is wrong. When the command refuses or fails, the cross-family review has not run, and no reviewer from the writer's family takes its place. The owner may then run that section by hand in another lab's agent.
- **Reads:** The reviewer reads that section, the requirements, the parts of [`{{ARCHITECTURE_DOC}}`]({{ARCHITECTURE_DOC}}) that name the feature or section, and the change. For a plan section, it also reads the section's purpose and its "done when" in [`{{PLAN_DOC}}`]({{PLAN_DOC}}).
- **Produces:** It produces the reviewer's findings, most serious first, or a statement that it found none together with a list of what it read. When the command refuses or fails, it produces the reason instead.

### B3 — Record the report, and each finding as a record

- **Started by:** The cross-family review's session starts this node when the reviewer reports, in Step 2 of [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}).
- **May change:** It writes records into the stage's checkout, and the stage task's prose file.
- **Does:** It first appends the reviewer's whole report to the stage task's prose file, so that the report survives a stop before every finding is recorded. It then writes each finding as a `bug` or `change` record, with the review task under `related_to`. It records every finding, including one the session believes is wrong, and each record's prose file holds the reviewer's claim in the reviewer's own words.
- **Reads:** It reads the reviewer's report and rule R4 in [`{{RULES_DOC}}`]({{RULES_DOC}}).
- **Produces:** It produces one record per finding.

### J2 — Give a batch of findings or objections their verdicts

- **Started by:** The arbitration's session starts this node when there are findings or objections to arbitrate, in Step 2 of [`{{REVIEW_ARBITRATE_DOC}}`]({{REVIEW_ARBITRATE_DOC}}), and again for each batch.
- **May change:** It adds a revision to each finding's or objection's record and writes the stage task's prose file. It changes no code and no test, though it may run the tests and make a throwaway reproduction that changes no file of the project.
- **Does:** It adds a few findings at a time to the checkout with `jtrek checkout --add --id`, in the reviewer's order. It checks each finding against the code and gives it one verdict. Confirmed means that the code shows what the finding says, disputed means that evidence shows the finding is wrong, and uncertain means neither. It disputes a finding only with evidence the owner can check, such as a passing test, the lines of code concerned, the requirement the finding misread or a throwaway reproduction whose command and output it records. A finding it doubts only by reasoning stays uncertain, and an uncertain verdict states which way the arbitrator leans and why, without counting as a dispute. It removes no finding and leaves the reviewer's wording as it is, and its verdicts advise the owner and settle nothing. After the findings, it gives the objections their verdicts in the same way. For an objection, it checks the factual claim the objection rests on, and an objection that rests only on judgement gets uncertain, with the arbitrator's leaning. It writes each batch's verdicts into their records before starting the next batch, so that a stop loses at most the batch in hand.
- **Reads:** It reads the reviewer's report, what the reviewer read, the prose file of each objection, and the code and tests each finding or objection names.
- **Produces:** It produces a verdict and its evidence in each finding's or objection's record.

### P2 — Write the report, merge danger first

- **Started by:** The report's session starts this node once it holds the review task, in Step 1 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}).
- **May change:** It writes the review task's prose file.
- **Does:** It writes the report from the sections the stages appended, rather than from memory, in this order. First come the merge danger and every stage that did not run, with whether the owner skipped it or it failed to run, and why. Each stage that ran on a model other than the one `jtrek.json` names for it is named next, with both models, and then the model the report itself is written on. Then come a short summary, pseudo code and Mermaid diagrams of what changed, and the commits, with the refactoring review's listed apart from the writer's. Last come the findings with their verdicts, where the disputed findings form a group of their own with the reviewer's claim beside the arbitrator's evidence, and then the objections with their verdicts, with the statement that a confirmed objection is weaker evidence than a confirmed finding.
- **Reads:** It reads the sections the stages appended to the review task's prose file, the change, the commits, the finding records, the section "The merge danger" of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}), and the project's own one-way doors in [`{{ARCHITECTURE_DOC}}`]({{ARCHITECTURE_DOC}}).
- **Produces:** It produces the report.

### O — Owner's decision

- **Started by:** The report's session starts this node by putting the report in front of the owner, in Step 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}).
- **May change:** Only the owner decides here.
- **Does:** The owner reads the report, closely wherever it names a one-way door, and then gives the go-ahead or chooses what is fixed first. A two-way door with a small blast radius may be read lightly. The owner chooses findings by their ids, and may ask for other changes too.
- **Reads:** The owner reads the report.
- **Produces:** It produces the go-ahead, or the chosen findings and other changes.

### X — Record the other changes, and write the fix task

- **Started by:** The owner starts this node by choosing fixes in node O, in Step 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}).
- **May change:** It writes `{{STORE}}/work.json`, a prose file for each new record, and the review task's prose file.
- **Does:** The report's session makes none of the fixes. It records each change the owner asked for that no record covers yet as a `bug` or `change` record. It then writes the fix task, which names the review task and every chosen record under `related_to`, and whose prose file lists the chosen records in the order they are fixed. It marks no record in that list for a session of its own, and makes no estimate of how large a fix will be. It appends the owner's choice to the report. It adds a revision of the review task that keeps it open, whose `note` records the owner's choice and names the model the report was written on.
- **Reads:** It reads the owner's choice, and the store, to find whether a record already covers each other change.
- **Produces:** It produces the new records and the fix task, in `work.json`, which node R checks in.

### M — Write the review task at done

- **Started by:** The report's session starts this node on the owner's go-ahead, in Step 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}).
- **May change:** It writes `{{STORE}}/work.json`.
- **Does:** It adds a revision of the review task at `done`, whose `note` records the owner's approval.
- **Reads:** It reads the review task.
- **Produces:** It produces the closed review task, in `work.json`.

### F1 — Check the fix task, then take the next chosen record

- **Started by:** The owner starts this node by starting a new session for the fix task, which runs `/jtrek-review-fix` or opens with [`{{OPENING_DOC}}`]({{OPENING_DOC}}) and chooses the fix task. Node F2 starts it again for each further record that the session takes. "Before starting" and Step 1 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) are its procedure.
- **May change:** It writes `{{STORE}}/work.json`.
- **Does:** The first time, it checks that the session is fresh, that the fix task and the review task are open, and that the tests and the gates pass before any fix. It also runs `jtrek review-model --stage fix` with the model the session runs on, and tells the owner when the command warns that `jtrek.json` names another model. The store says which chosen records are already fixed. The fix task names each chosen record under `related_to`, and a fixed one is `done` and a rejected one is `abandoned`. A chosen record at `in-progress` is one that an earlier session held when it stopped at the hard threshold, so this session resumes with it. If the opening procedure has already checked the fix task out, it closes that checkout with `jtrek checkin`, which writes no row, because `jtrek checkout` refuses while another checkout is open. Each time, it takes the next chosen record with `jtrek checkout --id`. It does not take the fix task, which node F3 takes once every fix is committed. When a new session finds that no chosen record is left to fix, it takes none. It goes on to the step that the "Where it stands" of the fix task's prose file names, which is node FR for Step 2 or Step 3 and node F3 for Step 4.
- **Reads:** It reads the fix task, its prose file, the statuses of the chosen records and the chosen record's prose file.
- **Produces:** It produces an open checkout of one chosen record, or the step at which a session continues once every chosen record is fixed.

### F2 — Fix the record, failing test first, and commit it

- **Started by:** The fix stage's session starts this node once it holds a chosen record, in Step 1 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}).
- **May change:** It changes the code, the tests and the records on the branch.
- **Does:** It fixes the record through the loop that [`{{MAP_WORK_DOC}}`]({{MAP_WORK_DOC}}) draws, with a failing test first, and a requirement agreed by the owner first when the fix needs one. A finding whose failing test cannot be written, because the behaviour it describes does not occur, is closed as `abandoned` with `outcome: rejected`, and nothing is fixed for it. Otherwise the record goes to `done`. Either way, the record's `note` names the model the session runs on. After the tests and the gates pass, the record is checked in and committed on its own, with a message that begins "Review fix:" and names its id. The session then decides whether it takes the next chosen record. It takes no further record when the session has passed its soft threshold, or when it judges that the next record's fix will not fit in what remains of the session before the hard threshold. In either case the session closes in node E, and a new session of the fix stage continues with that record. A fix that needs the owner's agreement is not large for that reason alone. No command checks either case, because none can see how full a session is or how large a fix will be.
- **Reads:** It reads what the work map's nodes read, the record's prose file, and the list of chosen records in the fix task's prose file.
- **Produces:** It produces one commit per record. The record's status in the store is what tells a later session that the record is fixed.

### FR — Open the tasks of the stages that review the fixes

- **Started by:** The fix stage's session starts this node once the last chosen record is committed, in Step 2 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}). A new session of the fix stage starts it again once the final refactoring review has finished, in Step 3. That session comes to it through node F1, which finds no chosen record left to fix.
- **May change:** It writes `{{STORE}}/work.json` and the "Where it stands" of the fix task's prose file.
- **Does:** The first time, it opens a task for the final refactoring review, which is the refactoring stage of box A run a second time over the commits made since the first fix commit. That review is skipped when the owner skipped the refactoring review at the set-up, or when no fix commit changed source code or a test. The second time, it lists the files changed since the first fix commit. The cross-family review of box B runs again when one of them is source code, a document an agent reads as an instruction, or the source of such a document, unless the owner skipped it at the set-up. The arbitration of box J runs again when the cross-family review does, or when the final refactoring review recorded an objection. It opens a task for each stage that runs again. Whenever it opens a task, the session ends, the stage runs in a session of its own, and the owner then starts a new session for the fix stage. When no stage is left to run, the session goes on to node F3.
- **Reads:** It reads the fix commits, the review task's prose file, and the final refactoring task.
- **Produces:** It produces the tasks of the stages that review the fixes, in `work.json`, which node R checks in, or the reason each such stage was skipped.

### F3 — List the fixes, merge danger first

- **Started by:** The fix stage's session starts this node once every stage that reviews the fixes has finished or been skipped, in Step 4 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}). When a stage reviewed the fixes in a session of its own, a new session of the fix stage comes to this node through node F1.
- **May change:** It writes `{{STORE}}/work.json` and the review task's prose file.
- **Does:** It checks out the fix task and the review task together, and appends a section headed "Fixes" to the review task's prose file. The section opens with the merge danger of the fixes, and then names each stage that did not run after the fixes, with the reason, and each stage that ran on a model other than the one `jtrek.json` names for it, with both models, and the model the fix stage itself ran on. It then lists the fix commits apart from every commit before them, taking them from `git log` by their prefix "Review fix:", names each chosen record that was not fixed, with the reason, and lists what the stages after the fixes found.
- **Reads:** It reads the fix commits, the chosen records, and the section "The merge danger" of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}).
- **Produces:** It produces the section "Fixes".

### FO — Owner's decision on the fixes

- **Started by:** The fix stage's session starts this node by putting the section "Fixes" in front of the owner, in Step 5 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}).
- **May change:** Only the owner decides here.
- **Does:** The owner reads the section, closely wherever it names a one-way door, and then gives the go-ahead or asks for more changes. Each fix task is one pass of fixes. After the second pass, a further fix task is written only when the owner orders one more pass explicitly. The stages that node FR names review each pass of fixes, and no other stage runs again unless the owner asks for it.
- **Reads:** The owner reads the section "Fixes", and the report above it.
- **Produces:** It produces the go-ahead, or the further changes.

### FX — Close the fix task, and write the next one

- **Started by:** The owner starts this node by asking for more changes in node FO.
- **May change:** It writes `{{STORE}}/work.json` and a prose file for each new record.
- **Does:** It records each further change that no record covers yet, adds a revision of the fix task at `done`, whose `note` names the model the session runs on, and writes a new fix task, as node X does, which runs in a new session. The review task stays open.
- **Reads:** It reads the owner's further changes and the store.
- **Produces:** It produces the closed fix task and the next one, in `work.json`, which node R checks in.

### FM — Write the fix task and the review task at done

- **Started by:** The fix stage's session starts this node on the owner's go-ahead, in Step 5 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}).
- **May change:** It writes `{{STORE}}/work.json`.
- **Does:** It adds a revision of the fix task at `done`, whose `note` gives the number of records fixed and not fixed and names the model the session runs on, and a revision of the review task at `done`, whose `note` records the owner's approval.
- **Reads:** It reads the fix task and the review task.
- **Produces:** It produces the two closed tasks, in `work.json`.

### R — Check in, build and commit

- **Started by:** The session starts this node when the work of its box is finished. The step is the last step of each procedure but the report's and the fix stage's, Step 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) for the report, and Steps 2, 3 and 5 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) for the fixes. Step 1 of that procedure checks in and commits each chosen record in node F2, and not in this node.
- **May change:** It writes the review task's prose file, appends rows to `{{STORE}}/registry.ndjson`, regenerates `{{STORE}}/registry.md`, and commits on the branch.
- **Does:** For the set-up, it checks in the new tasks. For a stage, it first appends a dated section to the review task's prose file, headed with the stage's name: "Refactoring review", "Cross-family review" or "Arbitration". The refactoring review's section lists the commits, names each reverted commit with its failure, and lists the objection records. The cross-family section says whether the review ran and why not if it did not, names the agent and the model, lists the finding records, and names any feature the reviewer was not shown. The arbitration's section names the model and lists each finding with its verdict, the disputed findings as a group, and then the objections in the same way. If the report has already been written, the stage adds what it did to the report too. The session then adds a revision of the stage's task at `done`, whose `note` gives the stage's figures. For the report, it checks in the review task written in node M, or the records and the fix task written in node X. For the fixes, it checks in the tasks that node FR opened, or what node FX or node FM wrote. In every case, it then runs `jtrek checkin` and `jtrek build`, and commits on the branch.
- **Reads:** It reads `work.json` and what the stage did.
- **Produces:** It produces new rows in the store and a commit, and for a stage a section of the review task's prose file.

### MG — Merge without squashing

- **Started by:** The report's session or the fix stage's session starts this node once the closed review task is committed, after the owner's go-ahead, in Step 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) or Step 5 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}).
- **May change:** It merges the branch into the main branch.
- **Does:** It merges the feature's branch, or the review branch of a plan section, into the main branch without squashing, so that each record's commit, each refactoring commit and each fix commit survives on the main branch.
- **Reads:** It reads the branch.
- **Produces:** It produces the merge.

### E — Close the session

- **Started by:** The session starts this node when the work of its box ends, when the set-up's tests and gates fail, or when the fix stage's session takes no further chosen record. In Claude Code it does so by running `/jtrek-handoff`, and [`{{HANDOFF_DOC}}`]({{HANDOFF_DOC}}) is its procedure. The card E of [`{{MAP_WORK_DOC}}`]({{MAP_WORK_DOC}}) summarises the procedure, and this card adds only what a review's hand-off names.
- **May change:** It rewrites [`{{HANDOFF_FILE}}`]({{HANDOFF_FILE}}), and commits.
- **Does:** It closes the session as the closing procedure says. The hand-off's "Start here" names what comes next. After the set-up, it names the stage tasks in the order they run, followed by the review task. After a stage, it names the next stage's task, or the review task once the arbitration has finished. After the report or the fixes, it names the fix task when the owner chose fixes. It also names the fix task when the fix stage's session closes past its soft threshold, or before a record whose fix it judges too large for what remains of the session. After node FR opens the tasks of the stages that review the fixes, it names those tasks in the order they run, followed by the fix task. After such a stage, it names the task of the next one, or the fix task once the last of them has finished, and not the review task. After the merge, it names no task of the review. The set-up's session also tells the owner to start a new session for the first stage, rather than resuming this one, as Step 3 of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) says. It never pushes without a go-ahead.
- **Reads:** It reads the store, the hand-off and the work of the session.
- **Produces:** It produces the rewritten hand-off and the closing commit.

### H — Stop at the hard threshold

- **Started by:** In Claude Code, the hook `jtrek threshold` starts this node by telling the session that it has crossed the hard threshold, which the project sets in `jtrek.json`. It can fire in any of the stages. [`{{SESSION_DOC}}`]({{SESSION_DOC}}) is its procedure.
- **May change:** It appends to the task's prose file, checks the task in, rewrites two sections of the hand-off, and commits if the owner agreed.
- **Does:** It checks the stage's task in at `in-progress`, with a `note` saying where it stopped, as the card H of [`{{MAP_WORK_DOC}}`]({{MAP_WORK_DOC}}) describes. The fix stage is the exception while it fixes the chosen records. It holds a chosen record then and not the fix task, so it checks that record in at `in-progress` and the fix task stays `open`. The next session reports the task as a blocker when it opens with [`{{OPENING_DOC}}`]({{OPENING_DOC}}), and that session and the owner decide how to resume it from the task's note and prose file.
- **Reads:** It reads the task's prose file and the hand-off.
- **Produces:** It produces an `in-progress` task and a rewritten hand-off.

---

## Principles and the nodes that hold them

A cell says **applies** when the node follows the principle in its own work, and **checks** when the node looks for a breach of it in work done by another node. An empty cell means the node has no part in that principle. Nodes S1 and S3 share a column, as do the four nodes that take a stage's task, the two runs of the tests and the gates, the owner's two decisions O and FO, the two nodes X and FX that write a fix task, and the two nodes FR and F3 that follow the last fix. Node E has no column, because it follows the principles of the work map's nodes, and nodes M and FM have none because they only close tasks.

| Principle | Written in | S1, S3 | A1, B1, J1, P1 | S2, A3 | A2 | A4 | B2 | B3 | J2 | P2 | O, FO | X, FX | F1 | F2 | FR, F3 | R | MG | H |
| --------- | ---------- | ------ | -------------- | ------ | -- | -- | -- | -- | -- | -- | - | ----- | -- | -- | -- | - | -- | - |
| Every stage runs unless the owner skips it, the arbitration is skipped only with both stages before it, and the report always runs. | The section "Which stages run" | applies | | | | | | | | | | | | | | | | |
| The tests and the gates pass before a review starts. | Step 1 of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) | | | checks | | | | | | | | | | | | | | |
| A failure found before the review starts is recorded as a `bug` and fixed through the writing procedure, never in the set-up. | Step 1 of [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}) | | | applies | | | | | | | | | | | | | | |
| Each stage runs in a session of its own, with a task of its own, and starts only once the stage before it has finished. | Step 2, and "Before starting" in each stage's procedure | applies | applies | | | | | | | | | | applies | | | | | |
| The refactoring review and the arbitration run in a session that has not seen the code being written. | "Before starting" in [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}) and in [`{{REVIEW_ARBITRATE_DOC}}`]({{REVIEW_ARBITRATE_DOC}}) | | applies | | | | | | | | | | | | | | | |
| The code meets the project's coding standards. | `{{STORE}}/coding-standards.md` | | | | applies | | | | | | | | | | | | | |
| An objection that no coding standard covers is recorded, and no code is changed for it. | Step 1 of [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}) | | | | applies | | | | | | | | | | | | | |
| A refactoring adds no behaviour and weakens no test. | Step 1 of [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}) | | | checks | applies | | | | | | | | | | | | | |
| Each refactoring is a commit of its own, and only the commits that still fail after one second attempt are reverted. | Steps 1 and 3 of [`{{REVIEW_REFACTOR_DOC}}`]({{REVIEW_REFACTOR_DOC}}) | | | | applies | applies | | | | | | | | | | | | |
| A test must be able to fail. | `{{STORE}}/coding-standards.md` and the reviewer's section of [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}) | | | | applies | | checks | | | | | | | applies | | | | |
| The owner agrees to a requirement before any code is written for it. | Step 2 of [`{{CODING_DOC}}`]({{CODING_DOC}}) | | | | | | checks | | | | | | | applies | | | | |
| The code does what a requirement states, and nothing more. | The reviewer's section of [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}) | | | | | | checks | | | | | | | | | | | |
| The code agrees with the architecture document. | The reviewer's section of [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}) | | | | | | checks | | | | | | | | | | | |
| The cross-family reviewer comes from a different family of models from the writer's, and none from the writer's family takes its place when it cannot run. | Step 1 of [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}) | | | | | | applies | | | | | | | | | | | |
| A reviewer reports what is wrong and changes nothing. | The reviewer's section of [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}) | | | | | | applies | | | | | | | | | | | |
| Every finding is recorded, including one the session believes is wrong. | Step 2 of [`{{REVIEW_CROSS_DOC}}`]({{REVIEW_CROSS_DOC}}), and rule R4 in [`{{RULES_DOC}}`]({{RULES_DOC}}) | | | | | | | applies | | | | | | | | | | |
| The arbitrator changes no code and no test and removes no finding, and its verdicts advise the owner. | The section "The arbitrator's limits" in [`{{REVIEW_ARBITRATE_DOC}}`]({{REVIEW_ARBITRATE_DOC}}) | | | | | | | | applies | | | | | | | | | |
| A finding is disputed only with evidence the owner can check, and a finding doubted only by reasoning stays uncertain, with the arbitrator's leaning stated. | The section "The arbitrator's limits" in [`{{REVIEW_ARBITRATE_DOC}}`]({{REVIEW_ARBITRATE_DOC}}) | | | | | | | | applies | | | | | | | | | |
| The report is written from the sections the stages appended, rather than from memory. | Step 1 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) | | | | | | | | | applies | | | | | | applies | | |
| The report names every stage that did not run, and why. | Step 1 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) | | | | | | | | | applies | | | | | | | | |
| A report opens with the merge danger, and a one-way door is always read closely. | The section "The merge danger", and Steps 1 and 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) | | | | | | | | | applies | applies | | | | applies | | | |
| The disputed findings are listed as a group, with the reviewer's claim beside the arbitrator's evidence. | Step 1 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) | | | | | | | | | applies | | | | | | | | |
| The objections are listed as a group after the findings, and a confirmed objection is reported as weaker evidence than a confirmed finding. | Step 1 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) | | | | | | | | | applies | | | | | | | | |
| The fixes are refactored against the coding standards before the owner reads them, unless no fix changed source code or a test. | Step 2 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) | | | | | | | | | | | | | | applies | | | |
| The cross-family review and the arbitration run again after the fixes when the fixes changed code or an instruction. | Step 3 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) | | | | | | | | | | | | | | applies | | | |
| A review has at most two fix tasks unless the owner orders another pass explicitly. | Step 5 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) | | | | | | | | | | applies | applies | | | | | | |
| No stage other than those runs again after the owner chooses fixes unless the owner asks for it. | Step 5 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) | | | | | | | | | | applies | | | | | | | |
| The owner chooses which findings and other changes are fixed before the merge, and the report's session makes none of the fixes. | Step 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) | | | | | | | | | | applies | applies | | | | | | |
| A change the owner asks for that no record covers is recorded before it is fixed. | Step 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}), and rule R4 in [`{{RULES_DOC}}`]({{RULES_DOC}}) | | | | | | | | | | | applies | | | | | | |
| Each fix is made through the writing procedure, with a failing test first, and is a commit of its own that names its record. | Step 1 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) | | | | | | | | | | | | | applies | | | | |
| A finding whose failing test cannot be written is closed as rejected, and nothing is fixed for it. | Step 1 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) | | | | | | | | | | | | | applies | | | | |
| A chosen record is left to a fresh session when the fix session judges that its fix will not fit in what remains of the session, and the report stage marks no record for a session of its own. | Step 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) and Step 1 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) | | | | | | | | | | | applies | | applies | | | | |
| A session of the fix stage that has passed its soft threshold takes no new chosen record. | Step 1 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) | | | | | | | | | | | | | applies | | | | |
| The fix commits are listed apart from every commit before them, with their merge danger first. | Step 4 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) | | | | | | | | | | applies | | | | applies | | | |
| A record is checked in only once its work is finished, prose file included. | Rule R2 in [`{{RULES_DOC}}`]({{RULES_DOC}}) | | | | | | | | | | | | | | | applies | | |
| The store's history is only ever appended to. | Rule R1 in [`{{RULES_DOC}}`]({{RULES_DOC}}) | | | checks | | | | | | | | | | | | applies | | |
| A branch merges into the main branch only on the owner's go-ahead, and without squashing. | The section "Branches" in [`{{RULES_DOC}}`]({{RULES_DOC}}), Step 2 of [`{{REVIEW_REPORT_DOC}}`]({{REVIEW_REPORT_DOC}}) and Step 5 of [`{{REVIEW_FIX_DOC}}`]({{REVIEW_FIX_DOC}}) | | | | | | | | | | applies | | | | | | applies | |
| `in-progress` means only that a session ended with the record unfinished. | [`{{SESSION_DOC}}`]({{SESSION_DOC}}) | | applies | | | | | | | | | | applies | | | | | applies |
| Nothing is pushed without the owner's go-ahead. | [`{{SESSION_DOC}}`]({{SESSION_DOC}}) | | | | | | | | | | | | | | | | | applies |
| Design principles, such as avoiding duplication, separating concerns and making modules deep. | Nowhere yet. The project has not decided which of them it adopts. | | | | | | | | | | | | | | | | | |

"Step" and "The section" without a document name refer to [`{{REVIEWING_DOC}}`]({{REVIEWING_DOC}}).
