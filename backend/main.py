import json
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Optional

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Depends, FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func
from sqlalchemy.orm import Session

from config import ORGS, POLL_INTERVAL_SECONDS
from db import Event, User, get_db, init_db
from poller import poll_all_orgs, poll_status
from rules import enrich_findings

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

scheduler = BackgroundScheduler()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    scheduler.add_job(poll_all_orgs, "interval", seconds=POLL_INTERVAL_SECONDS, id="poller")
    scheduler.start()
    logger.info("Poller started (every %ds) for %d orgs", POLL_INTERVAL_SECONDS, len(ORGS))
    yield
    scheduler.shutdown()


app = FastAPI(title="Claude DLP Dashboard", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _org_name(slug):
    return ORGS.get(slug, {}).get("name", slug or "Unknown")


@app.get("/api/health")
def health():
    return {"status": "ok", "poller_interval": POLL_INTERVAL_SECONDS, "orgs": len(ORGS)}


@app.get("/api/status")
def status(db: Session = Depends(get_db)):
    result = {}
    for slug in ORGS:
        ps = poll_status.get(slug, {"last_poll": None, "status": "pending", "events_ingested": 0})
        total = db.query(func.count(Event.id)).filter(Event.org_slug == slug).scalar() or 0
        critical = db.query(func.count(Event.id)).filter(Event.org_slug == slug, Event.risk_level == "critical").scalar() or 0
        high = db.query(func.count(Event.id)).filter(Event.org_slug == slug, Event.risk_level == "high").scalar() or 0
        users = db.query(func.count(func.distinct(Event.actor_user_id))).filter(Event.org_slug == slug, Event.actor_user_id != "").scalar() or 0
        latest = db.query(func.max(Event.created_at)).filter(Event.org_slug == slug).scalar()
        result[slug] = {
            "name": ORGS[slug]["name"],
            **ps,
            "total_events": total,
            "critical_events": critical,
            "high_events": high,
            "active_users": users,
            "latest_event": (latest.isoformat() + "Z") if latest else None,
        }
    return result


@app.get("/api/orgs")
def list_orgs():
    return [{"slug": slug, "name": org["name"]} for slug, org in ORGS.items()]


@app.get("/api/metrics")
def metrics(org: Optional[str] = Query(None), db: Session = Depends(get_db)):
    base = db.query(Event)
    if org:
        base = base.filter(Event.org_slug == org)

    total = base.count()
    critical = base.filter(Event.risk_level == "critical").count()
    uploads = base.filter(Event.activity_type == "claude_file_uploaded").count()
    sharing = base.filter(
        Event.activity_type.in_(["claude_project_sharing_updated", "claude_artifact_sharing_updated"])
    ).count()

    if org:
        active_users = (
            db.query(func.count(func.distinct(Event.actor_user_id)))
            .filter(Event.org_slug == org, Event.actor_user_id != "")
            .scalar() or 0
        )
    else:
        active_users = db.query(func.count(User.user_id)).scalar() or 0

    return {
        "total_events": total,
        "critical_events": critical,
        "file_uploads": uploads,
        "sharing_changes": sharing,
        "active_users": active_users,
    }


@app.get("/api/events")
def list_events(
    limit: int = Query(50, le=200),
    severity: Optional[str] = Query(None),
    after: Optional[str] = Query(None),
    before: Optional[str] = Query(None),
    org: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(Event).order_by(Event.created_at.desc())
    if org:
        q = q.filter(Event.org_slug == org)
    if severity:
        # Support comma-separated multi-select: "critical,high"
        levels = [s.strip() for s in severity.split(",") if s.strip()]
        if len(levels) == 1:
            q = q.filter(Event.risk_level == levels[0])
        else:
            q = q.filter(Event.risk_level.in_(levels))
    if after:
        after_dt = datetime.fromisoformat(after.replace("Z", "+00:00")).replace(tzinfo=None)
        q = q.filter(Event.created_at > after_dt)
    if before:
        before_dt = datetime.fromisoformat(before.replace("Z", "+00:00")).replace(tzinfo=None)
        q = q.filter(Event.created_at < before_dt)
    rows = q.limit(limit).all()
    return [
        {
            "id": e.id,
            "created_at": (e.created_at.isoformat() + "Z") if e.created_at else None,
            "actor_email": e.actor_email,
            "actor_user_id": e.actor_user_id,
            "activity_type": e.activity_type,
            "risk_score": e.risk_score,
            "risk_level": e.risk_level,
            "org_slug": e.org_slug,
            "org_name": _org_name(e.org_slug),
            "flagged": e.flagged,
            "reviewed": e.reviewed,
            "content_scanned": e.content_scanned or False,
            "content_findings": json.loads(e.content_findings) if e.content_findings else [],
        }
        for e in rows
    ]


@app.get("/api/events/{event_id}")
def get_event(event_id: str, db: Session = Depends(get_db)):
    e = db.query(Event).filter_by(id=event_id).first()
    if not e:
        return {"error": "not found"}, 404

    findings_list = json.loads(e.content_findings) if e.content_findings else []
    highlights = json.loads(e.content_highlights) if e.content_highlights else {}
    enriched = enrich_findings(findings_list) if findings_list else None

    # Actor context: recent activity for this user
    actor_context = None
    if e.actor_user_id:
        total = db.query(func.count(Event.id)).filter(Event.actor_user_id == e.actor_user_id).scalar() or 0
        flagged = db.query(func.count(Event.id)).filter(
            Event.actor_user_id == e.actor_user_id, Event.flagged == True
        ).scalar() or 0
        recent_24h = db.query(func.count(Event.id)).filter(
            Event.actor_user_id == e.actor_user_id,
            Event.created_at >= datetime.now(timezone.utc) - timedelta(hours=24),
        ).scalar() or 0
        user = db.query(User).filter_by(user_id=e.actor_user_id).first()
        actor_context = {
            "total_events": total,
            "flagged_events": flagged,
            "events_last_24h": recent_24h,
            "risk_score": user.risk_score if user else 0,
        }

    # Risk score breakdown
    base_score = 40 if e.activity_type == "claude_file_uploaded" else 10
    content_boost = enriched["total_boost"] if enriched else 0

    return {
        "id": e.id,
        "created_at": (e.created_at.isoformat() + "Z") if e.created_at else None,
        "organization_id": e.organization_id,
        "org_slug": e.org_slug,
        "org_name": _org_name(e.org_slug),
        "actor_email": e.actor_email,
        "actor_user_id": e.actor_user_id,
        "actor_ip": e.actor_ip,
        "activity_type": e.activity_type,
        "risk_score": e.risk_score,
        "risk_level": e.risk_level,
        "risk_breakdown": {
            "base": base_score,
            "content_boost": content_boost,
            "final": e.risk_score,
        },
        "raw_json": e.raw_json,
        "flagged": e.flagged,
        "reviewed": e.reviewed,
        "content_scanned": e.content_scanned or False,
        "content_findings": findings_list,
        "content_highlights": highlights,
        "content_enriched": enriched,
        "actor_context": actor_context,
    }


@app.post("/api/events/{event_id}/flag")
def flag_event(event_id: str, db: Session = Depends(get_db)):
    e = db.query(Event).filter_by(id=event_id).first()
    if not e:
        return {"error": "not found"}, 404
    e.reviewed = True
    db.commit()
    return {"status": "ok"}


@app.get("/api/users")
def list_users(org: Optional[str] = Query(None), db: Session = Depends(get_db)):
    if org:
        rows = (
            db.query(
                Event.actor_user_id,
                Event.actor_email,
                func.count(Event.id).label("total_events"),
                func.max(Event.risk_score).label("risk_score"),
                func.max(Event.created_at).label("last_seen"),
            )
            .filter(Event.org_slug == org, Event.actor_user_id != "")
            .group_by(Event.actor_user_id, Event.actor_email)
            .order_by(func.max(Event.risk_score).desc())
            .all()
        )
        return [
            {
                "user_id": r.actor_user_id,
                "email": r.actor_email,
                "total_events": r.total_events,
                "risk_score": r.risk_score,
                "last_seen": (r.last_seen.isoformat() + "Z") if r.last_seen else None,
            }
            for r in rows
        ]
    else:
        rows = db.query(User).order_by(User.risk_score.desc()).all()
        return [
            {
                "user_id": u.user_id,
                "email": u.email,
                "total_events": u.total_events,
                "risk_score": u.risk_score,
                "last_seen": (u.last_seen.isoformat() + "Z") if u.last_seen else None,
            }
            for u in rows
        ]


@app.get("/api/users/{user_id}")
def get_user_profile(
    user_id: str,
    org: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter_by(user_id=user_id).first()
    if not user:
        return {"error": "not found"}, 404

    eq = db.query(Event).filter_by(actor_user_id=user_id)
    if org:
        eq = eq.filter(Event.org_slug == org)
    events = eq.order_by(Event.created_at.desc()).limit(200).all()

    if org and events:
        total = len(events)
        max_risk = max(e.risk_score for e in events)
        last_seen = events[0].created_at
    else:
        total = user.total_events
        max_risk = user.risk_score
        last_seen = user.last_seen

    return {
        "user_id": user.user_id,
        "email": user.email,
        "total_events": total,
        "risk_score": max_risk,
        "last_seen": (last_seen.isoformat() + "Z") if last_seen else None,
        "events": [
            {
                "id": e.id,
                "created_at": (e.created_at.isoformat() + "Z") if e.created_at else None,
                "activity_type": e.activity_type,
                "risk_score": e.risk_score,
                "risk_level": e.risk_level,
                "actor_ip": e.actor_ip,
                "org_slug": e.org_slug,
                "org_name": _org_name(e.org_slug),
                "flagged": e.flagged,
                "reviewed": e.reviewed,
            }
            for e in events
        ],
    }


@app.get("/api/users/{user_id}/trend")
def user_risk_trend(user_id: str, org: Optional[str] = Query(None), db: Session = Depends(get_db)):
    """Daily max risk score for a user over the last 7 days."""
    since = datetime.now(timezone.utc) - timedelta(days=7)
    q = db.query(Event).filter(Event.actor_user_id == user_id, Event.created_at >= since)
    if org:
        q = q.filter(Event.org_slug == org)
    events = q.all()
    buckets = {}
    for e in events:
        if not e.created_at:
            continue
        day = e.created_at.strftime("%Y-%m-%d")
        buckets[day] = max(buckets.get(day, 0), e.risk_score)
    # Fill in missing days with 0
    result = []
    for i in range(7):
        d = (datetime.now(timezone.utc) - timedelta(days=6 - i)).strftime("%Y-%m-%d")
        result.append({"day": d, "risk": buckets.get(d, 0)})
    return result


@app.get("/api/event-types")
def event_type_breakdown(org: Optional[str] = Query(None), db: Session = Depends(get_db)):
    """Count events by activity_type for pie chart."""
    q = db.query(Event.activity_type, func.count(Event.id).label("count"))
    if org:
        q = q.filter(Event.org_slug == org)
    rows = q.group_by(Event.activity_type).order_by(func.count(Event.id).desc()).all()
    return [{"type": r.activity_type, "count": r.count} for r in rows]


@app.get("/api/activity-chart")
def activity_chart(org: Optional[str] = Query(None), db: Session = Depends(get_db)):
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    q = db.query(Event).filter(Event.created_at >= since)
    if org:
        q = q.filter(Event.org_slug == org)
    events = q.all()
    buckets = {}
    for e in events:
        if not e.created_at:
            continue
        hour_key = e.created_at.strftime("%Y-%m-%dT%H:00:00")
        if hour_key not in buckets:
            buckets[hour_key] = {"critical": 0, "high": 0, "medium": 0, "low": 0}
        buckets[hour_key][e.risk_level] += 1
    return [{"hour": k, **v} for k, v in sorted(buckets.items())]
