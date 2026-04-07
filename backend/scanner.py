import logging

import httpx

from config import ANTHROPIC_BASE_URL
from risk import scan_content
from rules import COMPILED_RULES

logger = logging.getLogger(__name__)

MAX_FILE_SIZE = 50 * 1024 * 1024  # 50MB
TIMEOUT = 60


def _redact(match_str, show=4):
    """Redact a matched string, showing first and last `show` chars."""
    if len(match_str) <= show * 2 + 4:
        return match_str[:show] + "****"
    return match_str[:show] + "****" + match_str[-show:]


def scan_with_highlights(text):
    """Scan text and return findings with redacted match snippets."""
    highlights = {}
    for rule in COMPILED_RULES:
        m = rule["pattern"].search(text)
        if m:
            matched = m.group(0)
            # Limit snippet length
            if len(matched) > 100:
                matched = matched[:100]
            highlights[rule["name"]] = _redact(matched)
    return highlights


def scan_file(api_key, file_id):
    """Fetch file content from Compliance API and scan for sensitive data."""
    try:
        resp = httpx.get(
            f"{ANTHROPIC_BASE_URL}/v1/compliance/apps/chats/files/{file_id}/content",
            headers={"x-api-key": api_key},
            timeout=TIMEOUT,
        )
        if resp.status_code == 404:
            logger.info("File %s not found (may be deleted)", file_id)
            return {"findings": [], "error": "file_not_found"}
        resp.raise_for_status()

        content_bytes = resp.content
        if len(content_bytes) > MAX_FILE_SIZE:
            logger.warning("File %s too large (%d bytes), skipping", file_id, len(content_bytes))
            return {"findings": [], "error": "file_too_large"}

        try:
            text = content_bytes.decode("utf-8")
        except UnicodeDecodeError:
            text = content_bytes.decode("latin-1", errors="replace")

        findings = scan_content(text)
        highlights = scan_with_highlights(text) if findings else {}
        logger.info("File %s scanned: %d findings", file_id, len(findings))
        return {"findings": findings, "size_bytes": len(content_bytes), "highlights": highlights}

    except Exception as e:
        logger.warning("Failed to scan file %s: %s", file_id, e)
        return {"findings": [], "error": str(e)}


def scan_chat(api_key, chat_id):
    """Fetch chat messages from Compliance API and scan for sensitive data."""
    try:
        resp = httpx.get(
            f"{ANTHROPIC_BASE_URL}/v1/compliance/apps/chats/{chat_id}/messages",
            headers={"x-api-key": api_key},
            timeout=TIMEOUT,
        )
        if resp.status_code == 404:
            logger.info("Chat %s not found (may be deleted)", chat_id)
            return {"findings": [], "error": "chat_not_found"}
        resp.raise_for_status()

        data = resp.json()
        messages = data.get("data", data) if isinstance(data, dict) else data

        text_parts = []
        for msg in messages if isinstance(messages, list) else []:
            content = msg.get("content", "")
            if isinstance(content, str):
                text_parts.append(content)
            elif isinstance(content, list):
                for block in content:
                    if isinstance(block, dict) and block.get("type") == "text":
                        text_parts.append(block.get("text", ""))

        combined = "\n".join(text_parts)
        if not combined:
            return {"findings": [], "message_count": len(messages) if isinstance(messages, list) else 0}

        findings = scan_content(combined)
        highlights = scan_with_highlights(combined) if findings else {}
        msg_count = len(messages) if isinstance(messages, list) else 0
        logger.info("Chat %s scanned (%d messages): %d findings", chat_id, msg_count, len(findings))
        return {"findings": findings, "message_count": msg_count, "highlights": highlights}

    except Exception as e:
        logger.warning("Failed to scan chat %s: %s", chat_id, e)
        return {"findings": [], "error": str(e)}


def rescan_file(api_key, file_id):
    """Re-fetch and scan a file, returning full enriched results with highlights."""
    return scan_file(api_key, file_id)
