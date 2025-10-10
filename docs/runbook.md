# PMA Runbook

## Contacts
- Product & Engineering Lead: _Fill in_
- On-call rotation: _Fill in_

## Services
- API service (`server`): Express app exposing `/api/v1/*` endpoints.
- Worker service: BullMQ workers (journey, campaign queues).
- Web client: Vite React app served via static host.
- Dependencies: Postgres 15, Redis 7.

## Deployment Steps
1. Ensure migrations are applied: `npm --prefix server run prisma:deploy`.
2. Seed defaults if needed: `npm --prefix server run seed` or `docker compose exec api npm run seed`.
3. Build images (`docker compose build`) and push to registry.
4. Deploy stack via Docker Compose or orchestrator; set `DATABASE_URL`, `REDIS_URL`, `PORT`, `LOG_LEVEL`, channel providers.
5. Verify `GET /api/v1/health` and UI landing page.

## Monitoring
- Metrics endpoint: `GET /api/v1/metrics` (Prometheus format) once wired in server entrypoint.
- Suggested dashboards: HTTP latency, queue job duration, guardrail skip counts.
- Recommended synthetic: GET health every minute, POST campaign preview, POST journey trigger.

## Alerting
- Trigger alerts on HTTP 5xx > 5% for 5 minutes, rising queue failures, DB connection failures, or guardrail spikes.

## Troubleshooting
- **API 500**: Check API logs (`docker compose logs api`), validate DB/Redis connectivity.
- **Worker issues**: Inspect `queue_job_duration_seconds` histogram and BullMQ dashboard.
- **Analytics empty**: Ensure events/users exist; run seed scripts.
- **Front-end build errors**: Install missing modules (e.g., `dagre`).

## Rollback
- Keep prior image tags and migrations snapshots.
- Revert to stable tag and redeploy (`docker compose pull && docker compose up -d`).
- Apply migration rollback if schema changes caused issues (Prisma migration history).

## Appendix
- `.env.example` lists required environment variables.
- `Makefile` includes local helper targets (install, dev, docker up, seed).
- `docs/deployment.md` expands on deployment and rollback.
