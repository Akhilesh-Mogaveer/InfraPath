"""Persistence behind one repository interface.

DATABASE_URL selects the backend:
  sqlite:///data/infrapath.db                         (default, zero-install fallback)
  postgresql+psycopg://infrapath:infrapath@localhost:5432/infrapath   (Docker Compose, PostGIS image)

Static geography is loaded from the committed seed files in both cases;
spatial queries (snapping, proximity) run in Shapely in-process, so the two
backends behave identically. Only mutable records live in the database.
"""
from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import (
    JSON, Boolean, Column, DateTime, Float, Integer, MetaData, String, Table, Text, create_engine, delete,
    func, insert, inspect, select, text, update,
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
# F7: never overwritten. Saving weights appends the next version.
policy_versions = Table(
    "policy_versions", md,
    Column("version", Integer, primary_key=True),
    Column("weights_json", JSON), Column("previous_weights_json", JSON),
    Column("rain_threshold_mm", Float),
    Column("updated_by", String(64)), Column("note", Text),
    Column("created_at", DateTime(timezone=True)),
)
# F7: append-only audit ledger. Each entry carries the SHA-256 of its fields and the previous
# entry's hash, so any edit to a stored row breaks the chain from that row on.
overrides = override_ledger = Table(
    "override_ledger", md,
    Column("seq", Integer, primary_key=True, autoincrement=False),
    Column("override_id", String(12), unique=True, nullable=False),
    Column("kind", String(8), nullable=False),            # "override" or "revert"
    Column("reverts", String(12)),                         # override_id a revert undoes
    Column("asset_id", String(16), index=True, nullable=False),
    Column("original_rank", Integer, nullable=False), Column("new_rank", Integer, nullable=False),
    Column("original_priority", Float), Column("original_index_100", Integer),
    Column("policy_version", Integer, nullable=False),
    Column("reason", Text, nullable=False), Column("approver", String(64), nullable=False),
    Column("actor_role", String(32), nullable=False),
    Column("package_id", String(16)),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("prev_hash", String(64), nullable=False), Column("entry_hash", String(64), nullable=False),
)
APPEND_ONLY = ("override_ledger", "policy_versions", "workflow_events")
GENESIS_HASH = "0" * 64
HASHED_FIELDS = ("seq", "override_id", "kind", "reverts", "asset_id", "original_rank", "new_rank",
                 "original_priority", "original_index_100", "policy_version", "reason", "approver",
                 "actor_role", "package_id", "created_at", "prev_hash")


class AppendOnlyError(RuntimeError):
    """Raised when code tries to change or remove an append-only record."""


def entry_hash(row: dict) -> str:
    def norm(v):
        if isinstance(v, datetime):
            return _aware(v).astimezone(timezone.utc).isoformat()
        if isinstance(v, float):
            return round(v, 6)
        return v
    payload = json.dumps({k: norm(row.get(k)) for k in HASHED_FIELDS}, sort_keys=True, ensure_ascii=False,
                         separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _guard_ddl(dialect: str) -> list[str]:
    if dialect == "postgresql":
        out = ["""CREATE OR REPLACE FUNCTION infrapath_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP;
END; $$ LANGUAGE plpgsql"""]
        for t in APPEND_ONLY:
            out += [f"DROP TRIGGER IF EXISTS {t}_append_only ON {t}",
                    f"CREATE TRIGGER {t}_append_only BEFORE UPDATE OR DELETE ON {t} "
                    f"FOR EACH ROW EXECUTE FUNCTION infrapath_append_only()"]
        return out
    out = []
    for t in APPEND_ONLY:
        for op in ("UPDATE", "DELETE"):
            out.append(f"CREATE TRIGGER IF NOT EXISTS {t}_no_{op.lower()} BEFORE {op} ON {t} "
                       f"BEGIN SELECT RAISE(ABORT, '{t} is append-only: {op} is not allowed'); END")
    return out
packages = Table(
    "packages", md,
    Column("id", String(16), primary_key=True),
    Column("params", JSON), Column("result", JSON),
    Column("created_at", DateTime(timezone=True)),
)
kv = Table("kv", md, Column("key", String(64), primary_key=True), Column("value", JSON))

# Accounts for the sign-in pages. Passwords are stored only as salted PBKDF2-SHA256 hashes.
users = Table(
    "users", md,
    Column("id", String(16), primary_key=True),
    Column("name", String(120)), Column("email", String(200), unique=True, index=True), Column("phone", String(32)),
    Column("role", String(16)), Column("department", String(120)),
    Column("salt", String(64)), Column("pw_hash", String(128)),
    Column("created_at", DateTime(timezone=True)),
)
sessions = Table(
    "sessions", md,
    Column("token", String(64), primary_key=True),
    Column("user_id", String(16), index=True),
    Column("created_at", DateTime(timezone=True)),
)
# Every status change on a grievance, maintenance task or emergency, in order. Never edited:
# the current state of anything is its latest event.
workflow_events = Table(
    "workflow_events", md,
    Column("seq", Integer, primary_key=True, autoincrement=True),
    Column("kind", String(16), index=True),       # grievance | task | incident
    Column("ref", String(32), index=True),        # case id, asset id or incident id
    Column("status", String(32)), Column("action", Text),
    Column("actor", String(120)), Column("actor_role", String(16)),
    Column("department", String(120)), Column("officer", String(120)), Column("team", String(16)),
    Column("note", Text), Column("photo_path", String(200)), Column("data", JSON),
    Column("created_at", DateTime(timezone=True), index=True),
)
inspections = Table(
    "inspections", md,
    Column("id", String(16), primary_key=True),
    Column("asset_id", String(16), index=True), Column("case_id", String(16)),
    Column("file_name", String(200)), Column("photo_path", String(200)), Column("phash", String(16)),
    Column("severity", Float), Column("confidence", Float), Column("model", String(64)),
    Column("quality", JSON), Column("actor", String(120)),
    Column("created_at", DateTime(timezone=True), index=True),
)
# Emergencies registered by staff; the ones raised by the rain forecast are derived from the scores.
incidents = Table(
    "incidents", md,
    Column("id", String(16), primary_key=True),
    Column("title", String(200)), Column("type", String(32)), Column("severity", String(16)),
    Column("location", String(200)), Column("zone", String(16)), Column("lon", Float), Column("lat", Float),
    Column("description", Text), Column("affected_people", Integer),
    Column("safety", Integer), Column("importance", Integer), Column("access", Integer),
    Column("asset_id", String(16)), Column("actor", String(120)),
    Column("created_at", DateTime(timezone=True)),
)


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
        self._migrate()
        md.create_all(self.engine)
        self._install_guards()

    def _migrate(self) -> None:
        """Demo databases from before F7 had a mutable overrides table and no previous-weights column.
        They hold only seeded demo data, so they are rebuilt rather than migrated."""
        insp = inspect(self.engine)
        names = set(insp.get_table_names())
        stale = "overrides" in names or (
            "policy_versions" in names and "weights_json" not in {c["name"] for c in insp.get_columns("policy_versions")})
        if stale:
            with self.engine.begin() as c:
                for t in ("overrides", "override_ledger", "policy_versions"):
                    c.execute(text(f"DROP TABLE IF EXISTS {t}"))

    def _install_guards(self) -> None:
        dialect = self.engine.dialect.name
        with self.engine.begin() as c:
            for stmt in _guard_ddl(dialect):
                c.execute(text(stmt))

    @property
    def backend(self) -> str:
        return "sqlite" if self.url.startswith("sqlite") else "postgres"

    # ---------------------------------------------------------------- reset
    def wipe(self) -> None:
        """Demo reset. The append-only tables are never edited row by row: Postgres truncates them
        (row triggers do not fire on TRUNCATE) and SQLite drops and recreates them with their guards.
        A production deployment would not expose demo reset."""
        with self.engine.begin() as c:
            for t in (reports, cases, provisional, packages, kv, inspections, incidents):
                c.execute(delete(t))
            if self.engine.dialect.name == "postgresql":
                c.execute(text("TRUNCATE override_ledger, policy_versions, workflow_events"))
            else:
                for t in (override_ledger, policy_versions, workflow_events):
                    t.drop(c, checkfirst=True)
                    t.create(c)
        self._install_guards()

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
        rows = self.all(policy_versions, policy_versions.c.version)
        for r in rows:  # short names used across the engine
            r["weights"] = r["weights_json"]
            r["author"] = r["updated_by"]
        return rows

    def ledger(self) -> list[dict]:
        return self.all(override_ledger, override_ledger.c.seq)

    overrides = ledger

    def packages(self) -> list[dict]:
        with self.engine.connect() as c:
            rows = c.execute(select(packages.c.id, packages.c.params, packages.c.created_at)
                             .order_by(packages.c.created_at.desc())).all()
        return [{"id": r[0], "params": r[1], "created_at": _aware(r[2])} for r in rows]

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
        if table is override_ledger:
            raise AppendOnlyError("Use append_ledger() so the entry joins the hash chain.")
        if table is policy_versions:
            # Older callers pass {version, weights, author, created_at}: route them through the versioned path
            # so previous weights are recorded and the version number cannot be chosen by the caller.
            return self.add_policy_version(weights=row.get("weights") or row["weights_json"],
                                           updated_by=row.get("author") or row.get("updated_by") or "Commissioner",
                                           note=row.get("note", ""), created_at=row.get("created_at") or now())
        with self.engine.begin() as c:
            c.execute(insert(table).values(**row))
        return row

    def add_policy_version(self, *, weights: dict, updated_by: str, note: str, created_at: datetime) -> dict:
        with self.engine.begin() as c:
            last = c.execute(select(policy_versions).order_by(policy_versions.c.version.desc())).first()
            row = {"version": (last.version + 1) if last else 1, "weights_json": weights,
                   "previous_weights_json": last.weights_json if last else None,
                   "rain_threshold_mm": weights.get("rain_threshold_mm"), "updated_by": updated_by,
                   "note": note, "created_at": created_at}
            c.execute(insert(policy_versions).values(**row))
        return row

    def append_ledger(self, entry: dict) -> dict:
        """Append one entry: assign the next OVR id, link it to the previous hash and hash it.
        Runs in one transaction so two writers cannot fork the chain."""
        with self.engine.begin() as c:
            last = c.execute(select(override_ledger.c.seq, override_ledger.c.entry_hash)
                             .order_by(override_ledger.c.seq.desc())).first()
            seq = (last.seq + 1) if last else 1
            row = {"reverts": None, "package_id": None, **entry, "seq": seq, "override_id": f"OVR-{seq:04d}",
                   "prev_hash": last.entry_hash if last else GENESIS_HASH}
            row["entry_hash"] = entry_hash(row)
            c.execute(insert(override_ledger).values(**row))
        return row

    def verify_ledger(self) -> dict:
        prev = GENESIS_HASH
        rows = self.ledger()
        for i, r in enumerate(rows):
            if r["prev_hash"] != prev or entry_hash(r) != r["entry_hash"]:
                return {"valid": False, "checked": len(rows), "first_bad": r["override_id"], "position": i + 1}
            prev = r["entry_hash"]
        return {"valid": True, "checked": len(rows), "head": prev}

    def verify_ledger_steps(self) -> list[dict]:
        """The same check as verify_ledger, entry by entry, so a person can watch the chain being checked."""
        prev = GENESIS_HASH
        out = []
        for r in self.ledger():
            recomputed = entry_hash(r)
            out.append({"override_id": r["override_id"], "kind": r["kind"], "asset_id": r["asset_id"],
                        "expected_prev": prev, "prev_hash": r["prev_hash"], "stored_hash": r["entry_hash"],
                        "recomputed_hash": recomputed, "link_ok": r["prev_hash"] == prev,
                        "hash_ok": recomputed == r["entry_hash"]})
            prev = r["entry_hash"]
        return out

    def update_row(self, table: Table, where, values: dict) -> None:
        """The only generic update path. Append-only tables refuse it in the application too,
        so the rule holds even on a database without the trigger."""
        if table.name in APPEND_ONLY:
            raise AppendOnlyError(f"{table.name} is append-only: UPDATE is not allowed")
        with self.engine.begin() as c:
            c.execute(update(table).where(where).values(**values))

    def delete_rows(self, table: Table, where) -> None:
        if table.name in APPEND_ONLY:
            raise AppendOnlyError(f"{table.name} is append-only: DELETE is not allowed")
        with self.engine.begin() as c:
            c.execute(delete(table).where(where))

    def set_case_status(self, case_id: str, status: str) -> None:
        with self.engine.begin() as c:
            c.execute(update(cases).where(cases.c.id == case_id).values(status=status))


def dumps(o) -> str:
    return json.dumps(o, default=str)
