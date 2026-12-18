"""Load one fixed-scope synthetic capture per CSV data line."""

import csv
import json
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path

from atlas.schemas import Observation, Release, Source

from .memory import MemoryReader

DEMO = (
    Path(__file__).resolve().parents[3]
    / "contracts/fixtures/synthetic/observations.csv"
)
COVERAGE = frozenset(("DEU", code) for code in ("CHN", "FRA", "NLD", "POL", "USA"))
FETCHED = datetime(2024, 1, 1, tzinfo=UTC)
DEMO_V1_DIGEST = "286184cb29db61c4da11d9a54bfd141b05dc7d7601b6b71294ff34e5fa2ac552"


def manifest(checksums: list[str]) -> str:
    identity = {
        "adapter_version": "1",
        "mapping_version": "1",
        "mode": "synthetic",
        "scope": "annual-reporter-merchandise-imports/all-commodities/all-transport/all-customs/total-secondary/current-USD",
        "checksums": sorted(checksums),
    }
    canonical = json.dumps(identity, sort_keys=True, separators=(",", ":"))
    return sha256(canonical.encode()).hexdigest()


def load_demo(path: Path = DEMO, *, release_id: str = "demo-v1") -> MemoryReader:
    lines = path.read_text(encoding="utf-8").splitlines()
    if not lines or lines[0] != "source_id,reporter,partner,year,usd":
        raise ValueError("Unexpected synthetic input columns")
    sources = []
    rows = []
    for line in lines[1:]:
        source_id, reporter, partner, year, usd = next(csv.reader([line], strict=True))
        sources.append(
            Source(
                id=source_id,
                release_id=release_id,
                retrieved_at=FETCHED,
                content_sha256=sha256(line.encode()).hexdigest(),
                public_url=None,
                license_note="Invented sample",
                redacted_query="",
                local_object_ref=f"{path.name}#{source_id}",
            )
        )
        rows.append(
            Observation(
                release_id=release_id,
                reporter=reporter,
                partner=partner,
                year=int(year),
                usd=usd,
                source_id=source_id,
                row_key=f"{reporter}/{partner}/{year}",
                flags=[],
                reason=None,
            )
        )
    release = Release(
        id=release_id,
        mode="synthetic",
        provider="Stelline demo",
        fetched_at=FETCHED,
        published_at=datetime(2024, 1, 2, tzinfo=UTC),
        manifest_sha256=manifest([source.content_sha256 for source in sources]),
        adapter_version="1",
        status="published",
    )
    reader = MemoryReader(release, COVERAGE, sources, rows)
    if release_id == "demo-v1" and release.manifest_sha256 != DEMO_V1_DIGEST:
        raise ValueError("Changed demo-v1 inputs require a new release ID")
    return reader
