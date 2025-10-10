# Phase 3 Scope – Journey Execution & Analytics

## Objectives
- Turn the journey canvas into an executable system with trip lifecycle, STO/cap enforcement, webhook retries, and control groups.
- Deliver analytics parity: real-time journey live view, path drop-offs, funnels, and cohorts for retention.
- Harden guardrails and observability: audit trails, RBAC hooks, STO decision logs, and exit reasons surfaced end-to-end.

## Major Workstreams

### 1. Journey Orchestration Engine
- Persist journey versions and publish states (`journey_versions`, `journey_runs`).
- Segment entry triggers: segment membership, event ingestion, API trigger.
- Trip lifecycle: run queue `pma:journey`, step processor, node handlers (triggers, waits, conditions, actions, A/B split, webhook with HMAC+retry).
- Guardrails: STO integration, frequency caps, DND, control group per journey, per-node min gap.
- Logging: `journey_node_visits`, `journey_logs`, `journey_metrics` with exit reasons and durations.

### 2. Analytics Layer
- Journey live endpoint: active trips, drop-offs, wait times, exit breakdown, active nodes.
- Campaign & journey dashboards: combine send metrics with trip stats (control lift, STO impact).
- Funnels API: stage definitions referencing events/segments, output conversion %, avg time, drop-off.
- Cohort API: weekly/monthly cohorts for retention/GMV with segmentation filters.
- Data aggregation jobs (nightly) writing to reporting tables/materialized views.

### 3. Frontend Enhancements
- Journey live side panel: real-time metrics, node badges, exit reasons.
- Analytics screens for funnels & cohorts with charts/tables and comparison toggles.
- Campaign dashboard integration of summary endpoint & control lift visualization.

### 4. Platform & Guardrails
- Audit log entries on journey publish, pause, edit, control toggles.
- RBAC hooks placeholder (middleware) enforcing Editor/Publisher roles.
- STO decision log API for debuggability; update queue worker to persist.

## Deliverables
- Engine implementation with BullMQ workers and Prisma models.
- REST APIs: `/journeys/:id/live`, `/journeys/:id/stats`, `/analytics/funnels`, `/analytics/cohorts`, `/sto/decisions`.
- Frontend components for live view & analytics dashboards.
- Vitest coverage for engine, worker, analytics calculations plus load-test scripts skeleton.
- Documentation: runbook for journey engine, analytics data model, Phase 3 summary.

## Dependencies & Risks
- Requires reliable event ingestion & segment materialization; interim mock fallback may be needed.
- STO algorithm remains heuristic until engagement history is available; ensure logs capture baseline vs STO for future tuning.
- Reporting queries may demand indexing and potential warehouse integration (flagged for Phase 4 scale).
