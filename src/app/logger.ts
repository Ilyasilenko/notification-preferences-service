/**
 * Minimal structured logger. Real deployments would swap in pino/winston and
 * ship JSON to a collector; the point here is that key events are logged as
 * structured records (not string concatenation), so they're queryable. The two
 * events the task asks for — preference changes and allow/deny decisions — go
 * through `log.event(...)`.
 */
type Fields = Record<string, unknown>;

function emit(level: 'info' | 'warn' | 'error', event: string, fields: Fields): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
}

export const log = {
  info: (event: string, fields: Fields = {}) => emit('info', event, fields),
  warn: (event: string, fields: Fields = {}) => emit('warn', event, fields),
  error: (event: string, fields: Fields = {}) => emit('error', event, fields),
};

/*
 * Where metrics would go (left as a note rather than a dependency):
 *   - counter  preference_changes_total{type,channel,enabled}
 *   - counter  evaluations_total{decision,reason}
 *   - histogram evaluate_duration_seconds
 * Increment them next to the two log.event sites in preferencesService.ts.
 */
