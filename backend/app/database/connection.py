"""SQLAlchemy engine and transactional session management for SQLite & PostgreSQL."""
from __future__ import annotations

from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine as SAEngine
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings
from app.models.base import Base


class DatabaseManager:
    """Manages SQLAlchemy engine, schema initialization, and transactional sessions."""

    def __init__(self, database_url: str | None = None):
        self.url = database_url or get_settings().database_url
        if self.url.startswith("sqlite"):
            db_path = self.url.replace("sqlite:///", "", 1)
            if db_path and db_path != ":memory:":
                Path(db_path).parent.mkdir(parents=True, exist_ok=True)
            self.engine: SAEngine = create_engine(
                self.url,
                connect_args={"check_same_thread": False, "timeout": 30},
                future=True,
            )

            @event.listens_for(self.engine, "connect")
            def _set_sqlite_pragma(dbapi_conn, _record):
                cursor = dbapi_conn.cursor()
                cursor.execute("PRAGMA foreign_keys=ON")
                cursor.close()
        else:
            self.engine = create_engine(self.url, pool_pre_ping=True, future=True)

        self.SessionLocal = sessionmaker(bind=self.engine, autoflush=False, expire_on_commit=False, future=True)

    def create_tables(self) -> None:
        Base.metadata.create_all(self.engine)

    @contextmanager
    def session_scope(self) -> Iterator[Session]:
        """Transactional unit-of-work scope."""
        session = self.SessionLocal()
        try:
            yield session
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()


_default_manager: DatabaseManager | None = None


def get_db_manager(database_url: str | None = None) -> DatabaseManager:
    global _default_manager
    if database_url is not None:
        mgr = DatabaseManager(database_url)
        mgr.create_tables()
        return mgr
    if _default_manager is None:
        _default_manager = DatabaseManager()
        _default_manager.create_tables()
    return _default_manager
