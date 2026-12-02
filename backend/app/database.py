from collections.abc import AsyncGenerator
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from .config import DATABASE_URL


class Base(DeclarativeBase):
    pass


connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_async_engine(
    DATABASE_URL,
    echo=False,
    future=True,
    connect_args=connect_args,
)

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()


AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session


async def init_db() -> None:
    from sqlalchemy import text
    from . import models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        try:
            await conn.execute(
                text(
                    "ALTER TABLE exercise_projects ADD COLUMN visitor_access_code VARCHAR(64) NOT NULL DEFAULT ''"
                )
            )
        except Exception:
            pass
        try:
            await conn.execute(
                text(
                    "ALTER TABLE participating_units ADD COLUMN controller_ids_json TEXT NOT NULL DEFAULT '[]'"
                )
            )
        except Exception:
            pass
        try:
            await conn.execute(
                text(
                    "ALTER TABLE scenes ADD COLUMN participating_unit_ids_json TEXT NOT NULL DEFAULT '[]'"
                )
            )
        except Exception:
            pass
        try:
            await conn.execute(
                text(
                    "ALTER TABLE participating_units ADD COLUMN group_type VARCHAR(16) NOT NULL DEFAULT 'blue'"
                )
            )
        except Exception:
            pass
        try:
            await conn.execute(
                text(
                    "ALTER TABLE participating_units ADD COLUMN is_control_group BOOLEAN NOT NULL DEFAULT 0"
                )
            )
        except Exception:
            pass
