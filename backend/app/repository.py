"""Persistence behind one repository interface.

DATABASE_URL selects the backend:
  sqlite:///data/infrapath.db                         (default, zero-install fallback)
  postgresql+psycopg://infrapath:infrapath@localhost:5432/infrapath   (Docker Compose, PostGIS image)

Static geography is loaded from the committed seed files in both cases;
spatial queries (snapping, proximity) run in Shapely in-process, so the two
backends behave identically. Only mutable records live in the database.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import (
    JSON, Boolean, Column, DateTime, Float, Integer, MetaData, String, Table, Text, create_engine, delete,
    func, insert, select, update,
)

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB = f"sqlite:///{(ROOT / 'data' / 'infrapath.db').as_posix()}"

md = MetaData()

reports = Table(
    "reports", md,
    Column("id", String(16), primary_key=True),
    Column("case_id", String(16), index=True),
    Column("asset_id", String(16), index=True),
    Column("category", String(32)),
    Column("lon", Float), Column("lat", Float),
    Column("gps_accuracy_m", Float),
    Column("photo", Boolean), Column("photo_path", String(200)), Column("phash", String(16)),
    Column("severity", Float), Column("severity_conf", Float), Column("model", String(64)),
    Column("reporter", String(64)), Column("reporter_valid_reports", Integer), Column("reporter_flagged", Boolean),
    Column("note", Text), Column("seeded", Boolean, default=False),
    Column("snap_distance_m", Float), Column("snap_rule", String(64)),
    Column("created_at", DateTime(timezone=True), index=True),
)
cases = Table(
    "cases", md,
    Column("id", String(16), primary_key=True),
    Column("asset_id", String(16), index=True),
    Column("category", String(32)),
    Column("status", String(16), default="open"),
    Column("created_at", DateTime(timezone=True)),
)
provisional = Table(
    "provisional_assets", md,
    Column("id", String(16), primary_key=True),
    Column("type", String(16)), Column("lon", Float), Column("lat", Float), Column("zone", String(16)),
    Column("props", JSON), Column("created_at", DateTime(timezone=True)),
)
policy_versions = Table(
    "policy_versions", md,
    Column("version", Integer, primary_key=True),
    Column("weights", JSON), Column("author", String(64)), Column("note", Text),
    Column("created_at", DateTime(timezone=True)),
)
overrides = Table(
    "overrides", md,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("asset_id", String(16), index=True),
    Column("from_rank", Integer), Column("to_rank", Integer),
    Column("reason", Text), Column("approver", String(64)), Column("author", String(64)),
    Column("weights_version", Integer),
    Column("created_at", DateTime(timezone=True)),
)
packages = Table(
    "packages", md,
    Column("id", String(16), primary_key=True),
    Column("params", JSON), Column("result", JSON),
    Column("created_at", DateTime(timezone=True)),
)
kv = Table("kv", md, Column("key", String(64), primary_key=True), Column("value", JSON))


def now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(d: datetime | None) -> datetime | None:
    if d is not None and d.tzinfo is None:
        return d.replace(tzinfo=timezone.utc)
    return d


class Repository:
    def __init__(self, url: str | None = None):
        self.url = url or os.environ.get("DATABASE_URL") or DEFAULT_DB
        if self.url.startswith("sqlite"):
            Path(self.url.replace("sqlite:///", "")).parent.mkdir(parents=True, exist_ok=True)
            self.engine = create_engine(self.url, connect_args={"check_same_thread": False})
        else:
            self.engine = create_engine(self.url, pool_pre_ping=True)
        md.create_all(self.engine)

    @property
    def backend(self) -> str:
        return "sqlite" if self.url.startswith("sqlite") else "postgres"

    # ---------------------------------------------------------------- reset
    def wipe(self) -> None:
        with self.engine.begin() as c:
            for t in (reports, cases, provisional, policy_versions, overrides, packages, kv):
                c.execute(delete(t))

    def bulk(self, table: Table, rows: list[dict]) -> None:
        if rows:
            with self.engine.begin() as c:
                c.execute(insert(table), rows)

    # ---------------------------------------------------------------- reads
    def all(self, table: Table, order=None) -> list[dict]:
        q = select(table)
        if order is not None:
            q = q.order_by(order)
        with self.engine.connect() as c:
            rows = [dict(r._mapping) for r in c.execute(q)]
        for r in rows:
            for k, v in r.items():
                if isinstance(v, datetime):
                    r[k] = _aware(v)
        return rows

    def reports(self) -> list[dict]:
        return self.all(reports, reports.c.created_at)

    def cases(self) -> list[dict]:
        return self.all(cases, cases.c.id)

    def provisional_assets(self) -> list[dict]:
        return self.all(provisional, provisional.c.id)

    def policy_versions(self) -> list[dict]:
        return self.all(policy_versions, policy_versions.c.version)

    def overrides(self) -> list[dict]:
        return self.all(overrides, overrides.c.id)

    def package(self, pid: str) -> dict | None:
        with self.engine.connect() as c:
            r = c.execute(select(packages).where(packages.c.id == pid)).first()
        return dict(r._mapping) if r else None

    def latest_package(self) -> dict | None:
        with self.engine.connect() as c:
            r = c.execute(select(packages).order_by(packages.c.created_at.desc())).first()
        return dict(r._mapping) if r else None

    def get(self, key: str, default=None):
        with self.engine.connect() as c:
            r = c.execute(select(kv.c.value).where(kv.c.key == key)).first()
        return r[0] if r else default

    def set(self, key: str, value) -> None:
        with self.engine.begin() as c:
            if c.execute(select(kv.c.key).where(kv.c.key == key)).first():
                c.execute(update(kv).where(kv.c.key == key).values(value=value))
            else:
                c.execute(insert(kv).values(key=key, value=value))

    # ---------------------------------------------------------------- writes
    def next_id(self, table: Table, prefix: str, width: int = 4) -> str:
        with self.engine.connect() as c:
            n = c.execute(select(func.count()).select_from(table)).scalar() or 0
        return f"{prefix}{n + 1:0{width}d}"

    def add(self, table: Table, row: dict) -> dict:
        with self.engine.begin() as c:
            res = c.execute(insert(table).values(**row))
            if table is overrides:
                row = {**row, "id": res.inserted_primary_key[0]}
        return row

    def set_case_status(self, case_id: str, status: str) -> None:
        with self.engine.begin() as c:
            c.execute(update(cases).where(cases.c.id == case_id).values(status=status))


def dumps(o) -> str:
    return json.dumps(o, default=str)
