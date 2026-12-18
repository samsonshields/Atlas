from fastapi import FastAPI, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import RedirectResponse

from atlas import routes
from atlas.schemas import Health

app = FastAPI(title="Stelline", version="1.0.0")
app.add_exception_handler(RequestValidationError, routes.invalid)
app.include_router(routes.router)


@app.get("/", include_in_schema=False)
def api_root() -> RedirectResponse:
    return RedirectResponse("/docs")


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> Response:
    return Response(status_code=204)


@app.get("/api/v1/health")
def health() -> Health:
    return Health(status="ok")
