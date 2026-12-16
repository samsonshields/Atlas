.PHONY: doctor install dev check test contracts contracts-check

doctor:
	uv --version
	uv python find 3.12
	node --version
	npm --version
	docker compose version

install:
	uv sync --locked
	npm --prefix web ci
	npm --prefix contracts ci

dev:
	node --env-file-if-exists=.env infra/dev.mjs

check: contracts-check build
	.venv/bin/ruff check api ingest tests contracts/generate.py infra/smoke.py
	.venv/bin/mypy api ingest tests contracts/generate.py infra/smoke.py
	npm --prefix web run lint
	npm --prefix web run typecheck

.PHONY: build
build:
	npm --prefix web run build

test:
	.venv/bin/pytest -q
	npm --prefix web test

contracts:
	PYTHONPATH=api .venv/bin/python contracts/generate.py

contracts-check:
	PYTHONPATH=api .venv/bin/python contracts/generate.py --check

.PHONY: db migrate seed integration
db: .env.atlas-db
	docker compose -f infra/compose.yaml up -d --wait db

.env.atlas-db:
	umask 077 && .venv/bin/python -c 'import secrets; open(".env.atlas-db", "x").write(secrets.token_hex(32))'

migrate: db
	PYTHONPATH=api .venv/bin/python -m atlas.db migrate

seed: migrate
	PYTHONPATH=api .venv/bin/python -m atlas.db seed

integration: db
	ATLAS_INTEGRATION=1 .venv/bin/pytest -q tests/integration

.PHONY: e2e ci
e2e: seed build
	ATLAS_ACCEPTANCE=1 npm --prefix web run e2e

ci: check test integration e2e

.PHONY: import
export INPUT DRY_RUN
import:
	.venv/bin/python -m ingest

.PHONY: bench
bench: seed
	npm --prefix web run build -- --manifest
	web/node_modules/.bin/biome lint tests/bench/*.cjs
	web/node_modules/.bin/playwright test -c tests/bench/playwright.config.cjs

RC = docker compose -f infra/release.yaml
.PHONY: rc-build rc-init rc-up rc-check rc-stop
rc-build:
	sh infra/prepare.sh
	$(RC) build app

rc-init:
	$(RC) up -d --wait db
	$(RC) run --rm operator migrate
	$(RC) run --rm operator seed
	$(RC) exec -T db psql -v ON_ERROR_STOP=1 -U atlas -d atlas -c 'GRANT SELECT ON country, release, active_release, source, observation TO atlas_reader'

rc-up:
	$(RC) up -d --no-build --wait app

rc-check:
	.venv/bin/python infra/smoke.py

rc-stop:
	$(RC) down

.PHONY: rc-browser rc-restore-check
rc-browser:
	ATLAS_ACCEPTANCE=1 ATLAS_RELEASE_PORT=$${ATLAS_HTTP_PORT:-18080} npm --prefix web run e2e

rc-restore-check:
	sh infra/restore-check.sh
