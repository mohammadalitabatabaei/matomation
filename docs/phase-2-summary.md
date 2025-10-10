# Phase 2 – One-time Campaign Execution

## Highlights
- **Campaign planner service** expands one-time campaigns into user-level sends respecting DND, control groups, STO (stub uplift), and frequency caps.
- **BullMQ dispatch worker** (`startCampaignWorker`) processes `pma:campaign` jobs, re-checks guardrails, and sends via channel providers (mock email/SMS) before marking send status.
- **REST additions**
  - `POST /api/v1/campaigns/one-time/preview` – dry-run delivery forecast.
  - `POST /api/v1/campaigns/one-time` – persist campaign and enqueue sends.
  - `GET /api/v1/campaigns/:id/sends` – paginated delivery log.
  - `GET /api/v1/campaigns/:id/summary` – aggregate metrics (sent/skipped/fail + STO lift).
- **Seed data** creates sample segments, templates, and users with timezone + reachability to experiment locally.
- **Frontend wizard** (`CampaignBuilder`) covers audience → content → schedule → STO/DND → frequency cap → control → review with live preview via the new API.

## Running the stack
```bash
# install new deps
npm install
npm --prefix server install

# seed sample data (needs DATABASE_URL)
npm --prefix server run prisma:generate
npm --prefix server run seed

# dev mode (API + Vite)
npm run dev
```

## Tests
```bash
npm --prefix server run test
```
Vitest tests cover DND logic, control bucket hashing, and preview planner guardrails.

## Next up (Phase 3)
- Introduce persistent scheduler sweep for triggered/recurring campaigns.
- Enrich planner with true STO scoring once engagement data exists.
- Wire analytics dashboards to new summary endpoints and real-time send streams.
