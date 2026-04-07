"""
Rule loader: merges community patterns from secrets-patterns-db
with custom high-priority patterns. Loaded once at import time.
"""
from __future__ import annotations

import logging
import os
import re

import yaml

logger = logging.getLogger(__name__)

# --- Custom high-priority patterns (always loaded, override community) ---
# These have hand-tuned risk boosts and are tested against our use cases.

CUSTOM_RULES = [
    {"name": "aws_key", "regex": r"AKIA[0-9A-Z]{16}", "confidence": "high", "boost": 25, "category": "cloud"},
    {"name": "aws_secret", "regex": r"(?i)aws_secret_access_key\s*[:=]\s*[A-Za-z0-9/+=]{40}", "confidence": "high", "boost": 30, "category": "cloud"},
    {"name": "gcp_service_account", "regex": r'"type"\s*:\s*"service_account"', "confidence": "high", "boost": 25, "category": "cloud"},
    {"name": "gcp_api_key", "regex": r"AIza[0-9A-Za-z_-]{35}", "confidence": "high", "boost": 20, "category": "cloud"},
    {"name": "private_key_pem", "regex": r"-----BEGIN (RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----", "confidence": "high", "boost": 30, "category": "crypto"},
    {"name": "github_token", "regex": r"gh[ps]_[A-Za-z0-9_]{36,}", "confidence": "high", "boost": 20, "category": "token"},
    {"name": "github_fine_grained", "regex": r"github_pat_[A-Za-z0-9_]{22,}", "confidence": "high", "boost": 20, "category": "token"},
    {"name": "slack_token", "regex": r"xox[baprs]-[0-9a-zA-Z-]{10,}", "confidence": "high", "boost": 15, "category": "token"},
    {"name": "slack_webhook", "regex": r"https://hooks\.slack\.com/services/T[A-Z0-9]+/B[A-Z0-9]+/[a-zA-Z0-9]+", "confidence": "high", "boost": 15, "category": "token"},
    {"name": "ssn", "regex": r"\b\d{3}-\d{2}-\d{4}\b", "confidence": "high", "boost": 25, "category": "pii"},
    {"name": "credit_card", "regex": r"\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13})\b", "confidence": "high", "boost": 20, "category": "pii"},
    {"name": "email_list", "regex": r"(\b[\w.]+@[\w.]+\b.*){5,}", "confidence": "high", "boost": 15, "category": "pii"},
    {"name": "generic_password", "regex": r'(?i)(password|passwd|pwd)\s*[:=]\s*["\'][^"\']{8,}["\']', "confidence": "high", "boost": 15, "category": "secret"},
    {"name": "generic_secret", "regex": r'(?i)(secret|token|api_key|apikey)\s*[:=]\s*["\'][^"\']{8,}["\']', "confidence": "high", "boost": 15, "category": "secret"},
    {"name": "client_secret", "regex": r"(?i)client[_-]?secret\s*[:=\"]\s*[A-Za-z0-9_-]{10,}", "confidence": "high", "boost": 20, "category": "secret"},
    {"name": "connection_string", "regex": r"(?i)(mongodb|postgres|mysql|redis|amqp)://[^\s\"']+@[^\s\"']+", "confidence": "high", "boost": 20, "category": "secret"},
    {"name": "jwt_token", "regex": r"eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}", "confidence": "high", "boost": 15, "category": "token"},
]

# --- Category metadata ---
CATEGORIES = {
    "cloud": {
        "label": "Cloud Credentials",
        "icon": "cloud",
        "remediation": "Rotate the exposed credential immediately in your cloud provider's console. Check access logs (CloudTrail, GCP Audit Logs) for unauthorized usage during the exposure window. Update any services using the old credential.",
    },
    "crypto": {
        "label": "Cryptographic Material",
        "icon": "key",
        "remediation": "Revoke and regenerate the exposed key pair. Audit all systems that used this key for unauthorized access. If it was a TLS/SSH key, reissue certificates and update server configurations.",
    },
    "token": {
        "label": "API Tokens",
        "icon": "token",
        "remediation": "Revoke the token in the issuing service's dashboard. Check the service's audit log for any actions taken with the token. Generate a new token with least-privilege scopes.",
    },
    "pii": {
        "label": "Personal Data (PII)",
        "icon": "pii",
        "remediation": "Assess the scope of PII exposure (whose data, what types). Notify your privacy/compliance team. If subject to GDPR/CCPA, evaluate whether breach notification is required. Delete the exposed content from Claude.",
    },
    "secret": {
        "label": "Secrets & Passwords",
        "icon": "secret",
        "remediation": "Rotate the password/secret immediately. Check for credential reuse across services. Update secrets management (Vault, AWS Secrets Manager, etc.) and audit access logs.",
    },
    "community_high": {
        "label": "Service Credentials",
        "icon": "service",
        "remediation": "Identify the service this credential belongs to and rotate it. Check the service's audit logs for unauthorized access. Review who had access to the exposed credential.",
    },
}

