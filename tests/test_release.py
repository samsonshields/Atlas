import asyncio
import json
import logging
from pathlib import Path

import httpx
import pytest

from atlas.release import create_app


def test_same_origin_routes_and_redaction(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets/main.js").write_text("const ok=true")
    (tmp_path / "index.html").write_text("<title>Stelline</title>")
    app = create_app(tmp_path)

    @app.get("/fail")
    def fail() -> None:
        raise RuntimeError("private-marker")

    caplog.set_level(logging.INFO, logger="uvicorn.error")

    async def get(url: str) -> httpx.Response:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            return await client.get(url)

    def request(url: str) -> httpx.Response:
        return asyncio.run(get(url))

    for route in ("/", "/explore", "/compare", "/brief"):
        assert request(route).text == "<title>Stelline</title>"
    assert request("/assets/main.js").text == "const ok=true"
    for route in ("/api/nope", "/.env", "/docs", "/assets/unknown"):
        assert request(route).status_code == 404
    assert request("/api/v1/health").json() == {"status": "ok"}
    response = request("/fail?query=private-marker")
    assert response.status_code == 500 and not response.content
    logs = [r.getMessage() for r in caplog.records if r.name == "uvicorn.error"]
    assert "private-marker" not in "".join(logs)
    event = json.loads(logs[-1])
    assert event["status"] == 500 and event["error"] == "RuntimeError"
    assert event["latency_ms"] >= 0
