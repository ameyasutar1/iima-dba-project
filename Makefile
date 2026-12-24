# ShopSphere - common developer tasks. Requires Docker, uv and Node 22+.
PNPM := npx -y pnpm@12.30.1
API  := cd backend &&

.PHONY: help up down db-reset migrate seed api worker web dev test lint typecheck build check

help:            ## List targets
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-11s %s\n", $$1, $$2}'

up:              ## Start Postgres (pgmq) + Redis
	docker compose up -d db redis

down:            ## Stop local services
	docker compose down

db-reset: up     ## Drop, migrate and seed the local database
	docker compose exec -T db psql -U postgres -qc "drop database if exists shopsphere with (force)" -c "create database shopsphere"
	$(API) uv run --env-file .env python -m scripts.migrate --seed

migrate:         ## Apply pending migrations (local)
	$(API) uv run --env-file .env python -m scripts.migrate

seed:            ## Migrate + load demo data if empty (local)
	$(API) uv run --env-file .env python -m scripts.migrate --seed

api:             ## FastAPI on :8000 with reload
	$(API) uv run --env-file .env uvicorn app.main:app --reload --port 8000

worker:          ## Long-running queue worker
	$(API) uv run --env-file .env python -m app.jobs.worker

web:             ## Next.js on :3000 (proxies /svc/api to :8000)
	cd frontend && $(PNPM) dev

test:            ## Backend tests (needs `make up`)
	$(API) uv run pytest -q

lint:            ## Ruff
	$(API) uv run ruff check .

typecheck:       ## TypeScript
	cd frontend && $(PNPM) typecheck

build:           ## Next.js production build
	cd frontend && $(PNPM) build

check: lint test typecheck build  ## Everything CI runs
