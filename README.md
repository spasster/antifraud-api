# Antifraud API

REST-сервис антифрода для платёжной системы. Админ описывает правила на маленьком языке (`amount > 100000 AND currency = 'RUB'`), сервис прогоняет через них каждую транзакцию: сработало хоть одно правило — транзакция отклонена и помечена как фрод. По сохранённым транзакциям считается статистика: доля отказов, рискованные мерчанты, риск-профиль пользователя.

Решение второго (индивидуального) этапа олимпиады PROD 2026, бэкенд на Node.js. Писал один.

## Возможности

- **Пользователи и роли:** регистрация и вход по JWT (HS256, 1 час), роли `USER` и `ADMIN`, админ создаётся при старте из переменных окружения. Админ управляет пользователями, пользователь видит только себя и свои транзакции.
- **Правила антифрода:** CRUD, уникальное имя, приоритет, включение и выключение. Правила считаются по возрастанию `priority`.
- **DSL правил:** свой токенайзер, парсер в AST и вычислитель. Поддерживает сравнения, строки, `AND`/`OR` (у `AND` приоритет выше), `NOT` и скобки. `POST /fraud-rules/validate` возвращает нормализованное выражение или ошибки с машиночитаемым кодом, позицией и фрагментом рядом.
- **Проверка транзакций:** каждая транзакция прогоняется через все включённые правила, в ответе полный `ruleResults` в одном порядке. Если правило упало при вычислении, оно считается несработавшим, сервис отвечает без 5xx.
- **Батч:** `POST /transactions/batch`, ошибка в одном элементе не откатывает остальные.
- **Статистика:** обзор (GMV, доля отказов), временной ряд, срабатывания правил, топ рискованных мерчантов, риск-профиль пользователя с `lastSeenAt`.

## DSL

Поля: `amount`, `currency`, `merchantId`, `ipAddress`, `deviceId`, `user.age`, `user.region`.
Операторы: `>`, `>=`, `<`, `<=`, `=`, `!=`, логика `AND`, `OR`, `NOT`, скобки.

```text
amount > 50000 AND (currency != 'RUB' OR NOT user.region = 'RU-MOW')
```

| Код ошибки | Когда |
|---|---|
| `DSL_PARSE_ERROR` | синтаксис: ожидалось число, незакрытая скобка и т. п. В ответе `position` и `near` |
| `DSL_INVALID_FIELD` | неизвестное поле |
| `DSL_INVALID_OPERATOR` | оператор не подходит к типу, например `currency > 'RUB'` |

Противоречивые выражения (`amount > 10000 AND amount < 5000`) валидны, при вычислении просто дают `false`.

## API

Префикс `/api/v1`. Всё, кроме `ping`, `register` и `login`, требует заголовка `Authorization: Bearer <token>`.

| Группа | Эндпоинты |
|---|---|
| Health | `GET /ping` |
| Auth | `POST /auth/register`, `POST /auth/login` |
| Users | `GET/PUT /users/me`, `GET/POST /users`, `GET/PUT/DELETE /users/{id}` |
| Fraud rules (ADMIN) | `GET/POST /fraud-rules`, `POST /fraud-rules/validate`, `GET/PUT/DELETE /fraud-rules/{id}` |
| Transactions | `POST /transactions`, `POST /transactions/batch`, `GET /transactions`, `GET /transactions/{id}` |
| Stats | `GET /stats/overview`, `/stats/transactions/timeseries`, `/stats/rules/matches`, `/stats/merchants/risk`, `/stats/users/{id}/risk-profile` |

Ошибки валидации отдаются кодом 422 с `fieldErrors`, остальные ошибки в одном формате с `code`, `traceId` и `timestamp`.

## Стек

| Слой | Технологии |
|---|---|
| Backend | NestJS 11, TypeScript, class-validator, Passport JWT, bcrypt |
| Данные | PostgreSQL 16, TypeORM |
| Тесты | Jest + Supertest, 216 e2e-тестов |
| Запуск | Docker, Docker Compose |

## Быстрый старт

Нужны Docker и Docker Compose.

```bash
cp .env.example .env   # поменяй RANDOM_SECRET и пароль админа
docker compose up -d --build
curl http://localhost:8080/api/v1/ping
```

Войти админом (данные из `.env`):

```bash
curl -X POST http://localhost:8080/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"ChangeMe123"}'
```

Остановить: `docker compose down`, с удалением базы: `docker compose down -v`.

## Разработка и тесты

```bash
npm ci
docker compose -f docker-compose.dev.yml up -d   # только Postgres на localhost:5432
npm run start:dev
npm run test:e2e -- --runInBand                  # 7 наборов, 216 тестов
```

Для локального запуска в `.env` поставь `DB_HOST=localhost`. Подробно про тесты: [`tests/README.md`](tests/README.md).

## Структура

```text
src/
  auth/           регистрация, вход, JWT, guard'ы ролей
  users/          пользователи и пагинация
  fraud-rules/    CRUD правил и validate
  dsl/            tokenizer → parser (AST) → validator / evaluator
  transactions/   проверка транзакций, батч, фильтры
  stats/          агрегаты по транзакциям на SQL
  common/         единый формат ошибок, обновление lastSeenAt, проверка JSON
tests/            e2e-тесты по разделам API
```
