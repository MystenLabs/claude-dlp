import { useEffect, useState } from "react";
import { getUsers, getUserTrend } from "../api";
import { riskColor, TREND } from "../palette";
import UserProfileModal from "../components/UserProfileModal";

function riskLabel(score) {
  if (score >= 80) return "critical";
  if (score >= 60) return "high";
  if (score >= 30) return "medium";
  return "low";
}

function Sparkline({ data }) {
  if (!data || data.length === 0) return <span className="text-muted">-</span>;
  const max = Math.max(...data.map((d) => d.risk), 10);
  const w = 100;
  const h = 28;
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

export default function UsersPage({ org }) {
  const [users, setUsers] = useState([]);
  const [trends, setTrends] = useState({});
  const [search, setSearch] = useState("");
  const [selectedUserId, setSelectedUserId] = useState(null);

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
      <div className="users-grid">
        {filtered.map((u) => (
          <div key={u.user_id} className="user-card clickable" onClick={() => setSelectedUserId(u.user_id)}>
            <div className="user-card-header">
              <div className="user-card-avatar">{(u.email || "?")[0].toUpperCase()}</div>
              <div className="user-card-info">
                <div className="user-card-email">{u.email || "Unknown"}</div>
                <div className="user-card-meta">{u.total_events} events \u00B7 Last seen {formatET(u.last_seen)}</div>
              </div>
              <div className="user-card-score" style={{ borderColor: riskColor(u.risk_score) }}>
                {u.risk_score}
              </div>
            </div>
            <div className="user-card-body">
              <div className="user-card-risk-row">
                <span className="user-card-risk-label">{riskLabel(u.risk_score)}</span>
                <div className="user-card-risk-bar-bg">
                  <div className="user-card-risk-bar" style={{ width: `${u.risk_score}%`, background: riskColor(u.risk_score) }} />
                </div>
              </div>
              <div className="user-card-trend">
                <span className="user-card-trend-label">7d trend</span>
                <Sparkline data={trends[u.user_id]} />
              </div>
            </div>
          </div>
        ))}
        {filtered.length === 0 && <div className="empty">No users found</div>}
      </div>
      <UserProfileModal userId={selectedUserId} org={org} onClose={() => setSelectedUserId(null)} />
    </div>
  );
}
