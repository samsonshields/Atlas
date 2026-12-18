from decimal import Decimal
from pathlib import Path

import pytest
from pydantic import ValidationError

from atlas.metrics import Ratio, display, series
from atlas.repository.memory import MemoryReader
from atlas.repository.synthetic import COVERAGE, DEMO, load_demo
from atlas.schemas import Observation, Series, SeriesQuery, SeriesRow

GOLDENS = Path(__file__).resolve().parents[1] / "contracts/goldens"


def query(
    partners: str = "CHN", start: int = 2010, end: int = 2023, release: str = "demo-v1"
) -> SeriesQuery:
    return SeriesQuery(
        release_id=release, reporter="DEU", partners=partners, start=start, end=end
    )


def test_full_snapshot() -> None:
    demo = load_demo()
    result = series(demo, query("USA,POL,FRA,NLD,CHN"))
    assert result.unit == "USD" and result.release.mode == "synthetic"
    assert [(r.partner, r.year) for r in result.rows] == [
        (p, y) for p in ("CHN", "FRA", "NLD", "POL", "USA") for y in range(2010, 2024)
    ]
    assert len(result.rows) == 70
    assert [r for r in result.rows if r.reason] == [
        SeriesRow.model_validate_json((GOLDENS / "gap.json").read_bytes())
    ]
    assert demo.observation("DEU", "FRA", 2018) is None
    refs = {
        ref for row in result.rows for ref in (row.partner_ref, row.world_ref) if ref
    }
    assert len(refs) == 83
    for ref in refs:
        source = demo.source(ref)
        assert source.id == ref and source.release_id == result.release.id
    golden = Series.model_validate_json((GOLDENS / "series.json").read_bytes())
    assert result.rows[:14] == golden.rows
    assert result.release.id == golden.release.id
    assert result.rows[13].share_pct == "12.400000"
    assert result.rows[13].delta_pp == "4.200000"


def test_selected_baseline_and_missing_start() -> None:
    demo = load_demo()
    assert series(demo, query(start=2014)).rows[-1].delta_pp == "3.000000"
    gap, later = series(demo, query("FRA", 2018, 2019)).rows
    assert gap.reason == "missing_partner"
    assert (later.share_pct, later.delta_pp, later.reason) == (
        "7.990000",
        None,
        "missing_start",
    )


def isolated(*rows: Observation) -> MemoryReader:
    demo = load_demo()
    return MemoryReader(
        demo.release, COVERAGE, [demo.source("demo-p10"), demo.source("demo-w10")], rows
    )


def record(
    code: str, usd: str | None, year: int = 2010, suppressed: bool = False
) -> Observation:
    return Observation(
        release_id="demo-v1",
        reporter="DEU",
        partner=code,
        year=year,
        usd=usd,
        source_id="demo-w10" if code == "WLD" else "demo-p10",
        row_key=f"{code}/{year}",
        flags=["S"] if suppressed else [],
        reason=None
        if usd is not None
        else ("suppressed" if suppressed else "unavailable"),
    )


@pytest.mark.parametrize(
    "partner,world,reason",
    [
        (record("CHN", "0.00"), record("WLD", "0.00"), "zero_world"),
        (record("CHN", "1.00"), None, "missing_world"),
        (record("CHN", None), record("WLD", "1.00"), "unavailable_partner"),
        (
            record("CHN", None, suppressed=True),
            record("WLD", "1.00"),
            "suppressed_partner",
        ),
        (record("CHN", "1.00"), record("WLD", None), "unavailable_world"),
        (
            record("CHN", "1.00"),
            record("WLD", None, suppressed=True),
            "suppressed_world",
        ),
    ],
)
def test_specific_gaps(
    partner: Observation, world: Observation | None, reason: str
) -> None:
    reader = isolated(partner, world) if world else isolated(partner)
    row = series(reader, query(end=2010)).rows[0]
    assert (row.reason, row.share_pct, row.delta_pp) == (reason, None, None)
    assert row.partner_ref == partner.source_id
    assert row.world_ref == (world.source_id if world else None)


