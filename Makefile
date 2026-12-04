# InfraPath. `make dev` starts API (SQLite) + web. On Windows without make: `npm run dev` at the repo root.
PY ?= api/.venv/bin/python
ifeq ($(OS),Windows_NT)
PY = api/.venv/Scripts/python
endif

.PHONY: setup dev api web seed fetch test e2e reset docker

setup:
	python -m venv api/.venv && $(PY) -m pip install -r api/requirements.txt
	cd web && npm install && npx playwright install chromium
	npm install

dev:
	npm run dev

api:
	cd api && ../$(PY) -m uvicorn app.main:app --port 8000 --reload

web:
	cd web && npm run dev

fetch:   ## re-download OSM geography (needs network; output is committed)
	$(PY) data/scripts/fetch_osm.py

seed:    ## rebuild data/seed from OSM + synthetic layer (seed=42)
	cd api && ../$(PY) -m app.seed.build

reset:
	curl -s -X POST http://localhost:8000/api/demo/reset

test:
	cd api && ../$(PY) -m pytest -q

e2e:
	cd web && npx playwright test

docker:
	docker compose up --build
