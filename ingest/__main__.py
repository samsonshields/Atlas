"""Validate an explicitly selected synthetic pilot file without writing a release."""

import csv
import hashlib
import io
import os
import re
import sys
from decimal import Decimal
from pathlib import Path

HEADER = [
    "mode",
    "source_id",
    "reporter",
    "partner",
    "year",
    "frequency",
    "flow",
    "commodity",
    "transport",
    "customs",
    "secondary_partner",
    "unit",
    "usd",
    "reason",
]
SCOPE = ["annual", "imports", "TOTAL", "total", "total", "total", "current USD"]
CELLS = {(year, partner) for year in ("2010", "2023") for partner in ("CHN", "WLD")}


def preflight(data: bytes) -> list[str]:
    reader = csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
    if next(reader, None) != HEADER:
        raise ValueError("unexpected synthetic schema")
    values: dict[tuple[str, str], Decimal | None] = {}
    for row in reader:
        if len(row) != len(HEADER):
            raise ValueError(f"line {reader.line_num}: invalid field count")
        mode, source, reporter, partner, year, *scope, usd, reason = row
        key = (year, partner)
        if (
            mode != "synthetic"
            or not source.strip()
            or reporter != "DEU"
            or key not in CELLS
        ):
            raise ValueError(f"line {reader.line_num}: invalid pilot identity")
        if scope != SCOPE or key in values:
            raise ValueError(f"line {reader.line_num}: mixed scope or duplicate cell")
        if not usd and reason in {"suppressed", "unavailable"}:
            values[key] = None
        elif not reason and re.fullmatch(r"[0-9]{1,22}(?:\.[0-9]{1,2})?", usd):
            values[key] = Decimal(usd)
        else:
            raise ValueError(
                f"line {reader.line_num}: invalid amount or missing reason"
            )
    if not values:
        raise ValueError("empty pilot")
    for year in ("2010", "2023"):
        partner_value = values.get((year, "CHN"))
        world = values.get((year, "WLD"))
        if partner_value is not None and world is not None and partner_value > world:
            raise ValueError(f"{year}: partner exceeds world")
    absent = sorted(CELLS - values.keys())
    return [
        "synthetic dry run only; no publication",
        f"input_sha256={hashlib.sha256(data).hexdigest()}",
        (
            f"accepted={len(values)} rejected=0 null={list(values.values()).count(None)} "
            f"absent={len(absent)}"
        ),
        *(f"absent DEU {partner} {year}" for year, partner in absent),
    ]


def main() -> int:
    if os.environ.get("DRY_RUN") != "1" or not os.environ.get("INPUT"):
        print(
            "Use make import INPUT=local.csv DRY_RUN=1. Publication disabled.",
            file=sys.stderr,
        )
        return 2
    try:
        path = Path(os.environ["INPUT"])
        if not path.is_file():
            raise OSError
        report = preflight(path.read_bytes())
    except (OSError, UnicodeError, csv.Error):
        print("Batch rejected: expected a readable local UTF-8 CSV.", file=sys.stderr)
        return 1
    except ValueError as error:
        print(f"Batch rejected: {error}", file=sys.stderr)
        return 1
    print(*report, sep="\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
