export const OPEN_FEATURE_REQUEST_EVENT = 'culturexe:open-feature-request'

export function openFeatureRequest(target?: Element | null) {
  window.dispatchEvent(new CustomEvent(OPEN_FEATURE_REQUEST_EVENT, { detail: { target: target || null } }))
}
