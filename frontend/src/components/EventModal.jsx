import { useEffect, useState } from "react";
import { getEvent } from "../api";
import { BADGE_COLORS } from "../palette";

const CATEGORY_ICONS = {
  cloud: "\u2601",
  crypto: "\u{1F511}",
  token: "\u{1F3AB}",
  pii: "\u{1F464}",
  secret: "\u{1F512}",
  community_high: "\u{1F50D}",
  service: "\u{1F50C}",
};

const EVENT_DESCRIPTIONS = {
  api_key_created: "A new API key was created. Review who created it and what scopes were granted to ensure it aligns with your org's access policies.",
  api_key_deleted: "An API key was deleted. Verify this was intentional and not an attempt to cover tracks after misuse.",
  api_key_updated: "An API key was updated (e.g. scopes changed, renamed). Check whether the change expanded permissions.",
  claude_chat_created: "A new chat conversation was started with Claude. High volume from a single user may indicate automated or bulk usage.",
  claude_file_uploaded: "A file was uploaded to a Claude conversation. Check the filename and size for sensitive data (credentials, PII exports, database dumps).",
  claude_file_viewed: "A previously uploaded file was viewed in a conversation.",
  claude_project_sharing_updated: "Sharing settings on a Claude Project were changed. Public sharing is high risk \u2014 org data may become externally accessible.",
  claude_artifact_sharing_updated: "Sharing settings on a Claude artifact were changed. External sharing could expose generated content outside your org.",
  platform_file_content_downloaded: "File content was downloaded from the platform. Bulk downloads from the same user may indicate data exfiltration.",
  org_compliance_api_settings_updated: "Compliance API settings were changed for the organization. Verify this was authorized \u2014 disabling logging could hide future activity.",
  org_user_invite_sent: "An invitation was sent to add a new user to the organization.",
  sso_login_failed: "An SSO login attempt failed. Multiple failures in a short window may indicate a brute-force or credential-stuffing attack.",
  sso_login_succeeded: "A user successfully logged in via SSO.",
  sso_logout: "A user logged out.",
};

function formatTimestamp(iso) {
  if (!iso) return "\u2014";
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true,
  }) + " ET";
}

function RiskBreakdown({ breakdown }) {
  if (!breakdown) return null;
  const { base, content_boost, final: finalScore } = breakdown;
  return (
    <div className="risk-breakdown">
      <div className="rb-bar">
        <div className="rb-segment rb-base" style={{ width: `${base}%` }} title={`Base: ${base}`} />
        {content_boost > 0 && (
          <div className="rb-segment rb-boost" style={{ width: `${Math.min(content_boost, 100 - base)}%` }} title={`Content: +${content_boost}`} />
        )}
      </div>
      <div className="rb-labels">
        <span>Base: {base}</span>
        {content_boost > 0 && <span className="rb-boost-label">+ Content: {content_boost}</span>}
        <span className="rb-final">= {finalScore}/100</span>
      </div>
    </div>
  );
}

function ActorContext({ ctx }) {
  if (!ctx) return null;
  return (
    <div className="actor-context">
      <div className="ac-stat">
        <div className="ac-value">{ctx.total_events}</div>
        <div className="ac-label">Total events</div>
      </div>
      <div className="ac-stat">
        <div className="ac-value ac-flagged">{ctx.flagged_events}</div>
        <div className="ac-label">Flagged</div>
      </div>
      <div className="ac-stat">
        <div className="ac-value">{ctx.events_last_24h}</div>
        <div className="ac-label">Last 24h</div>
      </div>
      <div className="ac-stat">
        <div className="ac-value">{ctx.risk_score}</div>
        <div className="ac-label">Risk score</div>
      </div>
    </div>
  );
}

