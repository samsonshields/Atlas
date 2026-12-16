FROM node:26-bookworm-slim AS web
WORKDIR /build/web
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.12-slim-bookworm AS python
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN pip install --no-cache-dir uv==0.13.11 && uv sync --locked --no-dev --no-install-project

FROM python:3.12-slim-bookworm
WORKDIR /app
ENV PATH="/app/.venv/bin:$PATH" PYTHONPATH=/app/api PYTHONDONTWRITEBYTECODE=1
COPY --from=python /app/.venv .venv
COPY --from=web /build/web/dist public
COPY api/ api/
COPY contracts/fixtures/synthetic/observations.csv contracts/fixtures/synthetic/observations.csv
USER 10001:10001
EXPOSE 8080
CMD ["uvicorn", "atlas.release:create_app", "--factory", "--host", "0.0.0.0", "--port", "8080", "--no-access-log", "--no-proxy-headers"]
