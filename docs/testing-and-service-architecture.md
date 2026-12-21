# Sportsbook Platform Developer Guide: Service Layer Architecture & Testing Workflow

This document outlines the standard architecture, implementation patterns, and testing commands for developers writing code, architecting a service layer, and verifying their changes.

---

## 1. Testing & Verification Commands

Sportsbook Platform is structured as a monorepo using `pnpm` and `Turborepo`. Execute these commands from the **root directory** of the project:

### 🧪 Running Tests
*   **Run all tests** across the `@repo/api` workspace:
    ```bash
    pnpm --filter @repo/api test
    ```
*   **Run a specific test file** (e.g., `casino.test.ts`):
    ```bash
    pnpm --filter @repo/api exec node --import tsx --test src/test/casino.test.ts
    ```
*   **Run tests matching a specific pattern or name**:
    ```bash
    pnpm --filter @repo/api exec node --import tsx --test src/test/casino.test.ts --test-name-pattern="Seamless Wallet"
    ```

### 🗄️ Database Operations (Prisma)
Before writing or running tests that depend on database alterations, execute:
*   **Generate Prisma Client** (must be run whenever schema changes):
    ```bash
    pnpm db:generate
    ```
*   **Create and run a new migration**:
    ```bash
    pnpm db:migrate
    ```
*   **Inspect local database data** (starts Prisma Studio UI):
    ```bash
    pnpm db:studio
    ```

### 🔍 Code Quality & Compilation
Always verify type-safety and formatting before committing or opening a PR:
*   **Typecheck all code** across all packages and apps:
    ```bash
    pnpm typecheck
    ```
*   **Typecheck only the API app**:
    ```bash
    pnpm --filter @repo/api typecheck
    ```
*   **Lint the entire codebase**:
    ```bash
    pnpm lint
    ```
*   **Rebuild packages and the API app**:
    ```bash
    pnpm build:api
    ```
*   **Rebuild Next.js frontend and shared code**:
    ```bash
    pnpm build:web
    ```

---

## 2. Bounded Contexts & Bounded Architecture

Every feature or bug fix must be implemented following a strict layered architecture pattern. Directly calling database queries (e.g. `prisma.user.findUnique`) inside a Fastify route handler or cross-importing services across strict domain bounds is strictly prohibited.

```
┌──────────────────────────────────────────────────────────────────┐
│                          Route Handler                           │
│     - Validates incoming parameters (Zod/Request validation)      │
│     - Authenticates & Authorizes requests (Middleware)           │
│     - Invokes the Service Layer & Catches exceptions             │
│     - Returns proper HTTP status codes via `@fastify/sensible`  │
└────────────────────────────────┬─────────────────────────────────┘
                                 │
                                 ▼
┌──────────────────────────────────────────────────────────────────┐
│                          Service Layer                           │
│     - Contains core Business Logic & Domain workflows            │
│     - Orchestrates transactions, external calls, and queues      │
│     - Emits events via BullMQ                                    │
│     - Throws typed custom exceptions (e.g., `ValidationError`)   │
└────────────────────────────────┬─────────────────────────────────┘
                                 │
                                 ▼
┌──────────────────────────────────────────────────────────────────┐
│                         Repository Layer                         │
│     - Direct database interface using Prisma Client              │
│     - Manages raw SQL locks (e.g. `FOR UPDATE` row locking)     │
│     - Translates raw schema columns to Domain/DTO records        │
└──────────────────────────────────────────────────────────────────┘
```

---

## 3. Step-by-Step Implementation Workflow

When building a new feature or extending a service, follow this checklist sequentially:

