.PHONY: doctor install dev check test contracts contracts-check

doctor:
	uv --version
	uv python find 3.12
	node --version
	npm --version
	@docker compose version || echo "Docker Compose is needed starting at T03"

install:
	uv sync --locked
	npm --prefix web ci
	npm --prefix contracts ci

dev:
	node --env-file-if-exists=.env infra/dev.mjs

check: contracts-check
	.venv/bin/ruff check api tests contracts/generate.py
	.venv/bin/mypy api tests contracts/generate.py
	npm --prefix web run lint
	npm --prefix web run typecheck
	npm --prefix web run build

test:
	.venv/bin/pytest -q
	npm --prefix web test

contracts:
	PYTHONPATH=api .venv/bin/python contracts/generate.py

contracts-check:
	PYTHONPATH=api .venv/bin/python contracts/generate.py --check
