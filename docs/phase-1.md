# Phase 1 Deliverable – Platform Foundations

This milestone establishes the baseline structure for PMA across the API, data layer, and web client so later phases (campaign execution, orchestration engine, analytics) can build on stable contracts.

## Backend (`server/`)
- **Express + TypeScript service** with shared middleware (`helmet`, CORS, pino logging) and modular routing mounted at `/api/v1`.
- **Environment contract** via `src/env.ts` (dotenv + zod validation) and structured logging with Pino (`src/logger.ts`).
- **Foundational routes**: health, segments, templates, one-time campaigns, journeys (CRUD + live metrics + trigger stub), analytics placeholders, delivery/opt-out webhooks.
- **Shared error handling** through `src/middleware/error-handler.ts` to normalise zod and server errors.
- **Prisma data model** covering core domain primitives (users, channel preferences, events, segments, templates, campaigns, journeys, trips, logs, audit). Seed script (`prisma/seed.ts`) and reusable Prisma singleton.
- **Worker/engine stubs** kept intentionally minimal – they surface TODOs for subsequent phases without breaking the build pipeline.

### Run commands
```bash
# API dev server (from repo root)
npm run dev:server

# Generate Prisma client / apply migrations
npm --prefix server run prisma:generate
npm --prefix server run prisma:deploy   # once migrations are created
npm --prefix server run seed            # optional sample data
```

## Frontend (`src/`)
- Retained Vite + ReactFlow canvas but rewired API bindings through a single typed client (`src/lib/api.ts`) that uses shared contracts.
- Journey editor now handles server-generated IDs, trigger workflow, and consumes new log format.
- Vite config exposes alias `@pma/contracts` to share types with the backend.

### Run commands
```bash
npm run dev:web   # Vite dev server
npm run dev       # full stack (api + web) once server dependencies are installed
```

## Shared Assets
- New `shared/contracts.ts` contains canonical TypeScript contracts for journeys, campaigns, and analytics.
- Root `tsconfig`/`vite.config`/`server/tsconfig` updated with path aliases so both runtimes import the same types.

## Tooling & CI
- Root scripts for linting and type-checking (`npm run lint`, `npm run typecheck`).
- GitHub Actions workflow `.github/workflows/ci.yml` installs web + server dependencies, lints, type-checks, and compiles the API.

## Next Steps (Phase 2 preview)
1. Flesh out execution engine + worker to consume Prisma models and enqueue STO/cap evaluations.
2. Implement segment DSL compiler into SQL + membership API.
3. Build One-time campaign scheduling loop (timezone, DND, frequency cap evaluation) backed by Redis queues.
4. Expand analytics endpoints to read from aggregated materialized views when events/campaign sends flow in.
