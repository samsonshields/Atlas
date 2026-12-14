import asyncio

import httpx

from atlas.main import app


def get(path: str) -> httpx.Response:
    async def request() -> httpx.Response:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.get(path)

    return asyncio.run(request())


def test_api_root_links_to_docs() -> None:
    response = get("/")
    assert response.status_code == 307
    assert response.headers["location"] == "/docs"
    assert get("/docs").status_code == 200
    assert get("/favicon.ico").status_code == 204


def test_process_health() -> None:
    response = get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