### Step 1: Database Schema Definition (Optional)
If your feature requires new tables, columns, or indexes, modify [schema.prisma](file:///run/media/termito/Mad%20Stalker/_What_that_again/_workspace/sportsbook-platform/packages/db/prisma/schema.prisma):
1. Add new models or fields. Remember: **Index all foreign keys** used in `WHERE` clauses, and **always use soft deletes** (`deletedAt` or `status: VOID`) instead of deleting records.
2. Run database migration to sync local PostgreSQL:
   ```bash
   pnpm db:migrate
   ```
3. Regenerate types:
   ```bash
   pnpm db:generate
   ```

### Step 2: Implement Zod Validation & Shared Types
Any schemas or types used by both frontend (`apps/web`) and backend (`apps/api`) must be created in the `packages/shared` package.
1. Place schemas in `packages/shared/src/schemas/`.
2. Define custom domain-specific exception types in `packages/shared/src/errors/` if required.
3. Rebuild the shared package so it is available to the rest of the monorepo:
   ```bash
   pnpm --filter @repo/shared build
   ```

### Step 3: Implement the Repository Layer
Create or update files in `apps/api/src/repositories/` (naming convention: `[feature].repository.ts`):
- Inject `prisma` from `@repo/db`.
- Write dedicated queries using Prisma client query builders.
- **Example**:
  ```typescript
  import { prisma, User } from "@repo/db";

  export class UserRepository {
    async findById(id: string): Promise<User | null> {
      return prisma.user.findUnique({ where: { id } });
    }
  }
  ```

### Step 4: Implement the Service Layer
Create or update files in `apps/api/src/services/` (naming convention: `[feature].service.ts`):
- Owns all functional rules, constraints, calculation logic (such as taxes), and transactional code.
- Instantiates repository dependencies via the constructor.
- Must execute any financial or balance modifications within a database transaction block (`$transaction`).
- **Example**:
  ```typescript
  import { UserRepository } from "../repositories/user.repository.js";
  import { NotFoundError } from "@repo/shared";

  export class UserService {
    private userRepository: UserRepository;

    constructor() {
      this.userRepository = new UserRepository();
    }

    async getUserDetails(userId: string) {
      const user = await this.userRepository.findById(userId);
      if (!user) {
        throw new NotFoundError(`User with ID ${userId} not found`);
      }
      return user;
    }
  }
  ```

### Step 5: Implement Route Handlers (Fastify Routes)
Register endpoints in `apps/api/src/routes/`:
- Instantiate services inside the routes function.
- Parse and validate inputs using your Zod schemas.
- Protect endpoints using middlewares like `requirePlayerAuth` where necessary.
- Trap errors and map them to HTTP responses using `@fastify/sensible`.
- **Example**:
  ```typescript
  import { FastifyInstance, FastifyPluginAsync } from "fastify";
  import { UserService } from "../services/user.service.js";
  import { requirePlayerAuth } from "../middleware/auth-guard.js";

  export const userRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
    const userService = new UserService();

    fastify.get("/me", { preHandler: [requirePlayerAuth] }, async (request, reply) => {
      try {
        const userId = request.user!.userId;
        const details = await userService.getUserDetails(userId);
        return reply.status(200).send({ success: true, data: details });
      } catch (error: any) {
        fastify.log.error(error);
        if (error.statusCode) {
          return reply.status(error.statusCode).send({ success: false, error: error.message });
        }
        return reply.status(500).send({ success: false, error: "Internal Server Error" });
      }
    });
  };
  ```

---

## 4. Writing & Running Tests

Sportsbook Platform uses Node.js's built-in native runner (`node:test`) and assertion library (`node:assert`) coupled with `tsx` to compile files on the fly. 

### Writing the Test File
All tests must reside in `apps/api/src/test/` and end in `.test.ts`.

#### Design Rules for Test Files:
1. **Clean state sandbox**: Seed required metadata programmatically at the start of tests, using random prefixes/suffixes (e.g. `casino_player_${rand}@sportsbook.example`) to avoid database record collisions.
2. **Explicit Database teardown**: Clean up any records created during test runs. Write an explicit helper function calling `prisma.model.deleteMany` inside the test and invoke it at the end.
3. **Assert strict values**: Use `assert.strictEqual` for strict matching, and `assert.ok` to test boolean validity or existence.

#### Basic Test Structure Template:
```typescript
import "dotenv/config";
import assert from "node:assert";
import test from "node:test";
import { prisma } from "@repo/db";
import { UserService } from "../services/user.service.js";

test("User Service Integration Tests", async (t) => {
  const userService = new UserService();
  
  const rand = Math.floor(Math.random() * 1000000).toString();
  const testEmail = `user_test_${rand}@sportsbook.example`;
  let createdUserId: string;

  // Cleanup helper runs at the end of the test suite
  const cleanup = async () => {
    if (!createdUserId) return;
    await prisma.user.deleteMany({ where: { id: createdUserId } });
  };

  await t.test("1. Create/Retrieve User Verification", async () => {
    const user = await prisma.user.create({
      data: {
        email: testEmail,
        phone: `0700${rand.substring(0, 6)}`,
        passwordHash: "dummyhash",
      }
    });
    createdUserId = user.id;

    const details = await userService.getUserDetails(createdUserId);
    assert.strictEqual(details.email, testEmail, "Retrieved email must match seeded email");
  });

  // Execute cleanup
  await cleanup();
});
```

### Steps to Run Tests on Local Machines:
1. **Prepare Environment**: Make sure your local `.env` database string matches your local test database, or configure a separate test database URL.
2. **Run All Tests**:
   ```bash
   pnpm --filter @repo/api test
   ```
3. **Watch or Run Single File**:
   Use `node --import tsx --test` via `pnpm exec` inside the workspace:
   ```bash
   pnpm --filter @repo/api exec node --import tsx --test src/test/auth-wallet.test.ts
   ```
