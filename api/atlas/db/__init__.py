import os
from functools import lru_cache
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import URL, Engine, create_engine

ROOT = Path(__file__).resolve().parents[3]


@lru_cache
def engine() -> Engine:
    password = (
        Path(os.getenv("ATLAS_DB_PASSWORD_FILE", str(ROOT / ".env.atlas-db")))
        .read_text()
        .strip()
    )
    url = URL.create(
        "postgresql+psycopg",
        username=os.getenv("ATLAS_DB_USER", "atlas"),
        password=password,
        host=os.getenv("ATLAS_DB_HOST", "127.0.0.1"),
        port=int(os.getenv("ATLAS_DB_PORT", "55432")),
        database=os.getenv("ATLAS_DB_NAME", "atlas"),
    )
    return create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 3})


def migrate(db: Engine) -> None:
    config = Config()
    config.set_main_option("script_location", str(ROOT / "api/migrations"))
    with db.begin() as conn:
        config.attributes["connection"] = conn
        command.upgrade(config, "head")
