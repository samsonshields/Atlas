# ATLAS

A global trade explorer for comparing import partners and tracing each figure to its source.

The Daylight frontend and FastAPI run locally. PostgreSQL serves invented trade data for Germany and five suppliers from 2010 through 2023. No API keys are needed.

## Start here

The [web app](http://127.0.0.1:5173/) runs on port 5173. The [API server](http://127.0.0.1:8000/) redirects to its interactive documentation. The optional `.env` file is only needed for overrides.

Use Make, uv with Python 3.12 (`uv python install 3.12` if missing), Node 26 and npm 11. Start Docker Desktop or a local Docker engine with Compose. Install Google Chrome for Playwright. From the repository root run

```sh
make doctor
make install
make ci
make dev
```

Open [ATLAS](http://127.0.0.1:5173/) and [proxied health](http://127.0.0.1:5173/api/v1/health). Expect `{"status":"ok"}`. Ctrl-C stops both servers. To change the API port, copy `.env.example` to `.env` and edit `ATLAS_API_PORT`. Keep secrets out of Vite variables.

Check [readiness](http://127.0.0.1:5173/api/v1/ready), [catalog](http://127.0.0.1:5173/api/v1/catalog) and [the China series](http://127.0.0.1:5173/api/v1/series?release_id=demo-v1&reporter=DEU&partners=CHN&start=2010&end=2023). Open [Explore](http://127.0.0.1:5173/explore) or search for a supplier on the homepage. Drag the globe freely, use the arrow keys to turn, Q/E to roll and Home to reset. Open [Compare](http://127.0.0.1:5173/compare) to select suppliers and years, or [Briefs](http://127.0.0.1:5173/brief) for a written finding. Play advances the selected year. View evidence shows the current and starting records. Copy link preserves the selection and Download CSV exports the selected suppliers over the full date range.

PostgreSQL listens on 127.0.0.1:55432. Keep the automatically generated, ignored `.env.atlas-db` password file with the local volume. Ctrl-C leaves the database running. Stop it with `docker compose -f infra/compose.yaml stop db` and restart it with `make db`. Repeating `make seed` reuses demo-v1.

| Task | Underlying commands |
| --- | --- |
| doctor | `uv --version`, `uv python find 3.12`, `node --version`, `npm --version`, `docker compose version` |
| install | `uv sync --locked`, `npm --prefix web ci`, `npm --prefix contracts ci` |
| db | Generate the password once and run `docker compose -f infra/compose.yaml up -d --wait db` |
| migrate | Start the database and run `PYTHONPATH=api .venv/bin/python -m atlas.db migrate` |
| seed | Apply migrations and run `PYTHONPATH=api .venv/bin/python -m atlas.db seed` |
| integration | Start the database and run `ATLAS_INTEGRATION=1 .venv/bin/pytest -q tests/integration`. Each database test creates and removes its own schema. |
| ci | `make check test integration e2e` runs the local synthetic acceptance gate |
| e2e | `make seed build`, then `ATLAS_ACCEPTANCE=1 npm --prefix web run e2e` against temporary local servers |
| build | `npm --prefix web run build` |
| check | `make contracts-check`, `make build`, `.venv/bin/ruff check api tests contracts/generate.py`, `.venv/bin/mypy api tests contracts/generate.py`, then `npm --prefix web run` with `lint` and `typecheck` |
| test | `.venv/bin/pytest -q` and `npm --prefix web test` (Vitest with jsdom) |
| dev | `node --env-file-if-exists=.env infra/dev.mjs` runs Uvicorn on 127.0.0.1:8000 and Vite on 127.0.0.1:5173 with an /api proxy |
