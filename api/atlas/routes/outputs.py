import csv
from io import StringIO

from atlas.repository import Reader
from atlas.repository.postgres import public
from atlas.schemas import Evidence, EvidenceItem, EvidenceQuery, Series, SeriesRow


def evidence(reader: Reader, query: EvidenceQuery) -> Evidence:
    def item(code: str) -> EvidenceItem:
        row = reader.observation(query.reporter, code, query.year)
        if row is None:
            return EvidenceItem(
                code=code, usd=None, source_id=None, flags=[], reason="missing"
            )
        return EvidenceItem(
            code=code,
            usd=row.usd,
            source_id=row.source_id,
            flags=row.flags,
            reason=row.reason,
        )

    partner, world = item(query.partner), item("WLD")
    refs = dict.fromkeys([partner.source_id, world.source_id])
    return Evidence(
        release=reader.release,
        reporter=query.reporter,
        year=query.year,
        partner=partner,
        world=world,
        sources=[public(reader.source(ref)) for ref in refs if ref],
        method="100 × partner USD / world USD",
    )


def safe_text(value: str | None) -> str:
    if not value:
        return ""
    return (
        "'" + value
        if value.lstrip().startswith(("=", "+", "-", "@"))
        or value.startswith(("\t", "\r", "\n"))
        else value
    )


def export(reader: Reader, result: Series) -> str:
    def link(ref: str | None) -> str:
        return str(reader.source(ref).public_url or "") if ref else ""

    stream = StringIO(newline="")
    writer = csv.writer(stream)
    columns = [name for name in SeriesRow.model_fields if not name.endswith("_display")]
    writer.writerow(
        [
            "release_id",
            "mode",
            "unit",
            *columns,
            "partner_url",
            "world_url",
        ]
    )
    for row in result.rows:
        values = row.model_dump()
        for name in ("partner_ref", "world_ref"):
            values[name] = safe_text(values[name])
        writer.writerow(
            [
                safe_text(result.release.id),
                result.release.mode,
                result.unit,
                *(values[name] for name in columns),
                link(row.partner_ref),
                link(row.world_ref),
            ]
        )
    return stream.getvalue()
