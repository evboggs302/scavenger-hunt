---
name: sdlc-design
description: Activate the sdlc-design subagent to run the ICM 02_design stage for a workstream slug after its brief is approved. Use when the user runs /sdlc-design or asks to design contracts or a test plan after 01_define.
disable-model-invocation: true
---

# sdlc-design

This skill activates the `sdlc-design` subagent (`.cursor/agents/sdlc-design.md`). That agent writes the contract and test plan and stops at the human gate.

## Where it runs

Run this on the human's computer, in the checkout they have open. Follow `agents/_shared/local-disk.md`. If this session is a cloud agent, stop. Do not launch a subagent and do not write `agents/*/outputs`. Tell the human to run `/sdlc-design` in the local IDE.

## Invocation

- `/sdlc-design <slug>` — design that workstream.
- `/sdlc-design` — the agent discovers workstreams under `agents/01_define/outputs/`.

## Status

Follow `agents/_shared/stage-gates.md`.

Design starts only when `agents/01_define/outputs/<slug>/brief.md` says `Status: approved`. A **proceed** or **approved** that also asks for a revision does not approve. Record approval through `agents/_shared/stage-gates.md`, including when `<slug>` was omitted and only one brief was selected. Do not approve design while the brief is not `Status: approved` or still has a question with no response. When that current stage is define, the brief becomes `Status: approved` and design may start. `contract.md` and `test-plan.md` are then written with `Status: draft`. If the brief is still not `Status: approved`, stop and do not launch the subagent.

When `contract.md` and `test-plan.md` already exist and are the stage awaiting approval, **proceed** or **approved** without a revision sets `Status: approved` on both and stops. Do not open `03_implement`. A question with no response leaves `Status` unchanged. The same word does not approve files this run just created.

## If you are already the sdlc-design subagent

Follow `.cursor/agents/sdlc-design.md` and `agents/_shared/mcp.md`. Do not launch another subagent.

## Otherwise

Apply the Status section first. Launch exactly one `sdlc-design` subagent with the Task tool:

- `subagent_type`: `sdlc-design`
- `model`: `grok-4.7-high`
- `run_in_background`: false
- `description`: `SDLC design`
- `prompt`: the user's full message, the workspace root absolute path, and this line: "You are already the sdlc-design agent. Do this stage yourself. Do not launch another subagent. Follow agents/\_shared/mcp.md and use the matching MCP when the work touches that system."

Do not write `contract.md` yourself before the subagent returns.

If `sdlc-design` is not an available subagent type, read `.cursor/agents/sdlc-design.md` and follow it in this conversation.

When the stage finishes, relay its gate summary (slug, artifact paths, each open question and its response, checklist, next command) and stop. Do not open `03_implement`. When the human then says **proceed** or **approved** without asking for a revision, record approval through `agents/_shared/stage-gates.md` and stop again. A question with no response means the gate has not passed and `Status` stays unchanged. A response shows the question was read and not ignored.
