"""Immutable release data and a single default-release pointer."""

from alembic import op

revision = "001"
down_revision = None


def upgrade() -> None:
    op.execute("""
    CREATE TABLE country (
        code char(3) PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$' AND code <> 'WLD'),
        name text NOT NULL, lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
        lon double precision NOT NULL CHECK (lon BETWEEN -180 AND 180)
    );
    CREATE TABLE release (
        id text PRIMARY KEY, mode text NOT NULL CHECK (mode IN ('synthetic','observed')),
        provider text NOT NULL, fetched_at timestamptz NOT NULL, published_at timestamptz,
        manifest_sha256 char(64) UNIQUE NOT NULL, adapter_version text NOT NULL,
        status text NOT NULL CHECK (status IN ('staged','published','retired')),
        CHECK (status <> 'published' OR published_at IS NOT NULL)
    );
    CREATE TABLE active_release (
        singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
        release_id text NOT NULL REFERENCES release(id)
    );
    CREATE TABLE source (
        release_id text REFERENCES release(id), id text, public_url text,
        redacted_query text NOT NULL, retrieved_at timestamptz NOT NULL,
        content_sha256 char(64) NOT NULL, local_object_ref text NOT NULL,
        license_note text NOT NULL, PRIMARY KEY (release_id,id)
    );
    CREATE TABLE observation (
        release_id text REFERENCES release(id), reporter char(3) REFERENCES country(code),
        partner char(3) CHECK (partner <> reporter),
        country_partner char(3) GENERATED ALWAYS AS (nullif(partner,'WLD')) STORED REFERENCES country(code),
        year smallint CHECK (year BETWEEN 2010 AND 2023),
        usd numeric(24,2) CHECK (usd >= 0), source_id text NOT NULL,
        row_key text NOT NULL, flags jsonb NOT NULL, reason text,
        CHECK ((usd IS NULL) = (reason IS NOT NULL)),
        CHECK (reason IN ('suppressed','unavailable')),
        PRIMARY KEY (release_id,reporter,partner,year),
        FOREIGN KEY (release_id,source_id) REFERENCES source(release_id,id)
    );
    CREATE INDEX comparison ON observation (release_id,reporter,year,partner);
    """)


def downgrade() -> None:
    op.execute("DROP TABLE observation, source, active_release, release, country")
