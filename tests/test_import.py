import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
PILOT = ROOT / "ingest/fixtures/pilot.csv"


def run_cli(**env: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "ingest"],
        check=False,
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
    )


def test_repeatable_dry_run() -> None:
    first = run_cli(INPUT=str(PILOT), DRY_RUN="1")
    assert first.returncode == 0
    assert first.stdout == run_cli(INPUT=str(PILOT), DRY_RUN="1").stdout
    assert "accepted=4 rejected=0 null=0 absent=0" in first.stdout
    assert run_cli(INPUT=str(PILOT)).returncode == 2
    assert run_cli(DRY_RUN="1").returncode == 2


@pytest.mark.parametrize(
    ("old", "new"),
    [
        ("mode,", "unexpected,"),
        ("synthetic", "observed"),
        ("imports", "exports"),
        ("TOTAL", "ALL"),
        ("current USD", "EUR"),
        ("CHN", "XXX"),
        ("82000000000.00", "-1"),
        ("82000000000.00", "1.001"),
        ("82000000000.00", "1000000000001"),
        ("82000000000.00", ""),
        ("CHN", "WLD"),
    ],
)
def test_rejects_invalid_batch(tmp_path: Path, old: str, new: str) -> None:
    path = tmp_path / "private.csv"
    path.write_text(PILOT.read_text().replace(old, new, 1))
    result = run_cli(INPUT=str(path), DRY_RUN="1")
    assert result.returncode == 1
    assert "Batch rejected" in result.stderr and str(path) not in result.stderr
    assert not result.stdout


def test_absent_suppressed_and_zero(tmp_path: Path) -> None:
    path = tmp_path / "input file.csv"
    rows = PILOT.read_text().splitlines()
    rows[1] = rows[1].replace("82000000000.00,", ",suppressed")
    rows[3] = rows[3].replace("148800000000.00", "0")
    path.write_text("\n".join(rows[:-1]))
    result = run_cli(INPUT=str(path), DRY_RUN="1")
    assert result.returncode == 0
    assert "accepted=3 rejected=0 null=1 absent=1" in result.stdout
    assert "absent DEU WLD 2023" in result.stdout


def test_synthetic_pilot_matches_demo() -> None:
    """Guard synthetic source IDs and amounts without claiming provider parity."""
    import csv

    with (ROOT / "contracts/fixtures/synthetic/observations.csv").open() as stream:
        demo = {row["source_id"]: row for row in csv.DictReader(stream)}
    with PILOT.open() as stream:
        records = list(csv.DictReader(stream))
    assert len(records) == 4
    for record in records:
        reference = demo[record["source_id"]]
        assert {key: record[key] for key in reference} == reference
