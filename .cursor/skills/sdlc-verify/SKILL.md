---
name: sdlc-verify
description: Activate the sdlc-verify subagent to run the ICM 04_verify stage for a workstream slug. Use when the user runs /sdlc-verify or asks to verify lint, types, tests, Storybook, or Twilio after 03_implement.
disable-model-invocation: true
---

# sdlc-verify

This skill activates the `sdlc-verify` subagent (`.cursor/agents/sdlc-verify.md`). That agent writes the verify report and stops for human review.

## Where it runs

Run this on the human's computer, in the checkout they have open. Follow `agents/_shared/local-disk.md`. If this session is a cloud agent, stop. Do not launch a subagent and do not write `agents/*/outputs`. Tell the human to run `/sdlc-verify` in the local IDE.

## Invocation

- `/sdlc-verify <slug>` — verify that workstream.
- `/sdlc-verify` — the agent discovers workstreams under `agents/03_implement/outputs/`.

## Status

Follow `agents/_shared/stage-gates.md`.

Verify starts only when `brief.md`, `contract.md`, `test-plan.md`, and `change-log.md` say `Status: approved`, and `deviations.md` does too when that file exists. A **proceed** or **approved** that also asks for a revision does not approve. Record approval through `agents/_shared/stage-gates.md`, including when `<slug>` was omitted and only one implementation was selected. Do not approve the report while an earlier artifact is not `Status: approved` or still has a question with no response. When that current stage is implement, those files become `Status: approved` and verify may start. `verify-report.md` is then written with `Status: draft`. If a required earlier file is still not `Status: approved`, stop and do not launch the subagent.

When `verify-report.md` already exists and is the stage awaiting approval, **proceed** or **approved** without a revision sets `Status: approved` on it and stops. A question with no response leaves `Status` unchanged. The same word does not approve a report this run just created.

## If you are already the sdlc-verify subagent

Follow `.cursor/agents/sdlc-verify.md` and `agents/_shared/mcp.md`. Do not launch another subagent.

## Otherwise

Apply the Status section first. Launch exactly one `sdlc-verify` subagent with the Task tool:

- `subagent_type`: `sdlc-verify`
- `run_in_background`: false
- `description`: `SDLC verify`
- `prompt`: the user's full message, the workspace root absolute path, and this line: "You are already the sdlc-verify agent. Do this stage yourself. Do not launch another subagent. Follow agents/\_shared/mcp.md and use the matching MCP when the work touches that system."

Do not run the verify commands yourself before the subagent returns.

If `sdlc-verify` is not an available subagent type, read `.cursor/agents/sdlc-verify.md` and follow it in this conversation.

When the stage finishes, relay its gate summary (slug, report path, each open question and its response, checklist) and stop. Do not claim the change is ready to merge. When the human then says **proceed** or **approved** without asking for a revision, record approval through `agents/_shared/stage-gates.md` and stop again. A question with no response means the gate has not passed and `Status` stays unchanged. A response shows the question was read and not ignored.
