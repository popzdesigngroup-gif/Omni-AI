.PHONY: db-up db-down test api web

db-up:
	docker compose up -d db

db-down:
	docker compose down

test:
	cd apps/api && uv run pytest -v
	cd apps/web && npm run typecheck && npm run build

api:
	cd apps/api && uv run uvicorn app.main:app --reload --port 8000

web:
	cd apps/web && npm run dev
