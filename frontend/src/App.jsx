import { useState, useEffect } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { getOrgs, getStatus } from "./api";
import Layout from "./components/Layout";
import DashboardPage from "./pages/DashboardPage";
import UsersPage from "./pages/UsersPage";
import EventsPage from "./pages/EventsPage";
import "./App.css";
import "./theme-soc.css";
import "./theme-saas.css";

function timeAgo(iso) {
  if (!iso) return "never";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 5) return "just now";
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

function formatET(iso) {
  if (!iso) return "never";
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
  }) + " ET";
}

function StatusItem({ slug, s }) {
  const [hover, setHover] = useState(false);
  const dotClass =
    s.status === "ok" ? "status-dot ok"
      : s.status === "error" ? "status-dot error"
      : "status-dot pending";

  return (
    <div
      className="status-item"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <span className={dotClass} />
      <span className="status-name">{s.name}</span>
      <span className="status-time">{timeAgo(s.last_poll)}</span>
      {hover && (
        <div className="status-tooltip">
          <div className="stt-header">
            <span className={`stt-dot ${s.status}`} />
            <strong>{s.name}</strong>
          </div>
          <div className="stt-rows">
            <div className="stt-row">
              <span className="stt-label">Status</span>
              <span className={`stt-value stt-${s.status}`}>
                {s.status === "ok" ? "Connected" : s.status === "error" ? "Error" : "Pending"}
              </span>
            </div>
            <div className="stt-row">
              <span className="stt-label">Last polled</span>
              <span className="stt-value">{formatET(s.last_poll)}</span>
            </div>
            <div className="stt-row">
              <span className="stt-label">New events (last poll)</span>
              <span className="stt-value">{s.events_ingested}</span>
            </div>
            <div className="stt-divider" />
            <div className="stt-row">
              <span className="stt-label">Total events</span>
              <span className="stt-value">{s.total_events ?? "—"}</span>
            </div>
            <div className="stt-row">
              <span className="stt-label">Critical</span>
              <span className="stt-value stt-critical">{s.critical_events ?? 0}</span>
            </div>
            <div className="stt-row">
              <span className="stt-label">High</span>
              <span className="stt-value stt-high">{s.high_events ?? 0}</span>
            </div>
            <div className="stt-row">
              <span className="stt-label">Active users</span>
              <span className="stt-value">{s.active_users ?? 0}</span>
            </div>
            <div className="stt-row">
              <span className="stt-label">Latest event</span>
              <span className="stt-value">{formatET(s.latest_event)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusIndicator({ status }) {
  if (!status || Object.keys(status).length === 0) return null;
  return (
    <div className="status-bar">
      {Object.keys(status).map((slug) => (
        <StatusItem key={slug} slug={slug} s={status[slug]} />
      ))}
    </div>
  );
}

export default function App() {
  const [orgs, setOrgs] = useState([]);
  const [selectedOrg, setSelectedOrg] = useState(null);
  const [status, setStatus] = useState({});
  const [theme, setTheme] = useState(localStorage.getItem("dlp-theme") || "default");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("dlp-theme", theme);
  }, [theme]);

  useEffect(() => {
    getOrgs().then(setOrgs).catch(console.error);
  }, []);

  useEffect(() => {
    const load = () => getStatus().then(setStatus).catch(console.error);
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, []);

  const header = (
    <header className="header">
      <h1>Claude DLP</h1>
      <div className="header-controls">
        <select
          className="org-selector"
          value={selectedOrg || ""}
          onChange={(e) => setSelectedOrg(e.target.value || null)}
        >
          <option value="">All Organizations</option>
          {orgs.map((o) => (
            <option key={o.slug} value={o.slug}>{o.name}</option>
          ))}
        </select>
        <select
          className="theme-toggle"
          value={theme}
          onChange={(e) => setTheme(e.target.value)}
        >
          <option value="default">Default</option>
          <option value="soc">SOC</option>
          <option value="saas">Modern</option>
        </select>
        <StatusIndicator status={status} />
      </div>
    </header>
  );

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout header={header} />}>
          <Route index element={<DashboardPage org={selectedOrg} />} />
          <Route path="users" element={<UsersPage org={selectedOrg} />} />
          <Route path="events" element={<EventsPage org={selectedOrg} />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
