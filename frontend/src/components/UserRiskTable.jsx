import { useEffect, useState } from "react";
import { getUsers, getUserTrend } from "../api";
import { riskColor, TREND } from "../palette";
import UserProfileModal from "./UserProfileModal";

const PAGE_SIZE = 5;

function Sparkline({ data }) {
  if (!data || data.length === 0) return null;
  const max = Math.max(...data.map((d) => d.risk), 10);
  const w = 80;
  const h = 24;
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
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {data.map((d, i) => {
        if (d.risk === 0) return null;
        const x = (i / (data.length - 1)) * w;
        const y = h - (d.risk / max) * h;
        return <circle key={i} cx={x} cy={y} r="2" fill={color} />;
      })}
    </svg>
  );
}

export default function UserRiskTable({ org }) {
  const [users, setUsers] = useState([]);
  const [trends, setTrends] = useState({});
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const load = () => getUsers(org).then(setUsers).catch(console.error);
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [org]);

  // Reset to first page when org changes
  useEffect(() => { setPage(0); }, [org]);

  // Fetch trends for visible users
  useEffect(() => {
    if (users.length === 0) return;
    const visible = users.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const fetchTrends = async () => {
      const newTrends = { ...trends };
      for (const u of visible) {
        if (!newTrends[u.user_id]) {
          try { newTrends[u.user_id] = await getUserTrend(u.user_id, org); } catch {}
        }
      }
      setTrends(newTrends);
    };
    fetchTrends();
  }, [users, org, page]);

  const totalPages = Math.ceil(users.length / PAGE_SIZE);
  const pageUsers = users.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <div className="panel">
      <h2>User Risk Rankings</h2>
      <table className="risk-table">
        <thead>
          <tr>
            <th>Email</th>
            <th>Events</th>
            <th>Risk Score</th>
            <th>7d Trend</th>
            <th>Last Seen</th>
          </tr>
        </thead>
        <tbody>
          {pageUsers.map((u) => (
            <tr
              key={u.user_id}
              className="clickable"
              onClick={() => setSelectedUserId(u.user_id)}
            >
              <td className="actor-link">{u.email}</td>
              <td>{u.total_events}</td>
              <td>
                <div className="risk-bar-container">
                  <div
                    className="risk-bar"
                    style={{
                      width: `${u.risk_score}%`,
                      background: riskColor(u.risk_score),
                    }}
                  />
                  <span className="risk-bar-label">{u.risk_score}</span>
                </div>
              </td>
              <td>
                <Sparkline data={trends[u.user_id]} />
              </td>
              <td>{u.last_seen ? new Date(u.last_seen).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) + " ET" : "\u2014"}</td>
            </tr>
          ))}
          {pageUsers.length === 0 && (
            <tr>
              <td colSpan={5} className="empty">No users</td>
            </tr>
          )}
        </tbody>
      </table>
      {totalPages > 1 && (
        <div className="pagination">
          <span className="pagination-info">
            {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, users.length)} of {users.length}
          </span>
          <div className="pagination-btns">
            <button
              className="pagination-btn"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              Prev
            </button>
            <button
              className="pagination-btn"
              disabled={page >= totalPages - 1}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
      <UserProfileModal
        userId={selectedUserId}
        org={org}
        onClose={() => setSelectedUserId(null)}
      />
    </div>
  );
}
