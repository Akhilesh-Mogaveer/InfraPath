"""Accounts and sessions for the sign-in pages.

Passwords are kept only as salted PBKDF2-SHA256 hashes. A session is a random bearer token stored
server-side, so signing out ends it everywhere. Demo accounts are seeded on start-up; this is a demo
login, not a municipal identity system, and the existing read-only endpoints stay open.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy import delete, insert, select

from .repository import now, sessions, users

ITERATIONS = 120_000
ROLES = ("citizen", "engineer", "commissioner")

# Demo accounts, as on the redesign branch. Their shared password is documented on the sign-in pages.
DEMO_PASSWORD = "password123"
DEMO_USERS = [
    {"id": "USR-CIT-01", "name": "Rohan Prabhu", "email": "citizen@infrapath.demo", "role": "citizen", "department": None, "phone": None},
    {"id": "USR-ENG-01", "name": "R. Kulkarni", "email": "engineer@infrapath.demo", "role": "engineer",
     "department": "Roads & Highways Department", "phone": None},
    {"id": "USR-COM-01", "name": "Commissioner Office", "email": "commissioner@infrapath.demo", "role": "commissioner",
     "department": "Municipal Corporation HQ", "phone": None},
]


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), ITERATIONS).hex()
    return salt, digest


def _public(u: dict) -> dict:
    return {"id": u["id"], "name": u["name"], "email": u["email"], "phone": u.get("phone"),
            "role": u["role"], "department": u.get("department")}


class Accounts:
    def __init__(self, repo):
        self.repo = repo

    def seed(self) -> None:
        with self.repo.engine.begin() as c:
            have = {r[0] for r in c.execute(select(users.c.email))}
            for u in DEMO_USERS:
                if u["email"] not in have:
                    salt, h = hash_password(DEMO_PASSWORD)
                    c.execute(insert(users).values(**u, salt=salt, pw_hash=h, created_at=now()))

    def by_email(self, email: str) -> dict | None:
        with self.repo.engine.connect() as c:
            r = c.execute(select(users).where(users.c.email == email.strip().lower())).mappings().first()
            return dict(r) if r else None

    def by_token(self, token: str | None) -> dict | None:
        if not token:
            return None
        with self.repo.engine.connect() as c:
            s = c.execute(select(sessions).where(sessions.c.token == token)).mappings().first()
            if not s:
                return None
            u = c.execute(select(users).where(users.c.id == s["user_id"])).mappings().first()
            return dict(u) if u else None

    def open_session(self, user_id: str) -> str:
        token = secrets.token_urlsafe(32)
        with self.repo.engine.begin() as c:
            c.execute(insert(sessions).values(token=token, user_id=user_id, created_at=now()))
        return token

    def close_session(self, token: str) -> None:
        with self.repo.engine.begin() as c:
            c.execute(delete(sessions).where(sessions.c.token == token))

    def create_citizen(self, name: str, email: str, phone: str, password: str) -> dict:
        with self.repo.engine.begin() as c:
            n = len(list(c.execute(select(users.c.id).where(users.c.role == "citizen")))) + 1
            uid = f"USR-CIT-{n:02d}"
            while c.execute(select(users.c.id).where(users.c.id == uid)).first():
                n += 1
                uid = f"USR-CIT-{n:02d}"
            salt, h = hash_password(password)
            row = {"id": uid, "name": name.strip(), "email": email.strip().lower(), "phone": phone.strip() or None,
                   "role": "citizen", "department": None, "salt": salt, "pw_hash": h, "created_at": now()}
            c.execute(insert(users).values(**row))
        return row


_accounts: Accounts | None = None


def accounts() -> Accounts:
    global _accounts
    if _accounts is None:
        from .main import E
        _accounts = Accounts(E().repo)
        _accounts.seed()
    return _accounts


def bearer(authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return None


def current_user(authorization: str | None, roles: tuple[str, ...] | None = None) -> dict:
    """The signed-in user, or 401. With roles, 403 for anyone else."""
    u = accounts().by_token(bearer(authorization))
    if not u:
        raise HTTPException(401, "Sign in to do this.")
    if roles and u["role"] not in roles:
        raise HTTPException(403, "Your account cannot do this.")
    return u


router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginIn(BaseModel):
    email: str
    password: str
    portal: str | None = None      # "citizen" or "authority"
    role: str | None = None        # authority portal: engineer or commissioner view


class RegisterIn(BaseModel):
    name: str
    email: str
    phone: str = ""
    password: str


@router.post("/login")
def login(b: LoginIn):
    u = accounts().by_email(b.email)
    if not u:
        raise HTTPException(401, "No account found with that email address.")
    _, h = hash_password(b.password, u["salt"])
    if not hmac.compare_digest(h, u["pw_hash"]):
        raise HTTPException(401, "Incorrect password. Please try again.")
    if b.portal == "citizen" and u["role"] != "citizen":
        raise HTTPException(403, "This account is an Authority account. Please use Authority Login.")
    if b.portal == "authority" and u["role"] == "citizen":
        raise HTTPException(403, "Citizen accounts cannot access the Authority Portal. Use Citizen Login.")
    view = b.role if b.portal == "authority" and b.role in ("engineer", "commissioner") else u["role"]
    return {"token": accounts().open_session(u["id"]), "user": {**_public(u), "view": view}}


@router.post("/register")
def register(b: RegisterIn):
    if len(b.name.strip()) < 2:
        raise HTTPException(422, "Enter your full name.")
    if "@" not in b.email or "." not in b.email.split("@")[-1]:
        raise HTTPException(422, "Enter a valid email address.")
    if len(b.password) < 8:
        raise HTTPException(422, "Use at least 8 characters for your password.")
    if accounts().by_email(b.email):
        raise HTTPException(409, "An account with this email already exists.")
    u = accounts().create_citizen(b.name, b.email, b.phone, b.password)
    return {"token": accounts().open_session(u["id"]), "user": {**_public(u), "view": "citizen"}}


@router.get("/me")
def me(authorization: str | None = Header(None)):
    return {"user": _public(current_user(authorization))}


@router.post("/logout")
def logout(authorization: str | None = Header(None)):
    t = bearer(authorization)
    if t:
        accounts().close_session(t)
    return {"ok": True}


class ForgotIn(BaseModel):
    email: str


@router.post("/forgot")
def forgot(b: ForgotIn):
    # The demo sends no email; it says so rather than pretending.
    if not accounts().by_email(b.email):
        raise HTTPException(404, "No registered account matches this email address.")
    return {"ok": True, "message": "This demo does not send email. Ask an administrator to reset the password; "
                                   f"demo accounts use “{DEMO_PASSWORD}”."}
