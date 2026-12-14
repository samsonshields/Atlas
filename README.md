# ATLAS

A global trade explorer for comparing import partners and tracing each figure to its source.

The local bootstrap serves a neutral React shell and a FastAPI process health check. It uses synthetic mode only. No database or API keys are needed.

## Start here

Use Make, uv with Python 3.12 (`uv python install 3.12` if missing), Node 26 and npm 11. Docker Compose is optional until T03. From the repository root run

```sh
make doctor
make install
make check
make test
make dev
```

Open [ATLAS](http://127.0.0.1:5173/) and [proxied health](http://127.0.0.1:5173/api/v1/health). Expect `{"status":"ok"}`. Ctrl-C stops both servers. To change the API port, copy `.env.example` to `.env` and edit `ATLAS_API_PORT`. Keep secrets out of Vite variables.

| Task | Underlying commands |
| --- | --- |
| doctor | `uv --version`, `uv python find 3.12`, `node --version`, `npm --version`, `docker compose version` |
| install | `uv sync --locked`, `npm --prefix web ci`, `npm --prefix contracts ci` |
| check | `make contracts-check`, `.venv/bin/ruff check api tests contracts/generate.py`, `.venv/bin/mypy api tests contracts/generate.py`, then `npm --prefix web run` with `lint`, `typecheck` and `build` |
| test | `.venv/bin/pytest -q` and `npm --prefix web test` (Vitest with jsdom) |
| dev | `node --env-file-if-exists=.env infra/dev.mjs` runs Uvicorn on 127.0.0.1:8000 and Vite on 127.0.0.1:5173 with an /api proxy |
