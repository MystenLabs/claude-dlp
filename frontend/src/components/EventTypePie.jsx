import { useEffect, useState } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { getEventTypes } from "../api";
import { PIE as COLORS } from "../palette";

function shortLabel(type) {
  return type
    .replace("claude_", "")
    .replace("platform_", "")
    .replace("org_", "")
    .replace(/_/g, " ");
}

export default function EventTypePie({ org }) {
  const [data, setData] = useState([]);

  useEffect(() => {
    const load = () => getEventTypes(org).then(setData).catch(console.error);
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [org]);

  if (data.length === 0) {
    return (
      <div className="panel">
        <h2>Event Types</h2>
        <div className="empty">No data</div>
      </div>
    );
  }

  const total = data.reduce((s, d) => s + d.count, 0);

  return (
    <div className="panel">
      <h2>Event Types</h2>
      <div className="pie-layout">
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie
              data={data}
              dataKey="count"
              nameKey="type"
              cx="50%"
              cy="50%"
              innerRadius={50}
              outerRadius={85}
              paddingAngle={2}
            >
              {data.map((_, i) => (
                <Cell key={i} fill={COLORS[i % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value, name) => [`${value} (${((value / total) * 100).toFixed(1)}%)`, shortLabel(name)]}
              contentStyle={{ background: "#1e293b", border: "1px solid #334155", borderRadius: 6, fontSize: 12, color: "#e2e8f0" }}
              itemStyle={{ color: "#e2e8f0" }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pie-legend">
          {data.slice(0, 8).map((d, i) => (
            <div key={d.type} className="pie-legend-item">
              <span className="pie-dot" style={{ background: COLORS[i % COLORS.length] }} />
              <span className="pie-label">{shortLabel(d.type)}</span>
              <span className="pie-count">{d.count}</span>
            </div>
          ))}
          {data.length > 8 && (
            <div className="pie-legend-item">
              <span className="pie-dot" style={{ background: "#64748b" }} />
              <span className="pie-label">+ {data.length - 8} more</span>
              <span className="pie-count">{data.slice(8).reduce((s, d) => s + d.count, 0)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
