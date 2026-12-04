# InfraPath. `make dev` starts the backend (SQLite) + frontend. On Windows without make: `npm run dev` at the repo root.
PY ?= backend/.venv/bin/python
ifeq ($(OS),Windows_NT)
PY = backend/.venv/Scripts/python
endif

.PHONY: setup dev backend frontend seed fetch test e2e reset docker

setup:
	python -m venv backend/.venv && $(PY) -m pip install -r backend/requirements.lock
	cd frontend && npm install && npx playwright install chromium
	npm install

dev:
	npm run dev

backend:
	cd backend && ../$(PY) -m uvicorn app.main:app --port 8000 --reload

frontend:
	cd frontend && npm run dev

fetch:   ## re-download OSM geography (needs network; output is committed)
	$(PY) data/scripts/fetch_osm.py

seed:    ## rebuild data/seed from OSM + synthetic layer (seed=42)
	cd backend && ../$(PY) -m app.seed.build

reset:
	curl -s -X POST http://localhost:8000/api/demo/reset

test:
	cd backend && ../$(PY) -m pytest -q

e2e:
	cd frontend && npx playwright test

docker:
	docker compose up --build
