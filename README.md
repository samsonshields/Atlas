# Stelline

Stelline lets users compare import suppliers over time and trace each percentage back to the two dollar amounts behind it. The initial public release uses synthetic for Germany and five suppliers from 2010 through 2023. It runs locally without API keys.

Stelline was first called ATLAS. The old name remains only in code identifiers: the `atlas` Python package, the `ATLAS_*` environment variables and the `.env.atlas-db` file.

[Run locally](#synthetic-release-candidate) · [Feature tour](#feature-tour) · [Mobile views](#mobile-views) · [Developer setup](#development)

[![Explore shows Germany’s imports from China on a rotating globe alongside the 2010–2023 trend, a 12.4% share and a 4.2 percentage point increase.](docs/review/explore-overview.png)](docs/review/explore-1440.png)

In the sample, China’s share of German goods imports rose from **8.2% to 12.4%**. Move the year slider or press **Play** to follow the trend. [See the full annual table](docs/review/explore-1440.png).

## Synthetic release candidate

With Docker running, use `make rc-build`, `make rc-init`, then `make rc-up`.
Open the [local release](http://127.0.0.1:18080/) or the [pinned Germany–China view](http://127.0.0.1:18080/explore?release_id=demo-v1&reporter=DEU&partners=CHN&selected=CHN&start=2010&end=2023&year=2023).
Use `make rc-stop` to stop the release while keeping its database.
Run `make rc-check` for the API and CSV checks, `make rc-browser` for the browser suite, and `make rc-restore-check` to rehearse recovery in a separate database. These checks require the development dependencies below. This release contains only invented trade values.
The pull-request workflow tests the synthetic demo without publishing an image.

## Feature tour

### Find a trading partner

Search for **Germany** to see all five suppliers, or enter a country code such as **CHN**. Select a result to open Explore. Drag the globe or use the arrow keys to rotate it. The dotted line connects country centers and illustrates the direction of imports.

| Home | Search results |
| --- | --- |
| [![Stelline home with a halftone globe, country search and featured China example](docs/review/home-1440.png)](docs/review/home-1440.png) | [![Searching for Germany lists China, France, the Netherlands, Poland and the United States](docs/review/search.png)](docs/review/search.png) |

### Compare suppliers across 14 years

Select a cell in **Compare** to change the supplier and year. Try France in 2018. The dash marks a missing observation, so the app leaves a gap instead of counting it as zero.

[![Supplier comparison matrix for Germany, with China in 2023 selected and a missing value for France in 2018](docs/review/compare-1440.png)](docs/review/compare-1440.png)

### Read the finding and verify the calculation

Select China in 2014 and open **Briefs**. The sample shows $94 billion out of $1 trillion in total imports, or **9.4%**. **View evidence** shows the source IDs, amounts and calculation for both 2014 and the 2010 baseline.

| Written brief | Evidence for both years |
| --- | --- |
| [![Brief explaining the 1.2 percentage point rise in China’s share from 2010 to 2014](docs/review/brief-1440.png)](docs/review/brief-1440.png) | [![Evidence panel showing the supplier and world records used for the two annual shares](docs/review/evidence-1440.png)](docs/review/evidence-1440.png) |

**Copy link** preserves the release, suppliers, date range and selected year. **Download CSV** exports the full selected range with dollar amounts, shares, changes and source IDs.

### Mobile views

On a phone, the summary comes first and the comparison table scrolls horizontally. Open any image for the full view.

| Home | Compare | Briefs | Evidence |
| --- | --- | --- | --- |
| [![Mobile country search and featured sample](docs/review/home-390.png)](docs/review/home-390.png) | [![Mobile comparison with supplier names beside scrollable years](docs/review/compare-390.png)](docs/review/compare-390.png) | [![Mobile brief with year slider and source actions](docs/review/brief-390.png)](docs/review/brief-390.png) | [![Mobile evidence sheet with a supplier record and world total](docs/review/evidence-390.png)](docs/review/evidence-390.png) |

[Full mobile Explore view](docs/review/explore-390.png)

## Development

The [web app](http://127.0.0.1:5173/) runs on port 5173. The [API server](http://127.0.0.1:8000/) redirects to its interactive documentation. The optional `.env` file is only needed for overrides.

Use Make, uv with Python 3.12 (`uv python install 3.12` if missing), Node 26 and npm 11. Start Docker Desktop or a local Docker engine with Compose. Install Google Chrome for Playwright. From the repository root run

```sh
make doctor
make install
make ci
make dev
```

Open [Stelline](http://127.0.0.1:5173/) and [proxied health](http://127.0.0.1:5173/api/v1/health). Expect `{"status":"ok"}`. Ctrl-C stops both servers. To change the API port, copy `.env.example` to `.env` and edit `ATLAS_API_PORT`. Keep secrets out of Vite variables.

Check [readiness](http://127.0.0.1:5173/api/v1/ready), [catalog](http://127.0.0.1:5173/api/v1/catalog) and [the China series](http://127.0.0.1:5173/api/v1/series?release_id=demo-v1&reporter=DEU&partners=CHN&start=2010&end=2023). In [Explore](http://127.0.0.1:5173/explore), use Q/E to roll the globe and Home to reset it.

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
| check | `make contracts-check`, `make build`, `.venv/bin/ruff check api ingest tests contracts/generate.py infra/smoke.py`, `.venv/bin/mypy api ingest tests contracts/generate.py infra/smoke.py`, then `npm --prefix web run` with `lint` and `typecheck` |
| test | `.venv/bin/pytest -q` and `npm --prefix web test` (Vitest with jsdom) |
| dev | `node --env-file-if-exists=.env infra/dev.mjs` runs Uvicorn on 127.0.0.1:8000 and Vite on 127.0.0.1:5173 with an /api proxy |

## Data and attribution

The [OpenAPI contract](contracts/openapi.json) describes the API. Run `make contracts` after changing API schemas and `make contracts-check` to verify the generated client.

The globe uses [Natural Earth 1:110m land polygons](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_land.geojson), rounded and converted to a one-degree grid at build time. The simplified coastline omits some islands. The lines between country centers illustrate trade relationships, not shipping routes.
