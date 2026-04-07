import { useEffect, useState } from "react";
import { getMetrics } from "../api";
import { METRIC } from "../palette";

const CARDS = [
  { key: "critical_events", label: "Critical Events", color: METRIC.critical },
  { key: "file_uploads", label: "File Uploads", color: METRIC.uploads },
  { key: "sharing_changes", label: "Sharing Changes", color: METRIC.sharing },
  { key: "active_users", label: "Active Users", color: METRIC.users },
];

export default function MetricCards({ org }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    const load = () => getMetrics(org).then(setData).catch(console.error);
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [org]);

  if (!data) return <div className="metric-cards">Loading...</div>;

  return (
    <div className="metric-cards">
      {CARDS.map((c) => (
        <div key={c.key} className="metric-card" style={{ borderTop: `3px solid ${c.color}` }}>
          <div className="metric-value">{data[c.key] ?? 0}</div>
          <div className="metric-label">{c.label}</div>
        </div>
      ))}
    </div>
  );
}
