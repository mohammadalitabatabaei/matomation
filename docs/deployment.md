# Deployment Guide

## Prerequisites
- Docker and Docker Compose installed (v2+ recommended).
- `.env` file derived from `.env.example` with production secrets.
- Access to container registry (if pushing images).

## Local Docker Stack
```bash
# build images and start stack
docker compose up --build

# follow logs
docker compose logs -f api web

# seed sample data
docker compose exec api npm run seed
```

Services exposed:
- API: `http://localhost:3000`
- Web: `http://localhost:5173`
- Postgres: `localhost:5432`
- Redis: `localhost:6379`

## CI Build
GitHub Actions workflow `.github/workflows/docker.yml` builds API and web images on each push/PR. Adapt tags and add registry credentials to push images.

## Release Checklist
- [ ] Update `.env` with production secrets and service URLs.
- [ ] Run `npm run build` (web) and `npm --prefix server run build` (API).
- [ ] Run `npm --prefix server run test`.
- [ ] Build/push Docker images: `docker compose build` & `docker compose push`.
- [ ] Apply database migrations: `npm --prefix server run prisma:deploy`.
- [ ] Seed baseline data if needed: `npm --prefix server run seed`.
- [ ] Deploy stack (e.g., `docker compose up -d` on target host or via orchestrator).
- [ ] Verify health endpoints `GET /api/v1/health` and UI.

## Rollback Strategy
- Keep previous image tags to allow quick rollback.
- Revert database migrations using Prisma migration history if necessary.
- Use `docker compose down && docker compose up` with prior images.

## Notes
- For production, configure persistent volumes and secure secrets (e.g., use Docker secrets or env management).
- Consider reverse proxy (NGINX/Traefik) for TLS termination and header injection (RBAC headers).
- Monitoring/alerting setup covered in Phase 5 Step 3.
