"""Same-origin release application. Local API development keeps its docs root."""

import json
import logging
from collections.abc import Awaitable, Callable
from pathlib import Path
from time import perf_counter

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from atlas import routes
from atlas.main import health

log = logging.getLogger("uvicorn.error")


def create_app(public: Path = Path("/app/public")) -> FastAPI:
    app = FastAPI(openapi_url=None)
    app.add_exception_handler(RequestValidationError, routes.invalid)
    app.include_router(routes.router)
    app.get("/api/v1/health")(health)
    app.mount("/assets", StaticFiles(directory=public / "assets"), name="assets")

    @app.middleware("http")
    async def measure(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        start = perf_counter()
        status = 500
        failure = None
        try:
            response = await call_next(request)
            status = response.status_code
            return response
        except Exception as exc:  # noqa: BLE001 - redact at HTTP boundary
            # Suppress tracebacks containing query parameters or database details.
            failure = type(exc).__name__
            return Response(status_code=500)
        finally:
            route = request.scope.get("route")
            log.info(
                json.dumps(
                    {
                        "route": getattr(route, "path", "unmatched"),
                        "status": status,
                        "error": failure,
                        "latency_ms": round((perf_counter() - start) * 1000, 2),
                    }
                )
            )

    @app.get("/")
    @app.get("/explore")
    @app.get("/compare")
    @app.get("/brief")
    def page() -> FileResponse:
        return FileResponse(
            public / "index.html", headers={"Cache-Control": "no-cache"}
        )

    return app
