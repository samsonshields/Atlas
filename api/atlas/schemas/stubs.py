"""Temporary T01 routes. T03 replaces stub bodies with release-backed reads."""

from typing import Annotated, Any
from uuid import uuid4

from fastapi import APIRouter, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from . import (
    Catalog,
    CatalogQuery,
    Error,
    Evidence,
    EvidenceQuery,
    Ready,
    Series,
    SeriesQuery,
)

router = APIRouter(prefix="/api/v1", tags=["T01 contract stubs"])
errors: dict[int | str, dict[str, Any]] = {
    404: {"model": Error, "description": "Unknown release"},
    410: {"model": Error, "description": "Retired release"},
    422: {"model": Error, "description": "Invalid selection"},
    501: {"model": Error, "description": "Temporary T01 stub"},
}


def error(
    status: int, code: str, message: str, field: str | None = None
) -> JSONResponse:
    body = Error(code=code, message=message, field=field, request_id=uuid4().hex)
    return JSONResponse(status_code=status, content=body.model_dump())


async def invalid(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, RequestValidationError):
        raise exc
    issue = exc.errors()[0]
    loc = issue["loc"]
    field = str(loc[-1]) if len(loc) > 1 else None
    return error(422, "invalid_selection", issue["msg"], field)


def stub(
    request: Request, query: CatalogQuery | SeriesQuery | EvidenceQuery
) -> Response:
    for key in request.query_params:
        if len(request.query_params.getlist(key)) > 1:
            return error(422, "invalid_selection", "Repeated parameter", key)
    if isinstance(query, (SeriesQuery, EvidenceQuery)):
        if query.reporter != "DEU":
            return error(422, "invalid_selection", "Unsupported reporter", "reporter")
        codes = (
            query.partners.split(",")
            if isinstance(query, SeriesQuery)
            else [query.partner]
        )
        if set(codes) - {"CHN", "FRA", "NLD", "POL", "USA"}:
            field = "partners" if isinstance(query, SeriesQuery) else "partner"
            return error(422, "invalid_selection", "Unsupported partner", field)
    return error(501, "not_implemented", "T01 contract stub")


@router.get("/catalog", response_model=Catalog, responses=errors)
def catalog(request: Request, query: Annotated[CatalogQuery, Query()]) -> Response:
    return stub(request, query)


@router.get("/series", response_model=Series, responses=errors)
def series(request: Request, query: Annotated[SeriesQuery, Query()]) -> Response:
    return stub(request, query)


@router.get("/evidence", response_model=Evidence, responses=errors)
def evidence(request: Request, query: Annotated[EvidenceQuery, Query()]) -> Response:
    return stub(request, query)


@router.get(
    "/export.csv",
    response_class=Response,
    responses={
        **errors,
        200: {"content": {"text/csv": {"schema": {"type": "string"}}}},
    },
)
def export_csv(request: Request, query: Annotated[SeriesQuery, Query()]) -> Response:
    return stub(request, query)


@router.get("/ready", response_model=Ready, responses={503: {"model": Error}})
def ready() -> Response:
    return error(503, "not_ready", "Database readiness deferred to T03")
