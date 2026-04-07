from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Integer,
    String,
    Text,
    create_engine,
    inspect,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from config import DB_URL, ORGS

logger = logging.getLogger(__name__)

engine = create_engine(DB_URL, connect_args={"check_same_thread": False} if "sqlite" in DB_URL else {})
SessionLocal = sessionmaker(bind=engine)


class Base(DeclarativeBase):
    pass


class Event(Base):
    __tablename__ = "events"

    id = Column(String, primary_key=True)
    created_at = Column(DateTime, index=True)
    organization_id = Column(String, index=True)
    org_slug = Column(String, index=True)
    actor_email = Column(String, index=True)
    actor_user_id = Column(String, index=True)
    actor_ip = Column(String)
    activity_type = Column(String, index=True)
    risk_score = Column(Integer, index=True)
    risk_level = Column(String, index=True)
    raw_json = Column(Text)
    flagged = Column(Boolean, default=False)
    reviewed = Column(Boolean, default=False)
    content_findings = Column(Text)
    content_scanned = Column(Boolean, default=False)
    content_highlights = Column(Text)


class User(Base):
    __tablename__ = "users"

    user_id = Column(String, primary_key=True)
    email = Column(String)
    total_events = Column(Integer, default=0)
    risk_score = Column(Integer, default=0)
    last_seen = Column(DateTime)


class PollerState(Base):
    __tablename__ = "poller_state"

    key = Column(String, primary_key=True)
    value = Column(String)


def _migrate():
    """Run lightweight migrations for schema changes."""
    insp = inspect(engine)
    if not insp.has_table("events"):
        return

    columns = [c["name"] for c in insp.get_columns("events")]
    if "org_slug" not in columns:
        logger.info("Migrating: adding org_slug column to events")
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE events ADD COLUMN org_slug VARCHAR"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS ix_events_org_slug ON events (org_slug)"))
            # Backfill: assign first configured org slug to existing events
            first_slug = next(iter(ORGS), "default")
            conn.execute(text("UPDATE events SET org_slug = :slug WHERE org_slug IS NULL"), {"slug": first_slug})

    if "content_findings" not in columns:
        logger.info("Migrating: adding content scan columns to events")
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE events ADD COLUMN content_findings TEXT"))
            conn.execute(text("ALTER TABLE events ADD COLUMN content_scanned BOOLEAN DEFAULT 0"))

    if "content_highlights" not in columns:
        logger.info("Migrating: adding content_highlights column to events")
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE events ADD COLUMN content_highlights TEXT"))

    # Migrate single-org cursor to namespaced key
    with SessionLocal() as db:
        old = db.query(PollerState).filter_by(key="last_id").first()
        if old:
            first_slug = next(iter(ORGS), "default")
            new_key = f"last_id:{first_slug}"
            existing = db.query(PollerState).filter_by(key=new_key).first()
            if not existing:
                db.add(PollerState(key=new_key, value=old.value))
            db.delete(old)
            db.commit()
            logger.info("Migrated cursor last_id -> %s", new_key)


def init_db():
    Base.metadata.create_all(bind=engine)
    _migrate()


def get_db() -> Session:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_cursor(org_slug: str) -> Optional[str]:
    key = f"last_id:{org_slug}"
    with SessionLocal() as db:
        row = db.query(PollerState).filter_by(key=key).first()
        return row.value if row else None


def set_cursor(org_slug: str, cursor: str):
    key = f"last_id:{org_slug}"
    with SessionLocal() as db:
        row = db.query(PollerState).filter_by(key=key).first()
        if row:
            row.value = cursor
        else:
            db.add(PollerState(key=key, value=cursor))
        db.commit()


def upsert_user(db: Session, user_id: str, email: str, risk_score: int):
    user = db.query(User).filter_by(user_id=user_id).first()
    now = datetime.now(timezone.utc)
    if user:
        user.total_events += 1
        user.risk_score = max(user.risk_score, risk_score)
        user.last_seen = now
    else:
        db.add(User(
            user_id=user_id,
            email=email,
            total_events=1,
            risk_score=risk_score,
            last_seen=now,
        ))