CATEGORY_BOOSTS = {
    "cloud": 20,
    "crypto": 30,
    "token": 15,
    "pii": 25,
    "secret": 15,
    "payment": 20,
    "community_high": 15,
    "community_low": 5,
}

# Patterns from community DB that are too noisy / false-positive-prone
COMMUNITY_SKIP = {
    "AWS API Gateway",
    "AWS EC2 External",
    "AWS EC2 Internal",
    "AWS ELB",
    "AWS ElasticCache",
    "AWS S3 Bucket",
    "IPv4",
    "IPv6",
    "URL with HTTP Auth",
    "URL with username and password",
}


def _load_community_rules(path):
    """Load patterns from the secrets-patterns-db YAML file."""
    if not os.path.exists(path):
        logger.warning("Community rules file not found: %s", path)
        return []

    with open(path) as f:
        data = yaml.safe_load(f)

    rules = []
    for entry in data.get("patterns", []):
        p = entry.get("pattern", {})
        name = p.get("name", "")
        regex = p.get("regex", "")
        confidence = p.get("confidence", "low")

        if not name or not regex:
            continue
        if name in COMMUNITY_SKIP:
            continue
        # Only load high-confidence community rules
        if confidence != "high":
            continue

        rules.append({
            "name": f"community:{name.lower().replace(' ', '_').replace('-', '_')}",
            "regex": regex,
            "confidence": confidence,
            "boost": CATEGORY_BOOSTS["community_high"],
            "category": "community_high",
        })

    return rules


def _compile_rules(rules):
    """Compile regex patterns, skipping any that fail."""
    compiled = []
    for rule in rules:
        try:
            pattern = re.compile(rule["regex"])
            compiled.append({
                "name": rule["name"],
                "pattern": pattern,
                "confidence": rule["confidence"],
                "boost": rule["boost"],
                "category": rule["category"],
            })
        except re.error as e:
            logger.debug("Skipping invalid regex for %s: %s", rule["name"], e)
    return compiled


# --- Load all rules at import time ---
_rules_path = os.path.join(os.path.dirname(__file__), "rules-stable.yml")
_community_rules = _load_community_rules(_rules_path)
_all_rules = CUSTOM_RULES + _community_rules
COMPILED_RULES = _compile_rules(_all_rules)

# Indexes for lookups
RULE_BOOSTS = {r["name"]: r["boost"] for r in COMPILED_RULES}
RULE_INDEX = {r["name"]: r for r in COMPILED_RULES}

logger.info(
    "Loaded %d detection rules (%d custom, %d community)",
    len(COMPILED_RULES),
    len(CUSTOM_RULES),
    len(_community_rules),
)


def enrich_findings(finding_names):
    """
    Given a list of finding names, return enriched details grouped by category.
    Returns: {
        "categories": [
            {"key": "cloud", "label": "Cloud Credentials", "icon": "cloud",
             "remediation": "...", "findings": [
                {"name": "aws_key", "display": "AWS Key", "confidence": "high", "boost": 25},
            ]},
        ],
        "total_boost": int,
    }
    """
    by_cat = {}
    total_boost = 0

    for name in finding_names:
        rule = RULE_INDEX.get(name)
        if not rule:
            cat_key = "community_high"
            boost = 10
            confidence = "standard"
        else:
            cat_key = rule["category"]
            boost = rule["boost"]
            confidence = "high" if not name.startswith("community:") else "standard"

        total_boost += boost

        if cat_key not in by_cat:
            cat_meta = CATEGORIES.get(cat_key, CATEGORIES["community_high"])
            by_cat[cat_key] = {
                "key": cat_key,
                "label": cat_meta["label"],
                "icon": cat_meta["icon"],
                "remediation": cat_meta["remediation"],
                "findings": [],
            }

        display = name.replace("community:", "").replace("_", " ").title()
        by_cat[cat_key]["findings"].append({
            "name": name,
            "display": display,
            "confidence": confidence,
            "boost": boost,
        })

    return {
        "categories": list(by_cat.values()),
        "total_boost": total_boost,
    }
