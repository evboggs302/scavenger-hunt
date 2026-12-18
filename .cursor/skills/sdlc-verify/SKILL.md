---
name: sdlc-verify
description: Activate the sdlc-verify subagent to run the ICM 04_verify stage for a workstream slug. Use when the user runs /sdlc-verify or asks to verify lint, types, tests, Storybook, Twilio, or security after 03_implement.
disable-model-invocation: true
---

# sdlc-verify

This skill activates the `sdlc-verify` subagent (`.cursor/agents/sdlc-verify.md`). That agent writes the verify report, opens the pull request after a clean security review, and follows the automate skill on that pull request so review keeps moving. A loop of making, undoing, and redoing the same change is surfaced and left. Every other finding still moves through the automate skill. It squash-merges once BugBot approves and every check has passed.

## Where it runs

Run this on the human's computer, in the checkout they have open. Follow `agents/_shared/local-disk.md`. If this session is a cloud agent, stop. Do not launch a subagent and do not write `agents/*/outputs`. Tell the human to run `/sdlc-verify` in the local IDE.

## Invocation

- `/sdlc-verify <slug>` — verify that workstream.
- `/sdlc-verify` — the agent discovers workstreams under `agents/03_implement/outputs/`.

## Status

Follow `agents/_shared/stage-gates.md`.

Verify starts only when `brief.md`, `contract.md`, `test-plan.md`, and `change-log.md` say `Status: approved`, and `deviations.md` does too when that file exists. A **proceed** or **approved** that also asks for a revision does not approve. Record approval through `agents/_shared/stage-gates.md`, including when `<slug>` was omitted and only one implementation was selected. Do not approve the report while an earlier artifact is not `Status: approved` or still has a question with no response. When that current stage is implement, those files become `Status: approved`, the product code is committed, and verify may start. Do not push at that commit. `verify-report.md` is then written with `Status: draft`. If a required earlier file is still not `Status: approved`, stop and do not launch the subagent.

When `verify-report.md` already exists and the pull request is not merged, **proceed** or **approved** without a revision continues the unfinished path in order: local security review first, then the pull request, then BugBot. It does not push or open the pull request until the latest local security review reports no issues. It does not set `Status: approved` early, does not skip BugBot, and does not merge before BugBot approves and every check on that head has passed. When the pull request has already merged, stop. Do not launch the subagent, and do not start another security review or pull request. Set `Status: approved` only when every check on the merged head has passed, then stop. If a merged-head check is still running, wait and stop. If one has failed, record it, leave `Status: draft`, and stop. A question with no response leaves `Status` unchanged and does not open the pull request. The same word does not approve a report this run just created.

## If you are already the sdlc-verify subagent

Follow `.cursor/agents/sdlc-verify.md` and `agents/_shared/mcp.md`. Do not launch another subagent.

## Otherwise

Apply the Status section first. Launch exactly one `sdlc-verify` subagent with the Task tool:

- `subagent_type`: `sdlc-verify`
- `model`: `grok-4.7-medium`
- `run_in_background`: false
- `description`: `SDLC verify`
- `prompt`: the user's full message, the workspace root absolute path, and this line: "You are already the sdlc-verify agent. Do this stage yourself. Do not launch another subagent. Follow agents/\_shared/mcp.md and use the matching MCP when the work touches that system."

Do not run the verify commands yourself before the subagent returns.

If `sdlc-verify` is not an available subagent type, read `.cursor/agents/sdlc-verify.md` and follow it in this conversation.

When the stage finishes, relay its gate summary (slug, report path, each open question and its response, checklist, pull request URL, BugBot and merge result). `Status: approved` means the pull request has merged and every check on the merged head passed. A question with no response means the gate has not passed, `Status` stays unchanged, and the pull request stays unopened. A response shows the question was read and not ignored.
