# Antifraud API

REST service that checks payment transactions against fraud rules. An admin writes rules in a small expression language (`amount > 100000 AND currency = 'RUB'`). Every transaction runs through all enabled rules, and if any rule matches, the transaction is rejected and marked as fraud. Saved transactions feed statistics: rejection rate, risky merchants, per-user risk profile.

This is my solution for the second (individual) stage of the PROD 2026 olympiad, backend track on Node.js. I wrote it alone. Result of the stage: 65/100.

## Features

- **Users and roles:** registration and login with JWT (HS256, 1 hour), roles `USER` and `ADMIN`. The admin account is created at startup from environment variables. An admin manages users, a user sees only themselves and their own transactions.
- **Fraud rules:** CRUD, unique name, priority, enable and disable. Rules are evaluated in ascending `priority` order.
- **Rule DSL:** custom tokenizer, parser (AST), validator and evaluator. Supports comparisons, strings, `AND` / `OR` (`AND` binds tighter), `NOT` and parentheses. `POST /fraud-rules/validate` returns the normalized expression or errors with a machine-readable code, position and nearby fragment.
- **Transaction checks:** each transaction goes through all enabled rules. The response contains the full `ruleResults` list in evaluation order. A rule that fails during evaluation counts as not matched, and the service does not return 5xx.
- **Batch:** `POST /transactions/batch`. An error in one item does not roll back the others.
- **Statistics:** overview (GMV, rejection rate), time series, rule matches, top risky merchants, user risk profile with `lastSeenAt`.

## DSL

Fields: `amount`, `currency`, `merchantId`, `ipAddress`, `deviceId`, `user.age`, `user.region`.
Operators: `>`, `>=`, `<`, `<=`, `=`, `!=`, logic `AND`, `OR`, `NOT`, parentheses.

```text
amount > 50000 AND (currency != 'RUB' OR NOT user.region = 'RU-MOW')
```

| Error code | When |
|---|---|
| `DSL_PARSE_ERROR` | Syntax: a number expected, an unclosed parenthesis, etc. The response includes `position` and `near` |
| `DSL_INVALID_FIELD` | Unknown field |
| `DSL_INVALID_OPERATOR` | Operator does not fit the field type, for example `currency > 'RUB'` |

Contradictory expressions (`amount > 10000 AND amount < 5000`) are valid. They evaluate to `false`.

## API

Prefix `/api/v1`. All endpoints except `ping`, `register` and `login` require the header `Authorization: Bearer <token>`. 25 HTTP methods in total.

| Group | Endpoints |
|---|---|
| Health | `GET /ping` |
| Auth | `POST /auth/register`, `POST /auth/login` |
| Users | `GET/PUT /users/me`, `GET/POST /users`, `GET/PUT/DELETE /users/{id}` |
| Fraud rules (ADMIN) | `GET/POST /fraud-rules`, `POST /fraud-rules/validate`, `GET/PUT/DELETE /fraud-rules/{id}` |
| Transactions | `POST /transactions`, `POST /transactions/batch`, `GET /transactions`, `GET /transactions/{id}` |
| Stats | `GET /stats/overview`, `/stats/transactions/timeseries`, `/stats/rules/matches`, `/stats/merchants/risk`, `/stats/users/{id}/risk-profile` |

Validation errors return 422 with `fieldErrors`. Other errors share one format with `code`, `traceId` and `timestamp`.

## Tech stack

| Layer | Technologies |
|---|---|
| Backend | NestJS 11, TypeScript, class-validator, Passport JWT, bcrypt |
| Data | PostgreSQL 16, TypeORM |
| Tests | Jest + Supertest, 216 e2e tests |
| Run | Docker, Docker Compose |

## Getting started

Requires Docker and Docker Compose.

```bash
cp .env.example .env   # change RANDOM_SECRET and the admin password
docker compose up -d --build
curl http://localhost:8080/api/v1/ping
```

Log in as admin (credentials from `.env`):

```bash
curl -X POST http://localhost:8080/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"ChangeMe123"}'
```

Stop: `docker compose down`. Stop and delete the database: `docker compose down -v`.

## Development and tests

```bash
npm ci
docker compose -f docker-compose.dev.yml up -d   # Postgres only, localhost:5432
npm run start:dev
npm run test:e2e -- --runInBand                  # 7 suites, 216 tests
```

For a local run set `DB_HOST=localhost` in `.env`. More about the tests: [`tests/README.md`](tests/README.md).

## Project structure

```text
src/
  auth/           registration, login, JWT, role guards
  users/          users and pagination
  fraud-rules/    rule CRUD and validate
  dsl/            tokenizer -> parser (AST) -> validator / evaluator
  transactions/   transaction checks, batch, filters
  stats/          SQL aggregates over transactions
  common/         unified error format, lastSeenAt update, JSON check
tests/            e2e tests per API area
```
