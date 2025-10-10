# Phase 4 Summary – Analytics & Guardrails

## Backend
- Added `StoDecision` model and logging service so campaign and journey STO choices are persisted.
- Introduced analytics services and endpoints for campaign summaries, journey live metrics, funnels, cohorts, and STO decision exports.
- Wrapped campaign/journey mutations with RBAC guards and audit logging to capture actor metadata.

## Frontend
- New `Analytics` section showing campaign metrics, journey live stats, funnels, cohorts, and recent STO decisions.
- API client extended with analytics helpers (`listCampaignAnalytics`, `runFunnel`, `runCohorts`, `listStoDecisions`).

## Testing
- Vitest suite covers DND, control grouping, planner guardrails, and analytics calculators (`npm --prefix server run test`).
- UI build attempted via `npm run build`; fails due to missing `dagre` ESM bundle (pre-existing issue).

## Next Steps
1. Populate analytics dashboards with real funnel definitions aligned with product metrics.
2. Wire BI exports / downloads for STO, funnel, cohort datasets.
3. Extend RBAC to integrate with actual auth provider and enforce per-entity permissions.
