/**
 * Claude limit-reset grants ("Réinitialisation de la limite" in claude.ai).
 *
 * Anthropic returns them in the `cedar_ember` block of /api/oauth/usage, only
 * when the request asks for it (`?cedar_ember=1`) and identifies as Claude Code;
 * other clients get `eligible: false, ineligible_reason: "surface"`.
 * Read-only: claiming a grant is a separate POST that CCS never sends.
 */

export interface ClaudeResetGrant {
  id: string;
  label: string;
  resetsTotal: number;
  resetsLeft: number;
  startsAt?: string;
  endsAt?: string;
  /** Windows a claim clears, e.g. five_hour, seven_day. */
  clears: string[];
  usableNow: boolean;
  paused: boolean;
  /** Whether a claim gives back the scoped usage counted against the weekly limit. */
  givesBackWeekly: boolean;
  type?: string;
  unavailableReason?: string;
}

export interface ClaudeResetGrants {
  eligible: boolean;
  ineligibleReason?: string;
  cooldownUntil?: string;
  grants: ClaudeResetGrant[];
}

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function date(value: unknown): string | undefined {
  const raw = text(value);
  if (!raw) return undefined;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
}

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function grant(value: unknown): ClaudeResetGrant | null {
  const raw = object(value);
  if (!raw) return null;
  const id = text(raw.id);
  const resetsLeft = count(raw.resets_left);
  if (!id || resetsLeft === undefined) return null;
  return {
    id,
    label: text(raw.label) ?? id,
    resetsTotal: Math.max(count(raw.resets_total) ?? resetsLeft, resetsLeft),
    resetsLeft,
    startsAt: date(raw.starts_at),
    endsAt: date(raw.ends_at),
    clears: Array.isArray(raw.clears)
      ? raw.clears.filter((item): item is string => typeof item === 'string')
      : [],
    usableNow: raw.usable_now === true,
    paused: raw.paused === true,
    givesBackWeekly: raw.gives_back_weekly === true,
    type: text(raw.type),
    unavailableReason: text(raw.unavailable_reason),
  };
}

export function claudeResetGrants(payload: Record<string, unknown>): ClaudeResetGrants | undefined {
  const raw = object(payload.cedar_ember);
  if (!raw || typeof raw.eligible !== 'boolean') return undefined;
  return {
    eligible: raw.eligible,
    ineligibleReason: text(raw.ineligible_reason),
    cooldownUntil: date(raw.cooldown_until),
    grants: Array.isArray(raw.grants)
      ? raw.grants.map(grant).filter((item): item is ClaudeResetGrant => item !== null)
      : [],
  };
}
