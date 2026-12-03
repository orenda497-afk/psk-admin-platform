// PSK Operations 2.0 feature flag. DISABLED BY DEFAULT.
// Build-time: set VITE_OPS2=true to ship the redesign code path. With the flag off the app is byte-for-byte the current UI behaviour.
// Per-user rollout (owner-only pilot) is a separate, proposed runtime control: see docs/redesign/09-owner-pilot-mechanism.md.
const raw = (import.meta as any).env?.VITE_OPS2
export const OPS2_BUILD_ENABLED: boolean = raw === 'true' || raw === '1'

/** Whether the redesigned UI is active for this session. Today this is only the build flag; a runtime per-user check will be added after approval. */
export function isOps2Active(): boolean {
  return OPS2_BUILD_ENABLED
}
