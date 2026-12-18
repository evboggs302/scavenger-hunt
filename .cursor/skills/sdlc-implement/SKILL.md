---
name: sdlc-implement
description: Activate the sdlc-implement subagent to run the ICM 03_implement stage for a workstream slug after its contract is approved. Use when the user runs /sdlc-implement or asks to implement against an approved 02_design contract.
disable-model-invocation: true
---

# sdlc-implement

This skill activates the `sdlc-implement` subagent (`.cursor/agents/sdlc-implement.md`). That agent lands code and tests locally and stops at the human gate. Approval commits the product code and does not push.

## Where it runs

Run this on the human's computer, in the checkout they have open. Follow `agents/_shared/local-disk.md`. If this session is a cloud agent, stop. Do not launch a subagent and do not write `agents/*/outputs`. Tell the human to run `/sdlc-implement` in the local IDE.

## Invocation

- `/sdlc-implement <slug>` — implement that workstream.
- `/sdlc-implement` — the agent discovers workstreams under `agents/02_design/outputs/`.

## Status

Follow `agents/_shared/stage-gates.md`.

Implement starts only when `brief.md`, `contract.md`, and `test-plan.md` say `Status: approved`. A **proceed** or **approved** that also asks for a revision does not approve. Record approval through `agents/_shared/stage-gates.md`, including when `<slug>` was omitted and only one design was selected. Do not approve implement while the brief, contract, or test plan is not `Status: approved` or still has a question with no response. When that current stage is design, those files become `Status: approved` and implement may start. `change-log.md`, and `deviations.md` when it is created, are then written with `Status: draft`. If any earlier file is still not `Status: approved`, stop and do not launch the subagent.

When the implement artifacts already exist and are the stage awaiting approval, **proceed** or **approved** without a revision sets `Status: approved` on `change-log.md` and on `deviations.md` when that file exists, commits the product code on the feature branch, and then stops. Do not push. Do not open `04_verify`. A question with no response leaves `Status` unchanged and does not commit. The same word does not approve files this run just created.

## If you are already the sdlc-implement subagent

Follow `.cursor/agents/sdlc-implement.md` and `agents/_shared/mcp.md`. Do not launch another subagent.

## Otherwise

Apply the Status section first. Launch exactly one `sdlc-implement` subagent with the Task tool:

- `subagent_type`: `sdlc-implement`
- `model`: `grok-4.7-medium`
- `run_in_background`: false
- `description`: `SDLC implement`
- `prompt`: the user's full message, the workspace root absolute path, and this line: "You are already the sdlc-implement agent. Do this stage yourself. Do not launch another subagent. Follow agents/\_shared/mcp.md and use the matching MCP when the work touches that system."

Do not edit product code yourself before the subagent returns.

If `sdlc-implement` is not an available subagent type, read `.cursor/agents/sdlc-implement.md` and follow it in this conversation.

When the stage finishes, relay its gate summary (slug, diff summary, change log, each open question and its response, smoke results, checklist, next command) and stop. Do not open `04_verify`. When the human then says **proceed** or **approved** without asking for a revision, record approval through `agents/_shared/stage-gates.md`, commit the product code on the feature branch, and stop again. Do not push. A question with no response means the gate has not passed, `Status` stays unchanged, and nothing is committed. A response shows the question was read and not ignored.
