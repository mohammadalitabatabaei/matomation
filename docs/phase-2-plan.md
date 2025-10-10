# Phase 2 Scope – One-time Campaign Execution

## Goals
- Turn `/campaigns/one-time` into a fully functioning workflow: persist campaigns, expand them into user-level sends, and log delivery/skip reasons.
- Honour guardrails (frequency caps, DND, control groups) and prepare for future STO uplift logic.
- Provide REST endpoints for creation, listing, preview/forecast, and retrieval of execution logs.
- Surface the flow in the web client with a wizard UI and delivery preview.

## Architecture
### Services
- **CampaignPlanner**: expands a campaign definition into user-level send plans. Supports dry-run (forecast) and commit modes; applies control group sampling, DND shifting, STO slot selection (stub), and frequency caps.
- **FrequencyCapService**: reads existing `CampaignSend` rows scoped by `scope`/`channel`, day/week/month windows, and min gap minutes.
- **DndService**: merges global campaign DND with per-user channel DND; provides helpers to test and shift timestamps to permissible windows.
- **StoService (stub)**: placeholder scoring that returns baseline schedule and logs metadata for future uplift comparison.

### Data Flow
1. API validates payload and calls `CampaignPlanner.plan` (commit=false) to obtain preview metrics; UI uses this for delivery forecast chart.
2. On publish, API persists `Campaign`, runs `CampaignPlanner.commit` to insert `CampaignSend` rows, and enqueues `campaign:dispatch` jobs per planned send.
3. Worker (`worker.ts`) dequeues jobs, re-checks DND/frequency cap, dispatches via channel provider, and updates status/log entries.
4. Analytics endpoints (`/analytics/campaigns`) aggregate `CampaignSend` to show sent/failed/skipped counts, STO lift placeholder, etc.

### Queue & Scheduling
- Queue name: `pma:campaign` (BullMQ). Job payload `{ sendId }`.
- A lightweight scheduler (cron or interval) scans for campaigns still in `SCHEDULED` without planned sends; for Phase 2 we trigger immediately upon creation while keeping helper `scanPendingCampaigns` for future recurrence.

### Frontend
- React Router layout with navigation between Journey Builder and new `CampaignBuilder` wizard.
- Wizard steps: Audience → Content → Schedule → STO & DND → Frequency Cap → Control Group → Review.
- Preview drawer pulls `/campaigns/forecast` results to display summary: total users, scheduled vs skipped, per-day distribution, guardrail counts.

### Testing
- Unit tests for `FrequencyCapService`, `DndService`, and `CampaignPlanner` dry-run (using Vitest against Prisma test client with sqlite in-memory).
- Integration test to simulate a one-time campaign commit and assert `CampaignSend` rows + skip reasons.

## Open Questions
- STO algorithm placeholder until engagement history exists.
- Segment DSL compilation is still stubbed; Phase 2 assumes `Segment` definitions mapped to stored SQL or fallback to `ALL`.

