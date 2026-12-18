# 04_verify — Lint, types, Storybook, local Twilio

## Inputs

- `agents/01_define/outputs/<slug>/brief.md`, `agents/02_design/outputs/<slug>/contract.md`, and `test-plan.md` (`Status: approved` on each, and every open question has a response per `agents/_shared/stage-gates.md`)
- `agents/03_implement/outputs/<slug>/change-log.md` (`Status: approved`; plus `deviations.md` when that file exists, also `Status: approved`. If `<slug>` is omitted and multiple implementations exist, list them and ask which to verify). Every open question on the change log, deviations file, brief, contract, and test plan has a response (`agents/_shared/stage-gates.md`).
- Shared: `testing.md`, `deploy.md`, `twilio.md`, `mcp.md`, `stage-gates.md`

## What it does

Prove the change is safe to review/merge. Run automated checks; exercise Storybook and Twilio locally when the change touches those surfaces.

Record open questions with a response (`agents/_shared/stage-gates.md`). A response shows the question was read and not ignored. Brief, design, and implement questions already have responses before this stage starts.

### Always

From repo root / packages as appropriate:

```bash
yarn prettier-check
yarn lint
yarn tsc-check-client
yarn tsc-check-server
cd client && yarn test
cd ../server && yarn test
```

### When UI changed

```bash
cd client && yarn storybook
# manually confirm new/updated stories; optional: yarn build-storybook
```

### When Twilio / SMS / MMS / webhook changed

Route through `agents/_shared/twilio.md`, then:

- Confirm signature verification path still used (`verifyTwilioWebhookSignature` with the **subaccount** token)
- Replay or inspect fixtures under `server/controllers/rawTwilioResponses/`
- Hit local `/twilio/sms` only with safe test credentials; **never** log subaccount auth tokens
- Record what you ran in `verify-report.md`

### When the UI changed and a browser can reach it

Follow `agents/_shared/mcp.md`: `playwright` to click through the changed flow, `chrome-devtools` for console, network, or DOM. Record what you exercised in `verify-report.md`. `yarn e2e-test` remains the committed suite.

### When stored documents are part of the acceptance criteria

Read the local `scavenger` database with the `mongodb` server (`agents/_shared/mcp.md`). It is read-only and local.

### Security review

Run the review-security skill on the branch changes. Launch one `security-review` subagent. Do not compute the diff for it. Use `Diff: branch changes` against `master`.

Create `verify-report.md` before the first review when it is missing, with `Status: draft`, an `## Churn` section, and an `## Open questions` section (`None.` until a loop adds a question).

When it reports findings, fix them in the product code, commit those fixes on the feature branch, and run the review again. Repeat until the latest run reports no issues, unless the churn escape hatch refuses a fix. That clean local review is the security approval. Before each fix, apply the hatch below. When it refuses a fix, write the loop under `## Churn`, add it as an open question with no `Response:` yet, tell the human, and stop. Do not run the security review again until the human answers that question. Do not return to `03_implement` for it. Other findings that are not this loop are still fixed.

When no pull request is open yet and the human answers, record the `Response:`, apply it, and run the security review once. If that run reports no issues, the pull request may open. If the next edit would undo or redo the same change again, surface that loop and wait. A bare **proceed** does not apply the refused edit and does not run that review.

Do not push the branch, and do not open a pull request, until the latest local security review reports no issues and every churn question has a `Response:`. A push publishes the branch. Leave stage `outputs/` uncommitted. Do not commit secrets or unrelated files. Do not commit on `master`.

### Open the pull request

Only after the latest local security review reports no issues, and every churn question has a `Response:`, push the feature branch and open a pull request against `master`. A response that has not yet had its one follow-up security review gets that review first. A clean result opens the pull request.

- Use `gh pr create`. Follow `.github/PULL_REQUEST_TEMPLATE.md`: one short bullet per real change or risk under About and Concerns. `- None` when nothing is a concern.
- Open it ready for review. BugBot is already configured in `.cursor/config/bugbot.yaml` (`drafts: false`, `frequency: everyPush`), so opening the pull request starts it, and each later push starts it again.
- If a pull request for the branch is already open, use that one. Do not open a second.
- Record the pull request URL in `verify-report.md`.

### Until BugBot approves, then merge

Stay on that pull request. Follow the automate skill on it, and use that skill to fix BugBot findings.

- Read live pull request state on every pass (`gh pr view`, reviews, and checks). Prefer pull request and CI subscriptions when those tools are available. Do not merge because BugBot has not spoken yet.
- BugBot has approved the current head when its latest review on that head reports no findings, does not request changes, and leaves no unresolved BugBot thread.
- The automate skill is how review keeps moving. A new finding is fixed, committed, pushed, and replied to, then BugBot reviews that head. A finding that is already fixed or does not apply gets a reply with the reason, and the thread is resolved.
- Before each edit, apply the churn escape hatch below. A loop that hatch surfaces is left for the human. The automate skill still moves every other open finding.
- When checks fail, fix the failure, push, and wait for BugBot on that new head before merging. The churn escape hatch still applies to that fix.
- When BugBot has approved the current head and every check on that head has passed, squash-merge with `gh pr merge --squash`.
- Record the merge in `verify-report.md`. Set `Status: approved` only after the pull request has merged and every check on the merged head has passed. Do not merge while a surfaced churn loop has no response.

### Churn escape hatch

