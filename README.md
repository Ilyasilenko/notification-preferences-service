# Notification Preferences Service

A single source of truth for which notifications a user may receive, on which
channels. Other modules ask it one question — *can I send this?* — and it answers
`allow` / `deny` with a reason, taking into account the user's choices, the
platform defaults, org-level policies, and quiet hours.

TypeScript · Node.js · PostgreSQL · Express.

## Run it

```bash
# 1. Postgres (docker), or point DATABASE_URL at your own
docker compose up -d --wait db

# 2. install + migrate + start
npm install
export DATABASE_URL=postgres://app:app@localhost:5432/notifications
npm run migrate      # creates tables + seeds defaults and one example policy
npm run dev          # http://localhost:3000  (also runs migrate on boot)
```

Quick check:

```bash
# new user -> default preferences
curl localhost:3000/users/u1/preferences

# user turns marketing email off
curl -X POST localhost:3000/users/u1/preferences \
  -H 'content-type: application/json' \
  -d '{"changes":[{"type":"marketing_email","channel":"email","enabled":false}]}'

# can we send? (EU marketing SMS is blocked by a seeded global policy)
curl -X POST localhost:3000/evaluate -H 'content-type: application/json' -d '{
  "userId":"u1","notificationType":"marketing_sms","channel":"sms",
  "region":"EU","datetime":"2026-05-21T21:30:00Z"
}'
# -> {"decision":"deny","reason":"blocked_by_global_policy"}
```

## Run the tests

```bash
npm run test:domain      # the business rules, pure, no database
DATABASE_URL=postgres://app:app@localhost:5432/notifications npm test   # + API/DB integration
```

The domain suite covers all five scenarios from the brief (defaults, user
overrides, quiet hours, global policies, idempotency) without touching a
database. The integration suite runs the same behaviours over real HTTP +
PostgreSQL; it skips automatically if `DATABASE_URL` is unset.

## API

| Method | Path | Purpose |
|---|---|---|
| `GET`  | `/users/:id/preferences` | effective preferences (defaults + the user's overrides) + quiet hours |
| `POST` | `/users/:id/preferences` | change preferences and/or quiet hours (idempotent) |
| `POST` | `/evaluate` | decide whether a notification may be sent |

`POST /users/:id/preferences` body (both fields optional):

```json
{
  "changes": [{ "type": "marketing_email", "channel": "email", "enabled": false }],
  "quietHours": { "start": "22:00", "end": "08:00", "timezone": "Europe/Moscow" }
}
```

`POST /evaluate` → `{ "decision": "allow" | "deny", "reason": "..." }`. Reasons:
`allowed`, `blocked_by_global_policy`, `disabled_by_user`, `disabled_by_default`,
`no_preference_configured`, `quiet_hours`.

## Architecture and key decisions

The code is layered so the rules don't depend on the plumbing. Dependencies
point inward only:

```
api (Express, zod)  ->  app (use-cases, logging)  ->  domain (pure rules)
                                  \-> infrastructure (pg repositories)
```

- **`src/domain` is pure** — no DB, no HTTP, no clock of its own. The heart is
  `evaluate(input, context)`: given the request and a preloaded context, it
  returns the decision. That's why all five scenarios are plain unit tests with
  no fixtures or mocks. The app layer loads the context from Postgres and hands
  it in.

- **Decision precedence is the business rule**, encoded in one place
  (`domain/evaluate.ts`), most authoritative first:
  1. **Global policy.** An org-level deny (e.g. "no marketing SMS in the EU")
     overrides any user choice — a user can't opt back into something
     compliance forbids.
  2. **On/off preference.** A user override beats the default. A pair nobody
     configured is denied conservatively.
  3. **Quiet hours.** Applied only to non-transactional categories, so receipts
     and 2FA still go out at night while marketing is held.

  Each branch returns its own `reason`, so a caller (and the logs) can see why.

- **Idempotency comes from modelling changes as declarative state.** A change is
  an UPSERT to a target value, not an increment or an append. Disabling
  `marketing_email` twice converges to one row in the same state — verified in
  the integration test (asserts a single row after two identical POSTs).

- **Quiet hours are timezone-correct.** They're stored as minutes-from-midnight
  plus an IANA timezone; the check converts the evaluation instant into the
  user's zone with luxon (so DST is the library's problem) and handles windows
  that wrap past midnight (22:00–08:00 means `start > end`).

- **Typed domain.** `NotificationType` / `Channel` are `as const` unions, and the
  request validators (zod) are built from the same tuples, so the wire contract
  and the types can't drift. A type's category (which drives quiet-hours
  behaviour) is data in one table, not a string-prefix check.

- **Data model** (`migrations/001_init.sql`): `notification_defaults`,
  `user_preferences` (PK `user_id,type,channel`), `user_quiet_hours` (one per
  user), `global_policies` (NULL column = wildcard). A new user needs no row —
  absence of an override means defaults apply.

- **Observability.** Key events are logged as structured JSON: `preference.changed`,
  `quiet_hours.changed`, and every `notification.evaluated` with its decision and
  reason. `src/app/logger.ts` notes exactly where the metric counters
  (`evaluations_total{decision,reason}`, etc.) would be incremented.

## What I'd add to take this to production

- **Migrations as a deploy step**, not on boot, with a real tool (node-pg-migrate
  / Flyway) and down-migrations. The boot-time runner here is for convenience.
- **AuthN/AuthZ** — who may read/change whose preferences (service tokens for
  module-to-module calls, user identity for self-service).
- **An audit trail / outbox** for preference changes, so other systems can react
  and so changes are reconstructable. Pairs naturally with the idempotency model.
- **Optional idempotency keys** on the change endpoint for at-least-once callers
  that want a dedup guarantee beyond declarative convergence.
- **Caching** of defaults and policies (read-mostly, low-cardinality) with
  invalidation on change, plus a **batch `/evaluate`** so a sender can resolve
  many recipients in one call.
- **Richer policies** — priority, effective-from/to windows, allow-overrides — if
  the org rules grow beyond simple denies.
- **Metrics + tracing** wired at the sites flagged in the logger, and rate
  limiting on the public endpoints.
