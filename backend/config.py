import json
import os
from dotenv import load_dotenv

load_dotenv()

POLL_INTERVAL_SECONDS = int(os.getenv("POLL_INTERVAL_SECONDS", "60"))
DB_URL = os.getenv("DB_URL", "sqlite:///./dlp.db")
ANTHROPIC_BASE_URL = "https://api.anthropic.com"

# Multi-org config: dict of slug -> {"name": str, "key": str}
ORGS = {}

_org_config_raw = os.getenv("ORG_CONFIG", "")
if _org_config_raw:
    for entry in json.loads(_org_config_raw):
        ORGS[entry["slug"]] = {
            "name": entry["name"],
            "key": entry["key"],
        }
else:
    # Backward compat: single-key mode
    _single_key = os.getenv("ANTHROPIC_COMPLIANCE_KEY", "")
    if _single_key:
        ORGS["default"] = {
            "name": "Default Org",
            "key": _single_key,
        }