Verify records each change it makes in this run: the finding, the files, and what the edit did.

Stop before an edit that undoes a change this run made, redoes a change this run undid, or changes the same lines again for a finding this run already changed. Do not commit that edit and do not push it.

Create `verify-report.md` first when it is missing, with `Status: draft`, an `## Churn` section, and an `## Open questions` section (`None.` until a loop adds a question). Write the loop under `## Churn`: the finding, each change, the edit that was refused, and the commits already on the branch. Add the same loop as an open question with no `Response:` yet. Later updates of that report keep both sections. Tell the human that list. Leave `Status: draft`. Do not merge, and do not open a pull request, while that question has no `Response:`. Do not run the security review again until the human answers, and do not return to `03_implement` for it.

When no pull request is open yet and the human answers, record the `Response:`, apply it, and run the security review once. If that run reports no issues, open the pull request. If the next edit would undo or redo the same change again, surface that loop and wait. When a pull request is already open, record the `Response:` and continue through the automate skill from that instruction. Do not start another local security review, and do not open another pull request. The automate skill keeps every other open finding moving. A new finding that is not this loop is still fixed, committed, pushed, and replied to. A bare **proceed** does not apply the refused edit and does not run that review.

### Before merge / deploy notes

- CircleCI PR jobs: client/server `tsc-check`, UI unit tests. Read job status and logs with the `circleci` server (`agents/_shared/mcp.md`)
- Deploy is `master`-only via Render webhooks — see `deploy.md`

## Outputs

Write under `agents/04_verify/outputs/<slug>/` (gitignored, local only — create the folder if needed, matching the `<slug>` from `03_implement`):

| File               | Purpose                                                                                                                                                                                                  |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verify-report.md` | Commands run, pass/fail, security review, pull request URL, BugBot and merge notes, residual risk, any `## Churn` loop, `Status: draft` until the pull request has merged, open questions with responses |

Do **not** commit this file. Do **not** treat verify notes as product code.

## How it is checked

**Human review** of `verify-report.md` + CI on the PR:

- [ ] All “Always” commands passed (or failures explained and fixed)
- [ ] Acceptance criteria from the brief each marked done / not done
- [ ] Storybook checked if UI changed
- [ ] Playwright / Chrome DevTools MCP notes present if a running UI was exercised (`agents/_shared/mcp.md`)
- [ ] CircleCI MCP notes present when PR job status or logs were needed
- [ ] Twilio local / fixture notes present if messaging/webhook changed
- [ ] Security review re-run until it reports no issues and those fixes are committed, or a churn loop is surfaced and waiting
- [ ] Pull request is open (not a draft) and its URL is in the report
- [ ] BugBot has approved the merged head
- [ ] Concerns captured for the PR template
- [ ] No stage `outputs/` or hand-edited generated files in the git diff
- [ ] Every open question for this slug has a response (`agents/_shared/stage-gates.md`). A response shows the question was read and not ignored. Brief, design, and implement questions already have responses.

### Gate (hard stop)

When the pull request for this slug has already merged, skip steps 1–5. Do not rewrite `verify-report.md` as `Status: draft`, and do not start another security review or pull request. Read the checks on the merged head, follow step 6, and stop.

1. Write `verify-report.md` with `Status: draft`, an `## Churn` section, and an `## Open questions` section before the security review.
2. Run the local security review. Fix and re-review until the latest run reports no issues, committing those product fixes, unless the churn escape hatch refuses a fix. When it refuses, write the loop under `## Churn`, add it as an open question with no `Response:` yet, tell the human, and stop. Do not run the review again until the human answers. Do not return to `03_implement` for it. When the human answers, record the `Response:`, apply it, and run the security review once. Until that run is clean, do not push and do not open a pull request.
3. Present the report (commands, security review, Twilio/Storybook notes, residual risk, and any `## Churn` loop). A missing response on an open question stops the stage here. Do not push and do not open the pull request.
4. Only after the latest local security review reports no issues, and every churn question has a `Response:`, push and open the pull request. When no pull request is open yet, a response that has not yet had its one follow-up security review gets that review first. When a pull request is already open, use it. Do not start another local security review for that answer, and do not open a second pull request. BugBot starts from the open pull request. Keep the existing `## Churn` and `## Open questions` sections when the report is updated.
5. Follow the automate skill on that pull request and fix BugBot findings until BugBot approves the current head and every check on that head has passed, then squash-merge it. Do not merge while a check is still running or failing. Apply the churn escape hatch before each edit. A surfaced loop is shown to the human and left alone. The automate skill still moves every other finding. Do not merge while that loop has no response.
6. After the pull request has merged, read the checks on the merged head and stop. When every one has passed, set `Status: approved` and stop. When one is still running, wait and stop. Do not open another pull request. When one has failed, record that failure, leave `Status: draft`, and stop. A green check on an open pull request does not approve the report.

A surfaced churn loop waits in `## Churn`. It does not return to `03_implement`. Failures in the checks, or a security finding that cannot be fixed and is not that loop, return to `03_implement` (or earlier if the contract was wrong) and leave `Status: draft`. Do not open the pull request in that case.

Pass → the pull request is merged and `verify-report.md` is `Status: approved`.

## Shared refs

- `agents/_shared/testing.md`
- `agents/_shared/deploy.md`
- `agents/_shared/twilio.md`
- `agents/_shared/mcp.md`
- `agents/_shared/stage-gates.md`
