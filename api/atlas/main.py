from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError

from atlas.schemas import Health, stubs

app = FastAPI(title="ATLAS", version="1.0.0")
app.add_exception_handler(RequestValidationError, stubs.invalid)
app.include_router(stubs.router)


@app.get("/api/v1/health")
def health() -> Health:
    return Health(status="ok")
