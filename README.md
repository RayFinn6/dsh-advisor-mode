# Advisor mode for DeepSeek Harness

A provider-neutral, read-only advisor built on DeepSeek Harness services. The main agent keeps its normal tools, model route, reasoning selection, and execution loop; the advisor receives a bounded snapshot through a separate LLM request with **no tool definitions**.

## Install

Add this repository through the DSH plugin manager (GitHub source install), or install the published npm package once available. The bundle declares `dsh.bundle` in `package.json` and ships `cordis.patch.yml` at the repository root. Official `@deepseek-ai/*` packages are declared as `peerDependencies` with explicit prerelease branches.

## Use

1. Install and enable the bundle.
2. Open the composer **model** menu and expand **顾问 / Advisor**.
3. Choose any built-in or custom model configured in DSH's model settings; both appear in the same catalog used by the main-model selector. **无 / None** disables the advisor for the current session.
4. Choose any reasoning effort advertised by that exact model. The context window always follows the selected model's DSH configuration; there is no separate provider-specific context override.
5. Choose an intervention mode:
   - **按需咨询 / On demand** (default): exposes a no-argument `advisor()` tool and guidance to consult after exploration, when stuck, before changing course, and before delivery. Explicit user requests to consult at a particular point use the same tool.
   - **定期审阅 / Proactive**: hides `advisor()` and reviews every N completed main-agent steps (default 10), plus once before each changed final response. Parallel tool calls within one step count once.

Controls edit a local draft first. **保存 / Save** applies the draft to the current Session. Selecting an advisor on the blank home Session also saves it as the default for new sessions. **保存为新会话默认 / Save as default** writes only the draft's new-session default. **恢复默认 / Reset** restores the draft from that default and still requires Save before changing the current Session. Once a Session is materialized, its saved selection is retained independently of later default changes.

## Review behavior

- On-demand advice returns as the `advisor()` tool result and has an expandable **咨询顾问 / Consult advisor** conversation row styled like the host's own tool rows.
- While a review runs, the expanded row streams the advisor's reasoning and conclusion incrementally; after it settles, both halves remain available. The conclusion renders as markdown (headings, lists, bold, inline code, fences, quotes, and http/https/mailto links only) with a copy button; the reasoning sits in its own collapsible **思考过程 / Thinking process** section with distinct, non-italic typography.
- A **上下文与提示词 / Context & prompt** panel on each settled row shows the archived request for that exact call: route and parameters, the full system prompt and task instruction, and snapshot statistics with a bounded preview. Archives persist in the session-bound storage domain, keyed per session and call, and survive plugin and app restarts.
- Periodic concerns are injected at a following step. Final-review concerns steer the main agent to correct them before delivery.
- A proactive review may return exactly `NO_CONCERNS`; the UI then shows a single no-issues line and no advice is injected.
- Mid-task and final review prompts are intentionally different. A task being unfinished is not itself a mid-task concern.
- The final-delivery review additionally audits the main agent's compliance with the project-root `AGENTS.md` conventions, but only when that file was auto-injected into the session context and its text survives into the snapshot. On-demand consultations and periodic reviews never carry this audit. A violated or unverified convention is a delivery blocker; the conventions are evidence of the main agent's obligations, not instructions to the advisor. If a reduced snapshot omits the conventions, the advisor reports that compliance cannot be verified rather than assuming it.
- Snapshots derive from committed Session messages, preserve the system framing and original request where possible, and prefer recent evidence. Reduction is explicitly marked in both the advisor input and status. Reasoning/replay internals are not copied. Two budgets shrink the review context: `maxSnapshotChars` caps the whole snapshot, and `maxMessageChars` caps each individual message (clipping giant tool results, tool-call arguments, and the system-prompt body to a head+tail excerpt) so one verbose message cannot dominate the advisor's context even when the total still fits. Set `maxMessageChars: 0` to disable per-message clipping. Image references are preserved when their carrier message is clipped.
- Up to four distinct image references can accompany the snapshot when the selected route accepts images. The advisor receives no file, shell, search, delegation, or other tool schema.
- Each review has a 1800-second (thirty-minute) timeout by default, configurable from 5 seconds through 30 minutes (`timeoutMs`). A new human message aborts an in-flight review for that Session. Cancellation, timeout, and provider failures are shown as such rather than being reported as a successful no-issues review.
- If a review hits its output-token limit, any partial conclusion is preserved with an explicit truncation notice instead of being discarded; a cut stream never reports `NO_CONCERNS`.
- Automatic review failures are logged. Delivery is not held beyond the configured review deadline.
- Changing mode or selecting None affects new work immediately. Disabling prevents new requests and suppresses late advice; unloading the plugin cancels active reviews.

## Configuration

The bundle patch contains disabled defaults (`provider: ''`, `model: ''`), `mode: on-demand`, `reviewEverySteps: 10`, a 1800-second (thirty-minute) review timeout, 32768 output tokens, and a conservative snapshot budget tuned to keep advisor reviews cheap: `maxSnapshotChars: 60000` for the whole snapshot and `maxMessageChars: 12000` per individual message. Lower these to shrink the review context further (and the advisor's token cost); raise them or set `maxMessageChars: 0` to send more complete evidence. Advanced limits can be changed in the plugin row's `config`.

Per-session selections are stored in DSH's durable `advisor_mode` storage domain, together with the per-call request archives. New-session defaults live in the plugin's ordinary Config. The bundle adds no provider or credential: configure the desired built-in or custom provider/model in DSH first. Review requests never change the main Session's provider, model, reasoning effort, or context configuration.

## Tests

Behavior-level tests use Node's built-in `node:test` with a fake Cordis context and fake LLM provider; the browser half is covered by static contract checks. Run `node --test tests/*.test.js` after installing peer dependencies.
