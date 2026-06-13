# Notification Preferences Service

Source of truth for whether a given notification may go to a user on a given
channel. Other modules call `/evaluate` and get back `allow` / `deny` with a
reason. It weighs the user's own settings, the platform defaults, org policies,
and quiet hours.

TypeScript, Node, PostgreSQL, Express.

## Running it

```bash
docker compose up -d --wait db      # or point DATABASE_URL at your own postgres
npm install
export DATABASE_URL=postgres://app:app@localhost:5432/notifications
npm run migrate                     # tables + seeded defaults and one example policy
npm run dev                         # http://localhost:3000
```

Poke at it:

```bash
curl localhost:3000/users/u1/preferences          # new user -> defaults

curl -X POST localhost:3000/users/u1/preferences \
  -H 'content-type: application/json' \
  -d '{"changes":[{"type":"marketing_email","channel":"email","enabled":false}]}'

curl -X POST localhost:3000/evaluate -H 'content-type: application/json' -d '{
  "userId":"u1","notificationType":"marketing_sms","channel":"sms",
  "region":"EU","datetime":"2026-05-21T21:30:00Z"
}'
# {"decision":"deny","reason":"blocked_by_global_policy"}
```

## Tests

```bash
npm run test:domain                 # rules + validation, no database
DATABASE_URL=... npm test           # everything, incl. the API against real postgres
```

The domain tests cover the five scenarios from the brief without a database (the
engine is pure). The integration tests run the same flows over HTTP + postgres
and skip themselves if `DATABASE_URL` isn't set.

## Endpoints

- `GET /users/:id/preferences` — effective prefs (defaults + the user's overrides) and quiet hours
- `POST /users/:id/preferences` — change prefs and/or quiet hours, idempotent
- `POST /evaluate` — `{userId, notificationType, channel, region, datetime}` → `{decision, reason}`

POST body for preferences (both fields optional):

```json
{
  "changes": [{ "type": "marketing_email", "channel": "email", "enabled": false }],
  "quietHours": { "start": "22:00", "end": "08:00", "timezone": "Europe/Moscow" }
}
```

Deny reasons you can get back: `blocked_by_global_policy`, `disabled_by_user`,
`disabled_by_default`, `no_preference_configured`, `quiet_hours`.

## How it's laid out, and why

The whole thing is built around keeping the rules away from the plumbing.

`src/domain` is pure: no DB, no HTTP, no clock of its own. The core is
`evaluate(input, context)`, which returns the decision from a context that's
already loaded. That's the reason the five scenarios are plain unit tests with
no mocks. The app layer reads the context out of postgres and hands it in.

The order the rules are checked in *is* the business logic, so it sits in one
function (`domain/evaluate.ts`):

1. Global policy. An org-level deny beats any user choice, because you can't let
   someone opt back into what compliance forbids.
2. On/off. A user setting beats the default; a pair nobody configured is denied.
3. Quiet hours, and only for marketing-type notifications, so a 2FA code or a
   receipt still goes out at night.

A few decisions worth calling out:

- **Idempotency** falls out of modelling a change as "set this to that" (an
  upsert to a target state), not a toggle or an append. Turning marketing email
  off twice ends as one row in the same state; there's a test asserting exactly
  one row after two identical POSTs. A multi-field update runs in one
  transaction so it's all-or-nothing.
- **Quiet hours** are stored as minutes-from-midnight plus an IANA timezone. At
  check time the instant is converted into the user's zone with luxon, and a
  window crossing midnight (22:00–08:00, start > end) is handled. The timezone
  is validated when it's written, so a typo fails the POST instead of a later
  evaluate.
- **Types**: `notificationType` and `channel` are `as const` unions, and the zod
  validators are built from the same arrays, so the request shape can't drift
  from the types.

Four tables (`migrations/001_init.sql`): defaults, user overrides, one
quiet-hours row per user, and global policies (a NULL column means "any"). A new
user needs no row anywhere; no override just means defaults apply.

Key events are logged as structured JSON: preference changes, and every evaluate
with its decision and reason. `logger.ts` marks where the metric counters would
go.

## If I took this further

- Migrations as a real deploy step with a proper tool and down-migrations, not on boot.
- Auth: who may read or change whose preferences.
- An audit log / outbox for changes, so other systems can react and the history is reconstructable.
- Cache defaults and policies (they barely change), and add a batch evaluate so a sender can resolve a whole recipient list in one call.
- Richer policies if the org rules need it: priorities, effective-from dates, allow-overrides.
- Real metrics and tracing at the spots flagged in the logger, plus rate limiting on the public endpoints.
