import json

from sqlalchemy import Engine, text

from atlas.repository.memory import MemoryReader

# Approximate demo label positions, not political boundaries.
COUNTRIES = [
    ("DEU", "Germany", 51.2, 10.5),
    ("CHN", "China", 35.9, 104.2),
    ("NLD", "Netherlands", 52.1, 5.3),
    ("USA", "United States", 39.8, -98.6),
    ("POL", "Poland", 51.9, 19.1),
    ("FRA", "France", 46.2, 2.2),
]


def publish(db: Engine, snapshot: MemoryReader) -> str:
    release = snapshot.release
    if release.mode != "synthetic" or release.status != "published":
        raise ValueError("Expected a validated synthetic release")
    with db.begin() as conn:
        conn.execute(text("SELECT pg_advisory_xact_lock(432103)"))
        existing = conn.execute(
            text("SELECT id, status FROM release WHERE manifest_sha256=:digest"),
            {"digest": release.manifest_sha256},
        ).first()
        if existing:
            if existing.status != "published":
                raise ValueError("Cannot republish an inactive release")
            return str(existing.id)
        conn.execute(
            text("""
            INSERT INTO country VALUES (:code,:name,:lat,:lon) ON CONFLICT DO NOTHING
        """),
            [
                {"code": c, "name": n, "lat": lat, "lon": lon}
                for c, n, lat, lon in COUNTRIES
            ],
        )
        conn.execute(
            text("""
            INSERT INTO release (id,mode,provider,fetched_at,manifest_sha256,adapter_version,status)
            VALUES (:id,:mode,:provider,:fetched_at,:manifest_sha256,:adapter_version,'staged')
        """),
            release.model_dump(),
        )
        conn.execute(
            text("""
            INSERT INTO source (release_id,id,public_url,redacted_query,retrieved_at,
                                content_sha256,local_object_ref,license_note)
            VALUES (:release_id,:id,:public_url,:redacted_query,:retrieved_at,
                    :content_sha256,:local_object_ref,:license_note)
        """),
            [s.model_dump(mode="json") for s in snapshot.sources()],
        )
        conn.execute(
            text("""
            INSERT INTO observation (release_id,reporter,partner,year,usd,source_id,row_key,flags,reason)
            VALUES (:release_id,:reporter,:partner,:year,:usd,:source_id,:row_key,CAST(:flags AS jsonb),:reason)
        """),
            [
                dict(row.model_dump(), flags=json.dumps(row.flags))
                for row in snapshot.observations()
            ],
        )
        conn.execute(
            text("""
            UPDATE release SET status='published', published_at=:published_at WHERE id=:id
        """),
            release.model_dump(),
        )
        conn.execute(
            text("""
            INSERT INTO active_release (release_id) VALUES (:id)
            ON CONFLICT (singleton) DO UPDATE SET release_id=excluded.release_id
        """),
            {"id": release.id},
        )
    return release.id
