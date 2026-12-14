import json
from hashlib import sha256
from typing import Annotated, Any
from uuid import uuid4

from fastapi import APIRouter, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from atlas.db import engine
from atlas.metrics import series as compute
from atlas.repository import postgres
from atlas.repository.synthetic import COVERAGE
from atlas.routes import outputs
from atlas.schemas import (
    Catalog,
    CatalogQuery,
    Error,
    Evidence,
    EvidenceQuery,
    Ready,
    Series,
    SeriesQuery,
)

router = APIRouter(prefix="/api/v1")
REPORTERS = frozenset(reporter for reporter, _ in COVERAGE)
errors: dict[int | str, dict[str, Any]] = {
    404: {"model": Error, "description": "Unknown release"},
    410: {"model": Error, "description": "Retired release"},
    422: {"model": Error, "description": "Invalid selection"},
    503: {"model": Error, "description": "Database or default release unavailable"},
    304: {"description": "Unchanged response"},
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


def read(
    request: Request, query: CatalogQuery | SeriesQuery | EvidenceQuery
) -> Response:
    for key in request.query_params:
        if len(request.query_params.getlist(key)) > 1:
            return error(422, "invalid_selection", "Repeated parameter", key)
    if isinstance(query, (SeriesQuery, EvidenceQuery)):
        if query.reporter not in REPORTERS:
            return error(422, "invalid_selection", "Unsupported reporter", "reporter")
        codes = (
            query.partners.split(",")
            if isinstance(query, SeriesQuery)
            else [query.partner]
        )
        if any((query.reporter, code) not in COVERAGE for code in codes):
            field = "partners" if isinstance(query, SeriesQuery) else "partner"
            return error(422, "invalid_selection", "Unsupported partner", field)
    try:
        with engine().begin() as conn:
            conn.execute(
                text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            )
            default = postgres.active(conn)
            selected = query.release_id or default
            if not selected:
                return unavailable()
            release = postgres.resolve(conn, selected)
            if release is None:
                return error(404, "unknown_release", "Unknown release", "release_id")
            if release.status == "retired":
                return error(410, "retired_release", "Release retired", "release_id")
            reader = postgres.snapshot(conn, release)
            if isinstance(query, CatalogQuery):
                if not default:
                    return unavailable()
                response = Response(
                    postgres.catalog(conn, reader, default).model_dump_json(),
                    media_type="application/json",
                )
            elif isinstance(query, EvidenceQuery):
                if not reader.supports(query.reporter, query.partner):
                    return error(
                        422, "invalid_selection", "Unsupported partner", "partner"
                    )
                response = Response(
                    outputs.evidence(reader, query).model_dump_json(),
                    media_type="application/json",
                )
            else:
                if not all(
                    reader.supports(query.reporter, p)
                    for p in query.partners.split(",")
                ):
                    return error(
                        422, "invalid_selection", "Unsupported partner", "partners"
                    )
                result = compute(reader, query)
                if request.url.path.endswith("/export.csv"):
                    response = Response(
                        outputs.export(reader, result),
                        media_type="text/csv",
                        headers={
                            "Content-Disposition": 'attachment; filename="atlas.csv"'
                        },
                    )
                else:
                    response = Response(
                        result.model_dump_json(), media_type="application/json"
                    )
    except (SQLAlchemyError, OSError):
        return unavailable()

    identity = [
        request.url.path,
        release.id,
        release.manifest_sha256,
        query.model_dump_json(),
    ]
    digest = sha256(json.dumps(identity).encode())
    digest.update(response.body)
    tag = f'"{digest.hexdigest()}"'
    headers = {"ETag": tag, "Cache-Control": "no-cache"}
    matches = {
        t.strip().removeprefix("W/")
        for t in request.headers.get("if-none-match", "").split(",")
    }
    if tag in matches or "*" in matches:
        return Response(status_code=304, headers=headers)
    response.headers.update(headers)
    return response


def unavailable() -> Response:
    return error(503, "not_ready", "Database or published release unavailable")


@router.get("/catalog", response_model=Catalog, responses=errors)
def catalog(request: Request, query: Annotated[CatalogQuery, Query()]) -> Response:
    return read(request, query)


@router.get("/series", response_model=Series, responses=errors)
def series(request: Request, query: Annotated[SeriesQuery, Query()]) -> Response:
    return read(request, query)


@router.get("/evidence", response_model=Evidence, responses=errors)
def evidence(request: Request, query: Annotated[EvidenceQuery, Query()]) -> Response:
    return read(request, query)


@router.get(
    "/export.csv",
    response_class=Response,
    responses={
        **errors,
        200: {"content": {"text/csv": {"schema": {"type": "string"}}}},
    },
)
def export_csv(request: Request, query: Annotated[SeriesQuery, Query()]) -> Response:
    return read(request, query)


@router.get("/ready", response_model=Ready, responses={503: {"model": Error}})
def ready() -> Response:
    try:
        with engine().connect() as conn:
            release_id = postgres.active(conn)
            if release_id:
                return JSONResponse(
                    Ready(status="ready", release_id=release_id).model_dump()
                )
    except (SQLAlchemyError, OSError):
        return unavailable()
    return unavailable()