def test_zero_and_unrounded_delta() -> None:
    reader = isolated(
        record("CHN", "1.00"),
        record("WLD", "3.00"),
        record("CHN", "2.00", 2011),
        record("WLD", "3.00", 2011),
        record("CHN", "0.00", 2012),
        record("WLD", "3.00", 2012),
    )
    first, second, zero = series(reader, query(end=2012)).rows
    assert (first.share_pct, second.share_pct, second.delta_pp) == (
        "33.333333",
        "66.666667",
        "33.333333",
    )
    assert (zero.partner_usd, zero.share_pct, zero.delta_pp, zero.reason) == (
        "0.00",
        "0.000000",
        "-33.333333",
        None,
    )


def test_half_up_and_no_double_rounding() -> None:
    base = Ratio(Decimal("2.00"), Decimal("2000.00"))
    current = Ratio(Decimal("1.00"), Decimal("2000.00"))
    assert display(current.percent()) == "0.1"
    assert display(current.percent(base)) == "-0.1"
    assert display(Decimal("8.2499999")) == "8.2"
    reader = isolated(record("CHN", "1.00"), record("WLD", "200000000.00"))
    assert series(reader, query(end=2010)).rows[0].share_pct == "0.000001"


@pytest.mark.parametrize(
    "amount, share, change",
    [
        ("8249999.70", "8.2", "4.2"),
        ("8250000.00", "8.3", "4.3"),
        ("16750000.30", "16.8", "-4.2"),
        ("16750000.00", "16.8", "-4.3"),
    ],
)
def test_display_rounds_independently_of_wire_precision(
    amount: str, share: str, change: str
) -> None:
    negative = change.startswith("-")
    reader = isolated(
        record("CHN", "21000000.00" if negative else "4000000.00"),
        record("WLD", "100000000.00"),
        record("CHN", amount, 2011),
        record("WLD", "100000000.00", 2011),
    )
    row = series(reader, query(end=2011)).rows[-1]
    assert row.share_pct == ("16.750000" if negative else "8.250000")
    assert row.delta_pp == ("-4.250000" if negative else "4.250000")
    assert (row.share_pct_display, row.delta_pp_display) == (share, change)


def test_reject_invalid_inputs() -> None:
    p = record("CHN", "2.00")
    with pytest.raises(ValueError, match="Duplicate observation"):
        isolated(p, p)
    with pytest.raises(ValueError, match="exceeds world"):
        isolated(p, record("WLD", "1.00"))
    with pytest.raises(ValueError, match="Unsupported"):
        isolated(record("ZZZ", "1.00"))
    with pytest.raises(ValueError, match="Unsupported"):
        series(load_demo(), query("ZZZ"))
    with pytest.raises(ValueError, match="Unresolved source"):
        isolated(p.model_copy(update={"release_id": "other"}))
    with pytest.raises(ValueError, match="Unresolved source"):
        isolated(p.model_copy(update={"source_id": "other"}))
    for invalid in [
        {"usd": "-1.00"},
        {"unit": "EUR"},
        {"flow": "exports"},
        {"partner": "DEU"},
    ]:
        with pytest.raises(ValidationError):
            Observation.model_validate({**p.model_dump(), **invalid})


def test_revision_keeps_old_snapshot(tmp_path: Path) -> None:
    original = load_demo()
    lines = DEMO.read_text().splitlines()
    path = tmp_path / "reordered.csv"
    path.write_text("\n".join([lines[0], *reversed(lines[1:])]))
    assert load_demo(path).release == original.release
    path.write_text(path.read_text().replace("148800000000.00", "150000000000.00"))
    with pytest.raises(ValueError, match="new release ID"):
        load_demo(path)
    revised = load_demo(path, release_id="demo-v2")
    assert original.release.manifest_sha256 != revised.release.manifest_sha256
    assert revised.source("demo-p23").release_id == "demo-v2"
    assert series(revised, query(release="demo-v2")).rows[-1].share_pct == "12.500000"
    with pytest.raises(ValueError, match="Release mismatch"):
        series(revised, query())
    row = original.observation("DEU", "CHN", 2023)
    assert row is not None
    row.usd = "0.00"
    original.release.id = "other"
    assert series(original, query()).rows[-1].share_pct == "12.400000"
