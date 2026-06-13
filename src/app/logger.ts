// Minimal structured logger. A real deployment would swap in pino and ship JSON
// to a collector; the point here is that key events (preference changes,
// allow/deny decisions) are logged as structured records, not concatenated
// strings, so they're queryable. Metric counters
// (evaluations_total{decision,reason}, preference_changes_total{...}) would be
// incremented next to the log sites in preferencesService.ts.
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