function EnrichedFindings({ enriched, highlights }) {
  if (!enriched || enriched.categories.length === 0) return null;
  return (
    <div className="enriched-findings">
      {enriched.categories.map((cat) => (
        <div key={cat.key} className="ef-category">
          <div className="ef-cat-header">
            <span className="ef-cat-icon">{CATEGORY_ICONS[cat.icon] || CATEGORY_ICONS[cat.key] || "\u{1F50D}"}</span>
            <span className="ef-cat-label">{cat.label}</span>
            <span className="ef-cat-count">{cat.findings.length}</span>
          </div>
          <div className="ef-findings-list">
            {cat.findings.map((f) => (
              <div key={f.name} className="ef-finding">
                <span className="ef-finding-name">{f.display}</span>
                <span className={`ef-confidence ${f.confidence}`}>{f.confidence}</span>
                <span className="ef-boost">+{f.boost}</span>
                {highlights[f.name] && (
                  <code className="ef-highlight">{highlights[f.name]}</code>
                )}
              </div>
            ))}
          </div>
          <div className="ef-remediation">
            <strong>Recommended action:</strong> {cat.remediation}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function EventModal({ eventId, onClose }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [jsonExpanded, setJsonExpanded] = useState(false);

  useEffect(() => {
    if (!eventId) return;
    setLoading(true);
    getEvent(eventId)
      .then(setDetail)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [eventId]);

  if (!eventId) return null;

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget) onClose();
  };

  const description =
    detail && EVENT_DESCRIPTIONS[detail.activity_type]
      ? EVENT_DESCRIPTIONS[detail.activity_type]
      : "No description available for this activity type.";

  let parsedJson = null;
  if (detail?.raw_json) {
    try { parsedJson = JSON.parse(detail.raw_json); }
    catch { parsedJson = detail.raw_json; }
  }

  const hasFindings = detail?.content_findings?.length > 0;

  return (
    <div className="modal-backdrop" onClick={handleBackdropClick}>
      <div className={`modal ${hasFindings ? "modal-wide" : ""}`}>
        <div className="modal-header">
          <h3>Event Detail</h3>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </div>

        {loading ? (
          <div className="modal-loading">Loading...</div>
        ) : detail ? (
          <div className="modal-body">
            {/* Summary */}
            <div className="modal-section">
              <div className="modal-row">
                <span className="modal-label">Event Type</span>
                <span className="modal-value">{detail.activity_type}</span>
              </div>
              <div className="modal-row">
                <span className="modal-label">Risk</span>
                <span className="modal-value">
                  <span className="badge" style={{ background: BADGE_COLORS[detail.risk_level] }}>
                    {detail.risk_level}
                  </span>
                  <span style={{ marginLeft: 8, color: "#94a3b8" }}>
                    {detail.risk_score}/100
                  </span>
                </span>
              </div>
              {detail.risk_breakdown && (
                <div className="modal-row">
                  <span className="modal-label">Breakdown</span>
                  <span className="modal-value" style={{ flex: 1 }}>
                    <RiskBreakdown breakdown={detail.risk_breakdown} />
                  </span>
                </div>
              )}
              <div className="modal-row">
                <span className="modal-label">Time</span>
                <span className="modal-value">{formatTimestamp(detail.created_at)}</span>
              </div>
              <div className="modal-row">
                <span className="modal-label">Actor</span>
                <span className="modal-value">{detail.actor_email || "\u2014"}</span>
              </div>
              {detail.actor_ip && (
                <div className="modal-row">
                  <span className="modal-label">IP Address</span>
                  <span className="modal-value">{detail.actor_ip}</span>
                </div>
              )}
              <div className="modal-row">
                <span className="modal-label">Organization</span>
                <span className="modal-value">{detail.org_name || detail.organization_id || "\u2014"}</span>
              </div>
              <div className="modal-row">
                <span className="modal-label">Status</span>
                <span className="modal-value">
                  {detail.reviewed ? "Reviewed" : detail.flagged ? "Flagged" : "Pending"}
                </span>
              </div>
            </div>

            {/* Actor Context */}
            {detail.actor_context && (
              <div className="modal-section">
                <h4>Actor Context</h4>
                <ActorContext ctx={detail.actor_context} />
              </div>
            )}

            {/* What this means */}
            <div className="modal-section">
              <h4>What this means</h4>
              <p className="modal-description">{description}</p>
            </div>

            {/* Content Scan — enriched */}
            {detail.content_scanned && hasFindings && detail.content_enriched && (
              <div className="modal-section">
                <h4>Content Scan \u2014 {detail.content_findings.length} detection{detail.content_findings.length > 1 ? "s" : ""}</h4>
                <EnrichedFindings
                  enriched={detail.content_enriched}
                  highlights={detail.content_highlights || {}}
                />
              </div>
            )}

            {detail.content_scanned && !hasFindings && (
              <div className="modal-section">
                <h4>Content Scan</h4>
                <div className="scan-alert scan-alert-clean">No sensitive content detected</div>
              </div>
            )}

            {!detail.content_scanned && (
              <div className="modal-section">
                <h4>Content Scan</h4>
                <div className="scan-alert scan-alert-none">Not scanned</div>
              </div>
            )}

            {/* Raw JSON */}
            <div className="modal-section">
              <div className="modal-json-header" onClick={() => setJsonExpanded(!jsonExpanded)}>
                <h4>Raw JSON</h4>
                <span className="modal-toggle">{jsonExpanded ? "Collapse" : "Expand"}</span>
              </div>
              {jsonExpanded && (
                <pre className="modal-json">{JSON.stringify(parsedJson, null, 2)}</pre>
              )}
            </div>
          </div>
        ) : (
          <div className="modal-loading">Event not found</div>
        )}
      </div>
    </div>
  );
}
