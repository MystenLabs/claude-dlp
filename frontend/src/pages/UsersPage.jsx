import { useEffect, useState } from "react";
import { getUsers, getUserTrend, getUserProfile } from "../api";
import { riskColor, BADGE_COLORS, TREND } from "../palette";
import EventModal from "../components/EventModal";

function riskLabel(score) {
  if (score >= 80) return "critical";
  if (score >= 60) return "high";
  if (score >= 30) return "medium";
  return "low";
}

function Sparkline({ data }) {
  if (!data || data.length === 0) return <span className="text-muted">-</span>;
  const max = Math.max(...data.map((d) => d.risk), 10);
  const w = 120;
  const h = 32;
  const points = data.map((d, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - (d.risk / max) * h;
    return `${x},${y}`;
  });
  const lastRisk = data[data.length - 1]?.risk || 0;
  const firstRisk = data[0]?.risk || 0;
  const color = lastRisk > firstRisk ? TREND.up : lastRisk < firstRisk ? TREND.down : TREND.flat;

  return (
    <svg width={w} height={h} className="sparkline">
      <polyline points={points.join(" ")} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {data.map((d, i) => {
        if (d.risk === 0) return null;
        const x = (i / (data.length - 1)) * w;
        const y = h - (d.risk / max) * h;
        return <circle key={i} cx={x} cy={y} r="2" fill={color} />;
      })}
    </svg>
  );
}

function formatET(iso) {
  if (!iso) return "\u2014";
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
  }) + " ET";
}

function timeAgo(iso) {
  if (!iso) return "";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

const SEVERITY_LEVELS = ["all", "critical", "high", "medium", "low"];

function UserCard({ user, trend, org }) {
  const [expanded, setExpanded] = useState(false);
  const [events, setEvents] = useState(null);
  const [loading, setLoading] = useState(false);
  const [severityFilter, setSeverityFilter] = useState("all");
  const [selectedEventId, setSelectedEventId] = useState(null);

  const toggleExpand = () => {
    if (!expanded && events === null) {
      setLoading(true);
      getUserProfile(user.user_id, org)
        .then((p) => setEvents(p.events || []))
        .catch(console.error)
        .finally(() => setLoading(false));
    }
    setExpanded(!expanded);
  };

  const filteredEvents = events
    ? severityFilter === "all"
      ? events
      : events.filter((e) => e.risk_level === severityFilter)
    : [];

  const severityCounts = events
    ? events.reduce((acc, e) => {
        acc[e.risk_level] = (acc[e.risk_level] || 0) + 1;
        return acc;
      }, {})
    : {};

  return (
    <>
      <div className={`user-card-lg ${expanded ? "expanded" : ""}`}>
        <div className="user-card-lg-header clickable" onClick={toggleExpand}>
          <div className="user-card-lg-avatar">{(user.email || "?")[0].toUpperCase()}</div>
          <div className="user-card-lg-info">
            <div className="user-card-lg-email">{user.email || "Unknown"}</div>
            <div className="user-card-lg-meta">
              {user.total_events} events · Last seen {formatET(user.last_seen)}
            </div>
          </div>
          <div className="user-card-lg-trend">
            <span className="user-card-lg-trend-label">7d trend</span>
            <Sparkline data={trend} />
          </div>
          <div className="user-card-lg-score" style={{ borderColor: riskColor(user.risk_score) }}>
            {user.risk_score}
          </div>
          <div className="user-card-lg-expand">{expanded ? "▲" : "▼"}</div>
        </div>

        <div className="user-card-lg-risk-row">
          <span className="user-card-lg-risk-label">{riskLabel(user.risk_score)}</span>
          <div className="user-card-lg-risk-bar-bg">
            <div className="user-card-lg-risk-bar" style={{ width: `${user.risk_score}%`, background: riskColor(user.risk_score) }} />
          </div>
        </div>

        {expanded && (
          <div className="user-card-lg-activity">
            <div className="user-card-lg-activity-header">
              <h4>Activity Stream</h4>
              <div className="severity-filters">
                {SEVERITY_LEVELS.map((level) => (
                  <button
                    key={level}
                    className={`severity-filter-btn ${severityFilter === level ? "active" : ""}`}
                    style={
                      level !== "all" && severityFilter === level
                        ? { background: BADGE_COLORS[level], borderColor: BADGE_COLORS[level] }
                        : level !== "all"
                        ? { borderColor: BADGE_COLORS[level], color: BADGE_COLORS[level] }
                        : {}
                    }
                    onClick={() => setSeverityFilter(level)}
                  >
                    {level}
                    {level !== "all" && severityCounts[level] ? ` (${severityCounts[level]})` : ""}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="empty">Loading events...</div>
            ) : (
              <div className="user-card-lg-events">
                {filteredEvents.map((e) => (
                  <div
                    key={e.id}
                    className="user-event-row clickable"
                    onClick={() => setSelectedEventId(e.id)}
                  >
                    <span className="badge" style={{ background: BADGE_COLORS[e.risk_level] }}>
                      {e.risk_level}
                    </span>
                    <span className="event-type">{e.activity_type}</span>
                    {e.actor_ip && <span className="user-event-ip">{e.actor_ip}</span>}
                    <span className="event-time">{timeAgo(e.created_at)}</span>
                  </div>
                ))}
                {filteredEvents.length === 0 && !loading && (
                  <div className="empty">
                    {severityFilter === "all" ? "No events" : `No ${severityFilter} events`}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {selectedEventId && (
        <EventModal eventId={selectedEventId} onClose={() => setSelectedEventId(null)} />
      )}
    </>
  );
}

export default function UsersPage({ org }) {
  const [users, setUsers] = useState([]);
  const [trends, setTrends] = useState({});
  const [search, setSearch] = useState("");

  useEffect(() => {
    const load = () => getUsers(org).then(setUsers).catch(console.error);
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [org]);

  useEffect(() => {
    if (users.length === 0) return;
    const fetchTrends = async () => {
      const t = {};
      for (const u of users.slice(0, 50)) {
        try { t[u.user_id] = await getUserTrend(u.user_id, org); } catch {}
      }
      setTrends(t);
    };
    fetchTrends();
  }, [users, org]);

  const filtered = search
    ? users.filter((u) => u.email?.toLowerCase().includes(search.toLowerCase()))
    : users;

  return (
    <div className="page-users">
      <div className="page-header">
        <h2>Users ({filtered.length})</h2>
        <input
          type="text"
          className="search-input"
          placeholder="Search by email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="users-list-lg">
        {filtered.map((u) => (
          <UserCard key={u.user_id} user={u} trend={trends[u.user_id]} org={org} />
        ))}
        {filtered.length === 0 && <div className="empty">No users found</div>}
      </div>
    </div>
  );
}
