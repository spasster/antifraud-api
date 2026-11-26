# E2E Tests

Comprehensive end-to-end test suite for the Fraud Detection API. Contains ~215 tests covering all API endpoints, validation rules, edge cases, and authorization scenarios.

## Prerequisites

Before running the tests, ensure you have:

- **PostgreSQL** running (via docker-compose or locally)
- **Node.js** (v18 or higher)
- **Environment variables** configured (see `.env` file)

### Starting the Database

```bash
# Using docker-compose
docker-compose -f docker-compose.dev.yml up -d

# Or manually start PostgreSQL
# Make sure it's running on the port specified in your environment variables
```

## Running Tests

### Run all e2e tests:
```bash
npm run test:e2e
```

### Run specific test file:
```bash
# Run auth tests only
npm run test:e2e -- auth.e2e-spec.ts

# Run user tests only
npm run test:e2e -- users.e2e-spec.ts

# Run transaction tests only
npm run test:e2e -- transactions.e2e-spec.ts
```

### Run tests matching a pattern:
```bash
# Run all tests with "fraud" in the name
npm run test:e2e -- --testNamePattern="fraud"

# Run specific describe block
npm run test:e2e -- --testNamePattern="POST /transactions"
```

### Run with coverage:
```bash
npm run test:e2e -- --coverage
```

### Run in watch mode:
```bash
npm run test:e2e -- --watch
```

### Run with verbose output:
```bash
npm run test:e2e -- --verbose
```

### Run tests in parallel (faster):
```bash
npm run test:e2e -- --maxWorkers=4
```

### Run tests sequentially (if parallel causes issues):
```bash
npm run test:e2e -- --runInBand
```

## Test Organization

### Test Files (215 total tests)

| File | Tests | Description |
|------|-------|-------------|
| `auth.e2e-spec.ts` | 20 | Authentication endpoints (ping, register, login) |
| `users.e2e-spec.ts` | 45 | User management (CRUD, permissions, roles) |
| `fraud-rules.e2e-spec.ts` | 30 | Fraud rule management (CRUD, validation, DSL) |
| `transactions.e2e-spec.ts` | 50 | Transaction operations (create, list, get) |
| `transactions-batch.e2e-spec.ts` | 20 | Batch transaction processing |
| `stats.e2e-spec.ts` | 35 | Statistics endpoints (overview, timeseries, risk) |
| `dsl-validation.e2e-spec.ts` | 15 | DSL expression validation and parsing |

### Helper Modules

- `helpers/test-utils.ts` - Utility functions for common test operations:
  - `createUserAndLogin()` - Create test users and get auth tokens
  - `createFraudRule()` - Create fraud rules for testing
  - `createTransaction()` - Create test transactions
  - `generateTransactionData()` - Generate valid transaction payloads
  - `sleep()` - Wait for database operations to complete

## Test Coverage

### What's Tested

#### 1. **Authentication & Authorization**
- User registration with validation
- Login with credentials
- Token-based authentication
- Role-based access control (ADMIN vs USER)
- Deactivated user handling

#### 2. **User Management**
- List users (pagination, sorting)
- Create users (ADMIN only)
- Get user profile (own/other)
- Update user profile (with role restrictions)
- Delete/deactivate users
- Field validation (email, password, age, etc.)

#### 3. **Fraud Rules**
- CRUD operations
- DSL expression validation
- Rule sorting (by priority)
- Rule enable/disable
- Duplicate name handling

#### 4. **Transactions**
- Create transactions (single)
- Fraud rule evaluation
- Rule result tracking (historical name/priority)
- Transaction filtering (status, date range, user)
- Pagination and sorting
- Field validation (amount, currency, timestamp)
- Future timestamp validation
- Deactivated user restrictions

#### 5. **Batch Transactions**
- Batch processing (1-500 items)
- Partial success handling (207 status)
- Error reporting per item
- lastSeenAt updates
- Independent item processing

#### 6. **Statistics**
- Overview statistics
- Time series data (hour/day/week grouping)
- Rule match statistics
- Merchant risk analysis
- User risk profiles
- Period validation (max 90 days, except week grouping)

#### 7. **DSL Validation**
- Syntax validation
- Field validation (amount, currency, user.age, etc.)
- Operator validation (>, >=, <, <=, =, !=)
- Logical operators (AND, OR, NOT)
- Nested expressions
- Error reporting (position, near)

### Edge Cases Covered

- **Validation**: All field constraints from OpenAPI spec
- **Authorization**: User vs Admin permissions
- **Null handling**: Optional vs required fields
- **Default values**: Timestamps, priorities, enabled flags
- **Sorting**: Multiple sort keys (priority + id)
- **Error codes**: 200, 201, 204, 207, 400, 401, 403, 404, 409, 422, 423
- **Rate limiting**: Batch size limits (500)
- **Period validation**: Date ranges, max periods
- **Historical data**: Rule names/priorities at transaction time

## Troubleshooting

### Tests failing due to database connection

Ensure PostgreSQL is running and environment variables are correct:

```bash
# Check if database is running
docker-compose -f docker-compose.dev.yml ps

# Check environment variables
cat .env
```

### Tests timing out

Increase timeout in jest config or for specific tests:

```bash
# Increase global timeout
npm run test:e2e -- --testTimeout=60000
```

### Database state issues

If tests are interfering with each other, run sequentially:

```bash
npm run test:e2e -- --runInBand
```

### Admin user doesn't exist

The tests automatically create admin users when needed. If you see auth errors, check that the default admin credentials in environment variables are correct.

## Writing New Tests

### Example Test Structure

```typescript
import { TestHelpers } from './helpers/test-utils';

describe('My Feature (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let userToken: string;

  beforeAll(async () => {
    // Setup test app
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }));
    await app.init();

    // Create test users
    const admin = await TestHelpers.createUserAndLogin(app, 'ADMIN');
    adminToken = admin.token;

    const user = await TestHelpers.createUserAndLogin(app, 'USER');
    userToken = user.token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('should do something', async () => {
    const response = await request(app.getHttpServer())
      .get('/some-endpoint')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);

    expect(response.body).toHaveProperty('someField');
  });
});
```

## CI/CD Integration

### GitHub Actions Example

```yaml
- name: Run E2E Tests
  run: |
    docker-compose -f docker-compose.dev.yml up -d
    npm run test:e2e -- --coverage
  env:
    DATABASE_URL: postgres://user:pass@localhost:5432/testdb
```

## Performance

- **Average test duration**: ~30s per file
- **Total suite duration**: ~3-4 minutes (sequential)
- **Parallel execution**: ~1-2 minutes (4 workers)

## Test Data Cleanup

Tests are designed to be isolated:
- Each test uses unique identifiers (timestamps, UUIDs)
- No manual cleanup needed between test runs
- Database can be reset between runs if needed

## Coverage Goals

Current coverage targets:
- **Statements**: > 80%
- **Branches**: > 75%
- **Functions**: > 80%
- **Lines**: > 80%

Run coverage report:
```bash
npm run test:e2e -- --coverage
```

View coverage:
```bash
open coverage-e2e/lcov-report/index.html
```

## Contact

For questions or issues with tests, refer to:
- OpenAPI specification: `tz/openapi.yml`
- FAQ: `tz/faq.md`
- Assignment details: `tz/assigniment.md`
