# Stage gates

A stage is approved only after both of these are true:

1. The human says **proceed** or **approved**.
2. Every open question for that workstream slug has a response.

That approval is the line `Status: approved` on the current stage’s required artifacts. Saying the word does not open the next stage.

The next stage starts only when every required artifact of every earlier stage has `Status: approved`.

A response is the signal that the question was read and not ignored. A real answer counts. So does uncertainty, in whatever words the human used. `idk yet` is only an example of that signal, not a required phrase and not a status to check for. A blank does not count. Silence, or a **proceed** or **approved** that never touches the question, means the question was ignored.

## Where questions live

Each required artifact has an `## Open questions` section:

| Stage          | Artifact                                                   |
| -------------- | ---------------------------------------------------------- |
| `01_define`    | `brief.md`                                                 |
| `02_design`    | `contract.md`, `test-plan.md`                              |
| `03_implement` | `change-log.md`, and `deviations.md` when that file exists |
| `04_verify`    | `verify-report.md`                                         |

Write one of these:

```markdown
## Open questions

None.
```

```markdown
## Open questions

- Q: Will a refresh clear the skip?
  - Response: idk yet
```

`None.` means that artifact has no open questions. Each question has a `Response:` line. The text after `Response:` is whatever the human replied. In the example, `idk yet` only signals that the question was read and the answer is still unknown. Record the human’s words. Do not require those words, and do not write them unless the human said them.

Questions left in `notes.md` stay scratch. Copy any still-open question into `brief.md` with a response before the define gate.

Record only a response the human gave.

## Recording approval

When the human says **proceed** or **approved**:

1. If the same message asks for a revision, this is not approval. Revise that stage, write `Status: draft` on its required artifacts, and set every later stage’s existing required artifacts to `Status: draft`. Do not set `Status: approved`.
2. The current stage is the latest one whose required artifacts exist for this slug and are not all `Status: approved`. Use that stage when the slug was named and when the invocation selected the only slug.
3. Before approving it, every earlier required artifact for the slug must already be `Status: approved`, and every open question on those earlier artifacts must have a response. If an earlier artifact is missing, not `approved`, or has a question with no response, ask and stop. Leave `Status` unchanged. Do not approve a later stage ahead of an earlier one.
4. If any open question on the current stage has no response, or a required `## Open questions` section is missing, ask for the response and stop. Leave `Status` unchanged.
5. When the current stage is `04_verify` and the pull request is not merged, do not set `Status: approved`. Continue in order: local security review, then the pull request, then the automate skill on that pull request to fix BugBot findings. Before each edit, apply the churn escape hatch in `agents/04_verify/CONTEXT.md`. A surfaced loop is written under `## Churn` and as an open question. The early report already has `## Open questions`. The automate skill still moves every other finding. Do not merge while that question has no `Response:`. When no pull request is open yet and the human answers, apply the response, run the security review once, and open the pull request when that run reports no issues. When a pull request is already open, apply the response through the automate skill. Do not start another local security review, and do not open another pull request. A bare **proceed** does not do that. Squash-merge only after BugBot has approved that head and every check on it has passed. When the pull request has merged, stop after this step. Do not continue into later steps, and do not start another security review or pull request. When every check on the merged head has passed, set `Status: approved` on `verify-report.md` and stop. When a merged-head check is still running, wait and stop. When a merged-head check has failed, record it, leave `Status: draft`, and stop.
6. For every other current stage, set the line `Status: approved` on each required artifact of that stage. When the `Status:` line is missing, add it at the top, directly under `Slug:` when that line exists.
7. When that stage is `03_implement`, commit the product changes on the feature branch after the status write. Include new untracked product files, not only files git already tracks. Leave out `agents/*/outputs/`, secrets, `.env` files, and unrelated working-tree files. Do not commit on `master`. Do not push. Do not create an empty commit. A draft implement stage is not committed.
8. Stop. Do not open the next stage unless this same message also invokes that stage. Starting it still requires every earlier artifact to say `Status: approved` after this write. Implement approval does not open `04_verify`. Verify step 5 ends this procedure once the pull request has merged. A still-running merged-head check waits. It does not continue into steps 6–7, and it does not open another pull request.

New artifacts are written with `Status: draft`. `Status: approved` is written only in this step, and only on artifacts that already existed when the human said **proceed** or **approved**, except `verify-report.md`. The verify stage sets that report to `Status: approved` only after the pull request has merged and every check on the merged head has passed. A word in the message that creates a file does not approve that new file. A **proceed** or **approved** that leaves a question unanswered does not approve the stage. A **proceed** or **approved** on a draft `verify-report.md` follows step 5. It does not restart security review or open another pull request after the pull request has merged. It does not merge while a check is still running or failing. A bare **proceed** does not repeat an edit the churn escape hatch already refused.

A revision of an earlier stage sets that stage and every later existing required artifact back to `Status: draft`.

## Starting the next stage

Read every earlier stage’s required artifacts before any work in the next stage.

| Next stage     | Must already say `Status: approved`                                                                   |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| `02_design`    | `brief.md`                                                                                            |
| `03_implement` | `brief.md`, `contract.md`, and `test-plan.md`                                                         |
| `04_verify`    | `brief.md`, `contract.md`, `test-plan.md`, `change-log.md`, and `deviations.md` when that file exists |

`01_define` has no previous stage.

If any of those files is missing, or its status is not `approved`, stop. Do not start the stage. Name the file that is not approved.

Compare the status value case-insensitively. Write it as `approved`.

When one message both says **proceed** or **approved** and invokes the next stage, record approval on the current stage first. Start the next stage only when every earlier artifact says `Status: approved`. A revision in that same message is not approval.

## When to check

- Finishing a stage: check that stage’s required artifacts. Present each question with its response in the gate summary. A missing section, a question with no `Response:` line, or an empty `Response:` fails the checklist. Ask for the response and wait. **proceed** or **approved** records `Status: approved` only after those responses are already written, and does not open the next stage. Implement approval also commits the product code and does not push. Verify records `Status: approved` on `verify-report.md` only after the pull request has merged and every check on the merged head has passed.
- Opening the next stage: every earlier stage’s required artifacts must be `Status: approved`. A missing section or a question without a response keeps the work in the earlier stage. Ask for the response, then stop.

The next stage may start while a recorded response is still uncertain. That response already shows the question was read.
