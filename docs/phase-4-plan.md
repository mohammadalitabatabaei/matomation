# Phase 4 Scope – Analytics & Guardrails

## Objectives
- Deliver full-fidelity analytics dashboards (campaign, journey, funnels, cohorts) with APIs feeding the UI.
- Tighten platform guardrails: RBAC-aware actions, audit trails, STO decision logging, control lift reporting.
- Provide export/reporting endpoints and BI-friendly schemas.

## Workstreams
1. **Analytics API Layer**
   - `/analytics/campaigns/:id/summary` (enhanced), `/analytics/journeys/:id/live`, `/analytics/funnels`, `/analytics/cohorts`.
   - Precompute aggregates via background jobs; add Prisma views or materialized tables for retention/cohort metrics.
   - STO decision log endpoint `/analytics/sto` returning slot vs baseline data.
2. **Frontend Dashboards**
   - Campaign dashboard: delivery chart, control lift, STO impact.
   - Journey live view: node metrics, exit reasons, trip timeline.
   - Funnel builder UI with stage configuration + charts (conversion %, drop-offs, time to convert).
   - Cohort heatmap component for retention/GMV.
3. **Guardrails & Observability**
   - RBAC middleware stub enforcing roles on publish/trigger operations.
   - Audit log entries for key campaign/journey state changes and analytics exports.
   - STO/guardrail skip reasons surfaced in UI logs.
4. **Testing & Docs**
   - Unit tests for analytics calculators, STO logs, RBAC guards.
   - Integration tests for funnel/cohort endpoints with seeded data.
   - Documentation covering analytics schema, dashboards, and guardrail behaviour.

## Risks & Mitigations
- Analytics queries might require heavy aggregation → use indexed tables and limit default time ranges.
- RBAC placeholder must not block current workflows; provide feature flag for enforcement.
- STO uplift accuracy depends on data volume; keep mock uplift for now but log baseline vs actual for future calibration.
