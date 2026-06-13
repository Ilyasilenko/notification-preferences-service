import type { Channel, NotificationType } from './types.js';

export interface PreferenceKey {
  type: NotificationType;
  channel: Channel;
}

export interface Preference extends PreferenceKey {
  enabled: boolean;
}

export type PreferenceSource = 'user' | 'default';

export interface ResolvedPreference {
  enabled: boolean;
  source: PreferenceSource;
}

const sameKey = (a: PreferenceKey, b: PreferenceKey): boolean =>
  a.type === b.type && a.channel === b.channel;

/**
 * Effective on/off state for a (type, channel): a user override wins over the
 * default. `undefined` means neither a user override nor a default exists for
 * this key — the caller decides what to do with an unconfigured pair (the
 * evaluate() engine treats it as a conservative deny).
 */
export function resolveEnabled(
  key: PreferenceKey,
  userOverrides: Preference[],
  defaults: Preference[],
): ResolvedPreference | undefined {
  const override = userOverrides.find((p) => sameKey(p, key));
  if (override) return { enabled: override.enabled, source: 'user' };
  const def = defaults.find((p) => sameKey(p, key));
  if (def) return { enabled: def.enabled, source: 'default' };
  return undefined;
}

/**
 * The user-facing view of preferences: every default, with the user's override
 * applied on top. This is what `GET /users/:id/preferences` returns, so a new
 * user (no overrides) still sees the full default set.
 */
export function effectivePreferences(
  userOverrides: Preference[],
  defaults: Preference[],
): Array<Preference & { source: PreferenceSource }> {
  return defaults.map((def) => {
    const resolved = resolveEnabled(def, userOverrides, defaults)!;
    return { type: def.type, channel: def.channel, enabled: resolved.enabled, source: resolved.source };
  });
}
