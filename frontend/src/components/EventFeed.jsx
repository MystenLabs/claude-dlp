import { useEffect, useState } from "react";
import { getEvents, flagEvent } from "../api";
import { BADGE_COLORS } from "../palette";
import EventModal from "./EventModal";
import UserProfileModal from "./UserProfileModal";

const SEVERITY_LEVELS = ["critical", "high", "medium", "low"];

const ORG_COLORS = {
  mysten: "#8b5cf6",
  sui: "#5ea5a0",
  walrus: "#c97b4a",
};

const TIME_PRESETS = [
  { label: "All", value: null },
  { label: "1h", value: 1 },
  { label: "6h", value: 6 },
  { label: "24h", value: 24 },
  { label: "7d", value: 168 },
  { label: "30d", value: 720 },
  { label: "Custom", value: "custom" },
];

function toET(date) {
  return date.toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function timeAgoET(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) {
    const hrs = Math.floor(diff / 3600);
    const mins = Math.floor((diff % 3600) / 60);
    return mins > 0 ? `${hrs}h ${mins}m ago` : `${hrs}h ago`;
  }
  // Over 24h: show date in ET
  return d.toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function toLocalDatetimeValue(date) {
  // Format a Date as YYYY-MM-DDTHH:MM for datetime-local input in ET
  const etStr = date.toLocaleString("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  // Parse "MM/DD/YYYY, HH:MM" → "YYYY-MM-DDTHH:MM"
  const m = etStr.match(/(\d{2})\/(\d{2})\/(\d{4}),?\s*(\d{2}):(\d{2})/);
  if (!m) return "";
  return `${m[3]}-${m[1]}-${m[2]}T${m[4]}:${m[5]}`;
}

export default function EventFeed({ org, chartFilter, onClearChartFilter }) {
  const [events, setEvents] = useState([]);
  const [selectedLevels, setSelectedLevels] = useState(new Set()); // empty = all
  const [timePreset, setTimePreset] = useState(null);
  const [customAfter, setCustomAfter] = useState("");
  const [customBefore, setCustomBefore] = useState("");
  const [showCustom, setShowCustom] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedUserId, setSelectedUserId] = useState(null);

  // Compute effective filters
  let effectiveAfter = null;
  let effectiveBefore = null;
  let effectiveSeverity = selectedLevels.size > 0 ? [...selectedLevels].join(",") : null;

  if (chartFilter) {
    effectiveAfter = chartFilter.after;
    effectiveBefore = chartFilter.before;
    effectiveSeverity = chartFilter.severity;
  } else if (timePreset && timePreset !== "custom") {
    effectiveAfter = new Date(Date.now() - timePreset * 60 * 60 * 1000).toISOString();
  } else if (timePreset === "custom" && customAfter) {
    effectiveAfter = new Date(customAfter).toISOString();
    if (customBefore) {
      effectiveBefore = new Date(customBefore).toISOString();
    }
  }

  useEffect(() => {
    const load = () =>
      getEvents({
        severity: effectiveSeverity,
        org,
        after: effectiveAfter,
        before: effectiveBefore,
        limit: 100,
      })
        .then(setEvents)
        .catch(console.error);
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [effectiveSeverity, org, effectiveAfter, effectiveBefore]);

  const handleReview = async (e, eventId) => {
    e.stopPropagation();
    await flagEvent(eventId);
    setEvents((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, reviewed: true } : ev))
    );
  };

  const handleEmailClick = (e, userId) => {
    e.stopPropagation();
    if (userId) setSelectedUserId(userId);
  };

  const handleTimePreset = (val) => {
    if (chartFilter) onClearChartFilter();
    if (val === "custom") {
      setShowCustom(true);
      setTimePreset("custom");
    } else {
      setShowCustom(false);
      setTimePreset(val);
      setCustomAfter("");
      setCustomBefore("");
    }
  };

  const toggleSeverity = (level) => {
    if (chartFilter) onClearChartFilter();
    setSelectedLevels((prev) => {
      const next = new Set(prev);
      if (level === "all") {
        return new Set(); // clear all = show everything
      }
      if (next.has(level)) {
        next.delete(level);
      } else {
        next.add(level);
      }
      return next;
    });
  };

  let filterDesc = null;
  if (chartFilter) {
    filterDesc = `${chartFilter.severity} events at ${toET(new Date(chartFilter.after))} ET`;
  }

  return (
    <div className="panel">
      <div className="feed-header">
        <h2>Event Feed</h2>
        {filterDesc && (
          <div className="chart-filter-tag">
            <span>{filterDesc}</span>
            <button className="tag-clear" onClick={onClearChartFilter}>&times;</button>
          </div>
        )}
      </div>

      <div className="filter-bar">
        <div className="filter-group">
          <span className="filter-label">Severity</span>
          <button
            className={`filter-btn ${!chartFilter && selectedLevels.size === 0 ? "active" : ""}`}
            onClick={() => toggleSeverity("all")}
          >
            all
          </button>
          {SEVERITY_LEVELS.map((l) => (
            <button
              key={l}
              className={`filter-btn ${!chartFilter && selectedLevels.has(l) ? "active" : ""}`}
              onClick={() => toggleSeverity(l)}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="filter-group">
          <span className="filter-label">Time</span>
          {TIME_PRESETS.map((p) => (
            <button
              key={p.label}
              className={`filter-btn ${!chartFilter && timePreset === p.value ? "active" : ""}`}
              onClick={() => handleTimePreset(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {showCustom && !chartFilter && (
        <div className="custom-time-row">
          <label>
            From (ET)
            <input
              type="datetime-local"
              className="datetime-input"
              value={customAfter}
              onChange={(e) => setCustomAfter(e.target.value)}
            />
          </label>
          <label>
            To (ET)
            <input
              type="datetime-local"
              className="datetime-input"
              value={customBefore}
              onChange={(e) => setCustomBefore(e.target.value)}
            />
          </label>
        </div>
      )}

      <div className="event-list">
        {events.map((e) => (
          <div
            key={e.id}
            className={`event-row clickable ${e.reviewed ? "reviewed" : ""}`}
            onClick={() => setSelectedId(e.id)}
          >
            <span
              className="badge"
              style={{ background: BADGE_COLORS[e.risk_level] }}
            >
              {e.risk_level}
            </span>
            {!org && e.org_name && (
              <span
                className="org-badge"
                style={{ borderColor: ORG_COLORS[e.org_slug] || "#64748b" }}
              >
                {e.org_name}
              </span>
            )}
            {e.content_findings && e.content_findings.length > 0 && (
              <span className="findings-icon" title={e.content_findings.join(", ")}>!</span>
            )}
            <span className="event-type">{e.activity_type}</span>
            <span
              className={`event-actor ${e.actor_user_id ? "actor-link" : ""}`}
              onClick={(ev) => handleEmailClick(ev, e.actor_user_id)}
            >
              {e.actor_email || "\u2014"}
            </span>
            <span className="event-time">{timeAgoET(e.created_at)}</span>
            {!e.reviewed && (
              <button className="review-btn" onClick={(ev) => handleReview(ev, e.id)}>
                Mark reviewed
              </button>
            )}
          </div>
        ))}
        {events.length === 0 && <div className="empty">No events</div>}
      </div>
      <EventModal eventId={selectedId} onClose={() => setSelectedId(null)} />
      <UserProfileModal
        userId={selectedUserId}
        org={org}
        onClose={() => setSelectedUserId(null)}
      />
    </div>
  );
}
