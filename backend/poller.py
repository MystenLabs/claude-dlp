import json
import logging
import time
from datetime import datetime, timezone

import httpx

from config import ANTHROPIC_BASE_URL, ORGS
from db import Event, SessionLocal, get_cursor, set_cursor, upsert_user
from risk import content_risk_boost, risk_level, risk_score
from scanner import scan_chat, scan_file

logger = logging.getLogger(__name__)

MAX_RETRIES = 5
BASE_DELAY = 2
IGNORED_TYPES = {"compliance_api_accessed"}

# Tracks last poll results per org
poll_status = {}


def poll_all_orgs():
    for slug, org in ORGS.items():
        try:
            poll_once(slug, org["key"])
        except Exception:
            logger.exception("Failed polling org %s", slug)
            poll_status[slug] = {
                "last_poll": datetime.utcnow().isoformat() + "Z",
                "status": "error",
                "events_ingested": 0,
            }


FETCH_ERROR = "__error__"


def _fetch_page(api_key, params):
    """Fetch a single page from the Compliance API with retry logic.
    Returns parsed JSON on success, FETCH_ERROR string on failure, None should not occur."""
    headers = {"x-api-key": api_key}
    retries = 0
    while True:
        try:
            resp = httpx.get(
                f"{ANTHROPIC_BASE_URL}/v1/compliance/activities",
                headers=headers,
                params=params,
                timeout=300,
            )
            if resp.status_code == 429:
                retries += 1
                if retries > MAX_RETRIES:
                    return FETCH_ERROR
                delay = BASE_DELAY * (2 ** (retries - 1))
                logger.warning("Rate limited, sleeping %ds", delay)
                time.sleep(delay)
                continue
            resp.raise_for_status()
            return resp.json()
        except (httpx.HTTPStatusError, httpx.RequestError) as e:
            logger.error("API error: %s", e)
            return FETCH_ERROR


def _ingest_activities(org_slug, api_key, activities):
    """Process and store a list of activities. Returns count ingested."""
    db = SessionLocal()
    count = 0
    try:
        for activity in activities:
            event_id = activity.get("id", "")
            if not event_id:
                continue
            if activity.get("type", "") in IGNORED_TYPES:
                continue
            if db.query(Event).filter_by(id=event_id).first():
                continue

            score = risk_score(activity)
            actor = activity.get("actor", {})
            activity_type = activity.get("type", "")

            # Content inspection
            content_findings = []
            content_highlights = {}
            content_scanned = False

            if activity_type == "claude_file_uploaded":
                file_id = activity.get("claude_file_id", "")
                if file_id:
                    result = scan_file(api_key, file_id)
                    content_findings = result.get("findings", [])
                    content_highlights = result.get("highlights", {})
                    content_scanned = True
                    logger.info("[%s] File scan %s: %d findings", org_slug, file_id, len(content_findings))

            elif score >= 60 and activity.get("claude_chat_id"):
                chat_id = activity["claude_chat_id"]
                result = scan_chat(api_key, chat_id)
                content_findings = result.get("findings", [])
                content_highlights = result.get("highlights", {})
                content_scanned = True
                logger.info("[%s] Chat scan %s: %d findings", org_slug, chat_id, len(content_findings))

            if content_findings:
                score = min(100, score + content_risk_boost(content_findings))

            level = risk_level(score)

            created_str = activity.get("created_at", "")
            try:
                created_dt = datetime.fromisoformat(created_str.replace("Z", "+00:00"))
            except (ValueError, AttributeError):
                created_dt = datetime.now(timezone.utc)

            event = Event(
                id=event_id,
                created_at=created_dt,
                organization_id=activity.get("organization_id") or "",
                org_slug=org_slug,
                actor_email=actor.get("email_address", ""),
                actor_user_id=actor.get("user_id", ""),
                actor_ip=actor.get("ip_address", ""),
                activity_type=activity_type,
                risk_score=score,
                risk_level=level,
                raw_json=json.dumps(activity),
                flagged=level in ("critical", "high"),
                reviewed=False,
                content_findings=json.dumps(content_findings) if content_findings else None,
                content_scanned=content_scanned,
                content_highlights=json.dumps(content_highlights) if content_highlights else None,
            )
            db.add(event)
            count += 1

            user_id = actor.get("user_id", "")
            if user_id:
                upsert_user(db, user_id, actor.get("email_address", ""), score)

        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
    return count


def poll_once(org_slug, api_key):
    cursor = get_cursor(org_slug)
    total_ingested = 0
    had_error = False

    if cursor:
        params = {"limit": 100, "before_id": cursor}
        newest_cursor = cursor

        while True:
            data = _fetch_page(api_key, params)
            if data == FETCH_ERROR:
                had_error = True
                break
            if not data:
                break

            activities = data.get("data", [])
            if not activities:
                break

            page_first = data.get("first_id")
            if page_first:
                newest_cursor = page_first

            count = _ingest_activities(org_slug, api_key, activities)
            total_ingested += count

            if data.get("has_more"):
                params = {"limit": 100, "before_id": data.get("first_id")}
            else:
                break

        if newest_cursor != cursor:
            set_cursor(org_slug, newest_cursor)

    else:
        first_page_cursor = None
        params = {"limit": 100}

        while True:
            data = _fetch_page(api_key, params)
            if data == FETCH_ERROR:
                had_error = True
                break
            if not data:
                break

            activities = data.get("data", [])
            if not activities:
                break

            if first_page_cursor is None:
                first_page_cursor = data.get("first_id")

            count = _ingest_activities(org_slug, api_key, activities)
            total_ingested += count

            if data.get("has_more"):
                params = {"limit": 100, "after_id": data.get("last_id")}
            else:
                break

        if first_page_cursor:
            set_cursor(org_slug, first_page_cursor)

    status = "error" if had_error else "ok"
    logger.info("[%s] Ingested %d events (status: %s)", org_slug, total_ingested, status)

    poll_status[org_slug] = {
        "last_poll": datetime.utcnow().isoformat() + "Z",
        "status": status,
        "events_ingested": total_ingested,
    }
