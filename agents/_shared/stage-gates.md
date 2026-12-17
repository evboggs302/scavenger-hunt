# Stage gates

A stage is approved only after both of these are true:

1. The human says **proceed** or **approved**.
2. Every open question for that workstream slug has a response.

That approval is the line `Status: approved` on the current stage’s required artifacts. Saying the word does not open the next stage.

The next stage starts only when every required artifact of the previous stage has `Status: approved`.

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

1. The current stage is the latest one whose required artifacts exist for this slug and are not all `Status: approved`.
2. If any open question on that stage has no response, or a required `## Open questions` section is missing, ask for the response and stop. Leave `Status` unchanged.
3. Set the line `Status: approved` on each required artifact of that stage. When the `Status:` line is missing, add it at the top, directly under `Slug:` when that line exists.
4. Stop. Do not open the next stage unless this same message also invokes that stage. Starting it still requires the previous artifacts to say `Status: approved` after this write.

New artifacts are written with `Status: draft`. `Status: approved` is written only in this step, and only on artifacts that already existed when the human said **proceed** or **approved**. A word in the message that creates a file does not approve that new file. A **proceed** or **approved** that leaves a question unanswered does not approve the stage.

## Starting the next stage

Read the previous stage’s required artifacts before any work in the next stage.

| Next stage     | Must already say `Status: approved`                        |
| -------------- | ---------------------------------------------------------- |
| `02_design`    | `brief.md`                                                 |
| `03_implement` | `contract.md` and `test-plan.md`                           |
| `04_verify`    | `change-log.md`, and `deviations.md` when that file exists |

`01_define` has no previous stage.

If any of those files is missing, or its status is not `approved`, stop. Do not start the stage. Name the file that is not approved.

Compare the status value case-insensitively. Write it as `approved`.

When one message both says **proceed** or **approved** and invokes the next stage, record approval on the previous stage first. Start the next stage only when that write leaves `Status: approved`.

## When to check

- Finishing a stage: check that stage’s required artifacts. Present each question with its response in the gate summary. A missing section, a question with no `Response:` line, or an empty `Response:` fails the checklist. Ask for the response and wait. **proceed** or **approved** records `Status: approved` only after those responses are already written, and does not open the next stage.
- Opening the next stage: the previous stage’s required artifacts must be `Status: approved`. Then read every earlier required artifact for the same slug. A missing section or a question without a response keeps the work in the earlier stage. Ask for the response, then stop.

The next stage may start while a recorded response is still uncertain. That response already shows the question was read.
