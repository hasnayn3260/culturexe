export const OPEN_BUG_REPORT_EVENT = 'culturexe:open-bug-report'

export function openBugReport(
  source: 'button' | 'context-menu' = 'button',
  target?: Element | null,
) {
  window.dispatchEvent(new CustomEvent(OPEN_BUG_REPORT_EVENT, {
    detail: { source, target: target || null },
  }))
}
