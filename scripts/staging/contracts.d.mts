export interface TargetConfig {
  staging_ref: string
  staging_origin: string
  production_refs?: string[]
  production_origins: string[]
  owner_confirmed_distinct: boolean
}
export interface StagingTarget {
  ref: string
  origin: string
  supabase: string
}
export function validateTarget(config: TargetConfig): StagingTarget
export function validateDatabase(raw: string, target: StagingTarget): true
export function compareInventory<T extends { version: string }>(
  local: T[],
  applied: { version: string }[] | null,
): (T & { status: string })[]
