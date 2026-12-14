from functools import lru_cache
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import URL, Engine, create_engine

ROOT = Path(__file__).resolve().parents[3]


@lru_cache
def engine() -> Engine:
    password = (ROOT / ".env.atlas-db").read_text().strip()
    url = URL.create(
        "postgresql+psycopg",
        username="atlas",
        password=password,
        host="127.0.0.1",
        port=55432,
        database="atlas",
    )
    return create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 3})


def migrate(db: Engine) -> None:
    config = Config()
    config.set_main_option("script_location", str(ROOT / "api/migrations"))
    with db.begin() as conn:
        config.attributes["connection"] = conn
        command.upgrade(config, "head")
