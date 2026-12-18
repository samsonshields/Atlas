import asyncio
import json
from pathlib import Path

import httpx
import pytest
from pydantic import ValidationError

from atlas.main import app
from atlas.schemas import Error, Evidence, Series, SeriesQuery, SeriesRow

GOLDENS = Path(__file__).resolve().parents[2] / "contracts/goldens"
BASE = "release_id=demo-v1&reporter=DEU"
VALID = f"{BASE}&partners=CHN&start=2010&end=2023"


def get(path: str) -> httpx.Response:
    async def request() -> httpx.Response:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://test"
        ) as client:
            return await client.get("/api/v1/" + path)

    return asyncio.run(request())


def test_goldens() -> None:
    series = Series.model_validate_json((GOLDENS / "series.json").read_bytes())
    assert [r.year for r in series.rows] == list(range(2010, 2024))
    assert [(r.share_pct, r.delta_pp) for r in series.rows[::4][:2]] == [
        ("8.200000", "0.000000"),
        ("9.400000", "1.200000"),
    ]
    row = series.rows[-1]
    assert (row.share_pct, row.delta_pp) == ("12.400000", "4.200000")
    evidence = Evidence.model_validate_json((GOLDENS / "evidence.json").read_bytes())
    assert evidence.release == series.release
    assert (row.partner_ref, row.partner_usd) == (
        evidence.partner.source_id,
        evidence.partner.usd,
    )
    assert (row.world_ref, row.world_usd) == (
        evidence.world.source_id,
        evidence.world.usd,
    )
    gap = SeriesRow.model_validate_json((GOLDENS / "gap.json").read_bytes())
    assert (gap.partner, gap.year, gap.share_pct, gap.delta_pp) == (
        "FRA",
        2018,
        None,
        None,
    )


@pytest.mark.parametrize(
    "field,value",
    [
        ("release_id", "other"),
        ("id", "unresolved"),
        ("local_object_ref", "/private"),
        ("public_url", "https://example.org/?key=example"),
        ("public_url", "https://user:pass@example.org/"),
    ],
)
def test_invalid_source(field: str, value: str) -> None:
    data = json.loads((GOLDENS / "evidence.json").read_text())
    data["sources"][0][field] = value
    with pytest.raises(ValidationError):
        Evidence.model_validate(data)


@pytest.mark.parametrize("route", ["series", "export.csv"])
@pytest.mark.parametrize(
    "query",
    [
        VALID.replace("2010", "2009"),
        VALID.replace("2023", "2024"),
        VALID.replace("2010", "2023").replace("end=2023", "end=2010"),
        VALID.replace("CHN", "FRA,CHN,FRA"),
        VALID + "&partners=USA",
        VALID.replace("CHN", "WLD"),
        VALID.replace("CHN", "DEU"),
        VALID.replace("CHN", "ZZZ"),
        VALID.replace("CHN", ""),
        VALID.replace("CHN", "CHN,FRA,NLD,POL,USA,ITA"),
        VALID.replace("release_id=demo-v1&", ""),
        VALID.replace("DEU", "USA"),
    ],
)
def test_invalid_selection(route: str, query: str) -> None:
    response = get(f"{route}?{query}")
    assert response.status_code == 422
    assert Error.model_validate(response.json()).code == "invalid_selection"


def test_evidence_year_and_required_release() -> None:
    for query in [
        f"{BASE}&partner=CHN&year=2009",
        "reporter=DEU&partner=CHN&year=2023",
    ]:
        response = get("evidence?" + query)
        assert response.status_code == 422
        Error.model_validate(response.json())


def test_canonical_order() -> None:
    query = SeriesQuery(
        release_id="demo", reporter="DEU", partners="USA,CHN", start=2023, end=2023
    )
    assert query.partners == "CHN,USA"


def test_reported_zero_is_distinct_from_missing() -> None:
    data = json.loads((GOLDENS / "gap.json").read_text())
    data.update(partner_usd="0.00", partner_ref="demo-zero")
    with pytest.raises(ValidationError):
        SeriesRow.model_validate(data)
    data.update(share_pct="0.000000", share_pct_display="0.0", reason="missing_start")
    assert SeriesRow.model_validate(data).partner_usd == "0.00"
    for amount in [0, "-1.00", "1.001"]:
        with pytest.raises(ValidationError):
            SeriesRow.model_validate({**data, "partner_usd": amount})


def test_storage_unavailable(monkeypatch: pytest.MonkeyPatch) -> None:
    def unavailable() -> None:
        raise OSError("offline")

    monkeypatch.setattr("atlas.routes.engine", unavailable)
    for path in ["ready", "catalog", f"series?{VALID}"]:
        response = get(path)
        assert response.status_code == 503
        assert Error.model_validate(response.json()).code == "not_ready"
    assert get("health").status_code == 200
