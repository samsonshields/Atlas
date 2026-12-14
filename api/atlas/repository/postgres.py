"""Read a consistent published snapshot for the small synthetic demo."""

from collections import defaultdict

from sqlalchemy import Connection, text

from atlas.repository.memory import MemoryReader
from atlas.schemas import (
    Catalog,
    Country,
    Coverage,
    Observation,
    PublicSource,
    Release,
    Source,
)


def active(conn: Connection) -> str | None:
    value = conn.scalar(
        text("""
        SELECT r.id FROM active_release a JOIN release r ON r.id=a.release_id
        WHERE r.status='published'
    """)
    )

    return str(value) if value else None


def resolve(conn: Connection, release_id: str) -> Release | None:
    row = (
        conn.execute(
            text("""
        SELECT * FROM release WHERE id=:id AND status <> 'staged'
    """),
            {"id": release_id},
        )
        .mappings()
        .one_or_none()
    )
    return Release.model_validate(row) if row else None


def snapshot(conn: Connection, release: Release) -> MemoryReader:
    params = {"id": release.id}
    sources = [
        Source.model_validate(row)
        for row in conn.execute(
            text("""
        SELECT * FROM source WHERE release_id=:id ORDER BY id
    """),
            params,
        ).mappings()
    ]
    observations = [
        Observation.model_validate(row)
        for row in conn.execute(
            text("""
        SELECT release_id, reporter, partner, year, usd::text AS usd, source_id,
               row_key, flags, reason
        FROM observation WHERE release_id=:id ORDER BY reporter,partner,year
    """),
            params,
        ).mappings()
    ]
    pairs = {(r.reporter, r.partner) for r in observations if r.partner != "WLD"}
    return MemoryReader(release, pairs, sources, observations)


def public(source: Source) -> PublicSource:
    return PublicSource.model_validate(
        source.model_dump(exclude={"local_object_ref", "redacted_query"})
    )


def catalog(conn: Connection, reader: MemoryReader, default: str) -> Catalog:
    releases = [
        Release.model_validate(row)
        for row in conn.execute(
            text("""
        SELECT * FROM release WHERE status <> 'staged' ORDER BY published_at DESC,id
    """)
        ).mappings()
    ]
    countries = {
        row["code"]: Country.model_validate(row)
        for row in conn.execute(text("SELECT * FROM country")).mappings()
    }
    partners: dict[str, set[str]] = defaultdict(set)
    years: dict[str, set[int]] = defaultdict(set)
    for row in reader.observations():
        years[row.reporter].add(row.year)
        if row.partner != "WLD":
            partners[row.reporter].add(row.partner)
    return Catalog(
        default_release_id=default,
        release=reader.release,
        releases=releases,
        coverage=[
            Coverage(
                reporter=countries[code],
                partners=[countries[p] for p in sorted(partners[code])],
                years=sorted(years[code]),
            )
            for code in sorted(partners)
        ],
        sources=[public(s) for s in reader.sources()],
    )
