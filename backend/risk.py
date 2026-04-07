from __future__ import annotations

import re
from datetime import datetime

from rules import COMPILED_RULES, RULE_BOOSTS

SENSITIVE_EXTENSIONS = {".sql", ".csv", ".pem", ".key"}
SENSITIVE_PATTERNS = [
    re.compile(p, re.IGNORECASE)
    for p in [r"backup", r"export", r"credential", r"secret", r"private"]
]


def _is_sensitive_filename(filename: str) -> bool:
    if not filename:
        return False
    lower = filename.lower()
    for ext in SENSITIVE_EXTENSIONS:
        if lower.endswith(ext):
            return True
    return any(p.search(lower) for p in SENSITIVE_PATTERNS)


def _is_outside_hours(created_at: str) -> bool:
    try:
        dt = datetime.fromisoformat(created_at)
        return dt.hour < 7 or dt.hour > 19
    except (ValueError, TypeError):
        return False


def risk_score(event: dict) -> int:
    activity_type = event.get("type", "")
    created_at = event.get("created_at", "")
    details = event.get("details", {})
    score = 10  # default

    if activity_type == "claude_project_sharing_updated":
        audience = details.get("audience", "")
        if audience == "public":
            score = 90
            if _is_outside_hours(created_at):
                score += 5
        elif audience == "org":
            score = 50

    elif activity_type == "claude_file_uploaded":
        filename = details.get("filename", "")
        size_mb = details.get("size_bytes", 0) / (1024 * 1024)
        score = 40
        if _is_sensitive_filename(filename):
            score = 80
        if size_mb > 50:
            score += 20
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        if ext in ("sql", "csv", "key"):
            score += 15

    elif activity_type == "compliance_api_accessed":
        method = details.get("method", "")
        if method == "DELETE":
            score = 85

    elif activity_type == "sso_login_failed":
        score = 80

    elif activity_type == "claude_artifact_sharing_updated":
        audience = details.get("audience", "")
        if audience == "external":
            score = 70

    elif activity_type == "platform_file_content_downloaded":
        score = 60

    elif activity_type == "claude_chat_created":
        score = 30

    elif activity_type == "org_user_invite_sent":
        score = 20

    return min(score, 100)


def risk_level(score: int) -> str:
    if score >= 80:
        return "critical"
    if score >= 60:
        return "high"
    if score >= 30:
        return "medium"
    return "low"


def scan_content(text: str) -> list[str]:
    """Scan text against all compiled rules (custom + community). Returns list of rule names."""
    return [rule["name"] for rule in COMPILED_RULES if rule["pattern"].search(text)]


def content_risk_boost(findings: list[str]) -> int:
    """Sum the risk boost for all findings, using per-rule boosts."""
    return sum(RULE_BOOSTS.get(f, 10) for f in findings)
