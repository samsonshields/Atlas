.PHONY: doctor install dev check test

doctor:
	uv --version
	uv python find 3.12
	node --version
	npm --version
	@docker compose version || echo "Docker Compose is needed starting at T03"

install:
	uv sync --locked
	npm --prefix web ci

dev:
	node --env-file-if-exists=.env infra/dev.mjs

check:
	.venv/bin/ruff check api tests
	.venv/bin/mypy api tests
	npm --prefix web run lint
	npm --prefix web run typecheck
	npm --prefix web run build

test:
	.venv/bin/pytest -q
	npm --prefix web test
