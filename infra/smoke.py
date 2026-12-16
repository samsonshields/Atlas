"""Validate the running synthetic release without using database credentials."""

import csv
import io
import json
import os
from pathlib import Path

import httpx


def check() -> None:
    port = int(os.getenv("ATLAS_HTTP_PORT", "18080"))
    pin = "release_id=demo-v1&reporter=DEU"
    query = pin + "&partners=CHN&start=2010&end=2023"
    with httpx.Client(base_url=f"http://127.0.0.1:{port}", trust_env=False) as client:
        assert client.get("/api/v1/health").json() == {"status": "ok"}
        assert client.get("/api/v1/ready").json()["release_id"] == "demo-v1"
        assert client.get("/api/unknown").status_code == 404
        assert client.get("/assets/missing.js").status_code == 404
        for route in ("/", "/explore", "/compare", "/brief"):
            page = client.get(route + "?" + query + "&selected=CHN&year=2023")
            assert '<div id="root">' in page.raise_for_status().text
        series = client.get("/api/v1/series?" + query).raise_for_status().json()
        golden = json.loads(Path("contracts/goldens/series.json").read_text())
        assert series["release"]["id"] == "demo-v1"
        assert series["release"]["mode"] == "synthetic"
        assert series["rows"] == golden["rows"]
        evidence = client.get("/api/v1/evidence?" + pin + "&partner=CHN&year=2023")
        assert evidence.raise_for_status().json()["release"] == series["release"]
        assert [s["id"] for s in evidence.json()["sources"]] == ["demo-p23", "demo-w23"]
        export = client.get("/api/v1/export.csv?" + query).raise_for_status()
        rows = csv.DictReader(io.StringIO(export.text))
        for actual, expected in zip(rows, golden["rows"], strict=True):
            assert actual["mode"] == "synthetic" and actual["release_id"] == "demo-v1"
            assert actual["unit"] == "USD"
            for field, value in expected.items():
                assert actual[field] == ("" if value is None else str(value))
    print(
        "Verified health, readiness, SPA, pinned synthetic series, evidence and 14 CSV rows."
    )


if __name__ == "__main__":
    check()
