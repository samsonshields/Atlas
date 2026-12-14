import asyncio
import csv
import os
from collections.abc import Iterator
from io import StringIO
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.schema import CreateSchema, DropSchema

from atlas import routes
from atlas.db import engine, migrate
from atlas.db.seed import publish
from atlas.main import app
from atlas.repository.postgres import active
from atlas.repository.synthetic import DEMO, load_demo
from atlas.schemas import Catalog, Evidence, Series

pytestmark = pytest.mark.skipif(
    os.getenv("ATLAS_INTEGRATION") != "1", reason="Run make integration with PostgreSQL"
)
BASE = "release_id=demo-v1&reporter=DEU"
QUERY = BASE + "&partners=CHN,FRA&start=2010&end=2023"
GOLDENS = DEMO.parents[2] / "goldens"


@pytest.fixture
def db(monkeypatch: pytest.MonkeyPatch) -> Iterator[Engine]:
    name = "test_" + uuid4().hex
    admin = engine()
    with admin.begin() as conn:
        conn.execute(CreateSchema(name))
    test_db = create_engine(
        admin.url, connect_args={"options": f"-csearch_path={name}"}
    )
    monkeypatch.setattr(routes, "engine", lambda: test_db)
    try:
        migrate(test_db)
        yield test_db
    finally:
        test_db.dispose()
        with admin.begin() as conn:
            conn.execute(DropSchema(name, cascade=True))


def get(path: str, etag: str = "") -> httpx.Response:
    async def request() -> httpx.Response:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://test"
        ) as client:
            return await client.get("/api/v1/" + path, headers={"If-None-Match": etag})

    return asyncio.run(request())


def test_atomic_seed_and_pinning(db: Engine, tmp_path: Path) -> None:
    assert get("ready").status_code == 503
    assert get("catalog").status_code == 503
    demo = load_demo()
    assert publish(db, demo) == publish(db, demo) == "demo-v1"
    assert get("ready").json() == {"status": "ready", "release_id": "demo-v1"}
    old = get("series?" + QUERY)
    catalog = get("catalog")
    path = tmp_path / "v2.csv"
    path.write_text(DEMO.read_text().replace("148800000000.00", "150000000000.00"))
    revised = load_demo(path, release_id="demo-v2")
    with db.begin() as conn:
        conn.execute(
            text("""ALTER TABLE observation ADD CONSTRAINT interrupt_batch
          CHECK (release_id <> 'demo-v2' OR partner <> 'USA')""")
        )
    with pytest.raises(IntegrityError, match="interrupt_batch"):
        publish(db, revised)
    with db.begin() as conn:
        assert active(conn) == "demo-v1"
        assert conn.scalar(text("SELECT count(*) FROM release")) == 1
        assert conn.scalar(text("SELECT count(*) FROM observation")) == 83
        assert conn.scalar(text("SELECT count(*) FROM source")) == 83
        conn.execute(text("ALTER TABLE observation DROP CONSTRAINT interrupt_batch"))
    assert publish(db, revised) == "demo-v2"
    assert (
        get("catalog", catalog.headers["etag"]).json()["default_release_id"]
        == "demo-v2"
    )
    assert get("series?" + QUERY, old.headers["etag"]).status_code == 304
    assert (
        get("series?" + QUERY.replace("demo-v1", "demo-v2")).json()["rows"][13][
            "share_pct"
        ]
        == "12.500000"
    )
    assert get("catalog?release_id=demo-v1").json()["release"]["id"] == "demo-v1"
    with db.begin() as conn:
        conn.execute(text("UPDATE release SET status='retired' WHERE id='demo-v1'"))
    for path_url in [
        "catalog?release_id=demo-v1",
        "series?" + QUERY,
        "export.csv?" + QUERY,
        "evidence?" + BASE + "&partner=CHN&year=2023",
    ]:
        assert get(path_url).status_code == 410
        assert get(path_url.replace("demo-v1", "unknown")).status_code == 404


def test_endpoint_parity(db: Engine) -> None:
    demo = load_demo()
    publish(db, demo)
    response = get("catalog")
    catalog = Catalog.model_validate(response.json())
    assert catalog.release == demo.release
    assert catalog.coverage[0].years == list(range(2010, 2024))
    assert [p.code for p in catalog.coverage[0].partners] == [
        "CHN",
        "FRA",
        "NLD",
        "POL",
        "USA",
    ]
    assert (
        "local_object_ref" not in response.text
        and "redacted_query" not in response.text
    )
    response = get("series?" + QUERY)
    result = Series.model_validate(response.json())
    assert result.release == demo.release
    assert (
        result.rows[:14]
        == Series.model_validate_json((GOLDENS / "series.json").read_bytes()).rows
    )
    assert result.rows[22].reason == "missing_partner"
    assert (
        get(
            "series?" + QUERY.replace("CHN,FRA", "FRA,CHN"), response.headers["etag"]
        ).status_code
        == 304
    )
    assert (
        get(
            "series?" + QUERY.replace("2010", "2011"), response.headers["etag"]
        ).status_code
        == 200
    )
    actual = Evidence.model_validate(
        get("evidence?" + BASE + "&partner=CHN&year=2023").json()
    )
    golden = Evidence.model_validate_json((GOLDENS / "evidence.json").read_bytes())
    assert actual.release == result.release
    assert (actual.partner, actual.world, actual.method) == (
        golden.partner,
        golden.world,
        golden.method,
    )
    assert [s.id for s in actual.sources] == [
        result.rows[13].partner_ref,
        result.rows[13].world_ref,
    ]
    assert all(
        s.content_sha256 == demo.source(s.id).content_sha256 for s in actual.sources
    )
    gap = get("evidence?" + BASE + "&partner=FRA&year=2018").json()
    assert gap["partner"]["reason"] == "missing" and gap["partner"]["usd"] is None
    response = get("export.csv?" + QUERY)
    assert response.headers["content-type"] == "text/csv; charset=utf-8"
    exported = list(csv.DictReader(StringIO(response.text)))
    for data, row in zip(exported, result.rows, strict=True):
        assert data == {
            "release_id": "demo-v1",
            "mode": "synthetic",
            "unit": "USD",
            **{k: "" if v is None else str(v) for k, v in row.model_dump().items()},
            "partner_url": "",
            "world_url": "",
        }


def test_csv_escaping(db: Engine) -> None:
    release_id = '=demo,"quoted"'
    publish(db, load_demo(release_id=release_id))
    response = get("export.csv?" + QUERY.replace("demo-v1", "%3Ddemo%2C%22quoted%22"))
    rows = list(csv.DictReader(StringIO(response.text)))
    assert rows[0]["release_id"] == "'" + release_id
    assert rows[0]["partner_ref"] == "demo-p10"
