import { useEffect, useState } from "react";
import { getEvents, getEventTypes, flagEvent } from "../api";
import { BADGE_COLORS } from "../palette";
import EventModal from "../components/EventModal";

const LEVELS = ["all", "critical", "high", "medium", "low"];

const TIME_PRESETS = [
  { label: "All", value: null },
  { label: "1h", value: 1 },
  { label: "6h", value: 6 },
  { label: "24h", value: 24 },
  { label: "7d", value: 168 },
  { label: "30d", value: 720 },
];

function formatET(iso) {
  if (!iso) return "\u2014";
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true,
  }) + " ET";
}

export default function EventsPage({ org }) {
  const [events, setEvents] = useState([]);
  const [severity, setSeverity] = useState("all");
  const [timePreset, setTimePreset] = useState(null);
  const [activityType, setActivityType] = useState("all");
  const [eventTypes, setEventTypes] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    getEventTypes(org).then(setEventTypes).catch(console.error);
  }, [org]);

  useEffect(() => {
    let after = null;
    if (timePreset) {
      after = new Date(Date.now() - timePreset * 60 * 60 * 1000).toISOString();
    }
    const sev = severity === "all" ? null : severity;
    const load = () =>
      getEvents({ severity: sev, org, after, limit: 200 })
        .then((data) => {
          if (activityType !== "all") {
            return data.filter((e) => e.activity_type === activityType);
          }
          return data;
        })
        .then(setEvents)
        .catch(console.error);
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [severity, timePreset, activityType, org]);

  const handleReview = async (e, eventId) => {
    e.stopPropagation();
    await flagEvent(eventId);
    setEvents((prev) => prev.map((ev) => (ev.id === eventId ? { ...ev, reviewed: true } : ev)));
  };

  return (
    <div className="page-events">
      <div className="page-header">
        <h2>Events ({events.length})</h2>
      </div>

      <div className="events-filters">
        <div className="filter-group">
          <span className="filter-label">Severity</span>
          {LEVELS.map((l) => (
            <button key={l} className={`filter-btn ${severity === l ? "active" : ""}`} onClick={() => setSeverity(l)}>
              {l}
            </button>
          ))}
        </div>
        <div className="filter-group">
          <span className="filter-label">Time</span>
          {TIME_PRESETS.map((p) => (
            <button key={p.label} className={`filter-btn ${timePreset === p.value ? "active" : ""}`} onClick={() => setTimePreset(p.value)}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="filter-group">
          <span className="filter-label">Type</span>
          <select className="type-selector" value={activityType} onChange={(e) => setActivityType(e.target.value)}>
            <option value="all">All types</option>
            {eventTypes.map((t) => (
              <option key={t.type} value={t.type}>{t.type} ({t.count})</option>
            ))}
          </select>
        </div>
      </div>

      <div className="events-table-wrap">
        <table className="events-table">
          <thead>
            <tr>
              <th>Severity</th>
              <th>Event Type</th>
              <th>Actor</th>
              {!org && <th>Org</th>}
              <th>Score</th>
              <th>Findings</th>
              <th>Time (ET)</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} className={`clickable ${e.reviewed ? "reviewed" : ""}`} onClick={() => setSelectedId(e.id)}>
                <td>
                  <span className="badge" style={{ background: BADGE_COLORS[e.risk_level] }}>{e.risk_level}</span>
                </td>
                <td className="event-type-cell">{e.activity_type}</td>
                <td>{e.actor_email || "\u2014"}</td>
                {!org && <td className="org-cell">{e.org_name || "\u2014"}</td>}
                <td className="score-cell">{e.risk_score}</td>
                <td>
                  {e.content_findings && e.content_findings.length > 0 ? (
                    <span className="findings-count">{e.content_findings.length}</span>
                  ) : e.content_scanned ? (
                    <span className="scan-clean-dot" title="Scanned, clean" />
                  ) : (
                    "\u2014"
                  )}
                </td>
                <td className="time-cell">{formatET(e.created_at)}</td>
                <td>{e.reviewed ? "Reviewed" : e.flagged ? "Flagged" : ""}</td>
                <td>
                  {!e.reviewed && (
                    <button className="review-btn" onClick={(ev) => handleReview(ev, e.id)}>Review</button>
                  )}
                </td>
              </tr>
            ))}
            {events.length === 0 && (
              <tr><td colSpan={org ? 8 : 9} className="empty">No events match filters</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <EventModal eventId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  );
}
