/**
 * Detect whether the project-root AGENTS.md was auto-injected into the main
 * session's context and is visible in the advisor snapshot.
 *
 * The host's `dsh-agent-instructions` plugin injects workspace instructions as
 * durable user-role messages whose `source.kind` is `agent-instructions` and
 * whose `source.changes` record each loaded file as
 * `{ action: 'set'|'replace'|'remove', scope, path }`. The project-root
 * AGENTS.md carries the display path exactly `AGENTS.md` (user-global files are
 * prefixed like `~/.dsh/AGENTS.md`, nested files like `pkg/AGENTS.md`). We mirror
 * the host's ordered scope reconciliation: later changes overwrite earlier ones,
 * so a removal or a replacement baseline that drops the file turns the audit off.
 */

const ROOT_AGENTS_DISPLAY_PATH = 'AGENTS.md'

/**
 * Model-facing section heading for the project-root AGENTS.md in any of its
 * rendered forms: baseline (`Instructions from:`), later discovery
 * (`Additional instructions from:`), or change (`Updated instructions from:`).
 * The path must be exactly `AGENTS.md`, so user-global and nested files do not
 * match. Anchored to a line start and followed by a newline or end of text.
 */
const ROOT_AGENTS_SECTION = /(?:^|\n)(?:Additional instructions|Updated instructions|Instructions) from: AGENTS\.md(?=\n|$)/u

function isInstructionsMessage(message) {
  return message.role === 'user'
    && message.source?.kind === 'agent-instructions'
    && Array.isArray(message.source.changes)
}

/**
 * Whether the project-root AGENTS.md is currently active in the committed
 * history, i.e. it was injected and not later removed or superseded.
 * @param {Array} messages - full derived main-session messages (with `source`).
 * @returns {boolean}
 */
export function projectRootAgentsActive(messages) {
  let active = false
  for (const message of messages) {
    if (!isInstructionsMessage(message)) continue
    // A replacement baseline supersedes the complete old instruction set; an
    // omitted root file must not remain active merely because no remove record
    // was emitted for it.
    if (message.source.baseline === true) active = false
    for (const change of message.source.changes) {
      if (change?.path === ROOT_AGENTS_DISPLAY_PATH) active = change.action !== 'remove'
    }
  }
  return active
}

/**
 * Whether the project-root AGENTS.md instruction text actually survived into the
 * snapshot the advisor receives. A reduced snapshot may omit or clip the
 * baseline; auditing against invisible conventions would be guesswork.
 * @param {Array} snapshotMessages - simplified messages selected by buildAdvisorSnapshot.
 * @returns {boolean}
 */
export function projectRootAgentsVisible(snapshotMessages) {
  // buildAdvisorSnapshot marks only the latest active root carrier. Checking
  // arbitrary historical headings would let a stale baseline pass the audit
  // after a replacement or after the current carrier had been clipped away.
  return snapshotMessages.some(message => message.currentProjectRootAgents === true
    && message.content.some(block => block.type === 'text' && ROOT_AGENTS_SECTION.test(block.text)))
}

/**
 * The compliance audit is warranted only when the project-root AGENTS.md was
 * injected into the main agent's context AND its text is visible to the advisor.
 * @param {Array} messages - full derived main-session messages.
 * @param {Array} snapshotMessages - simplified messages selected for the snapshot.
 * @returns {boolean}
 */
export function projectRootAgentsAudit(messages, snapshotMessages) {
  return projectRootAgentsActive(messages) && projectRootAgentsVisible(snapshotMessages)
}