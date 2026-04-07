import { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
} from "recharts";
import { getActivityChart } from "../api";
import { SEVERITY as SEVERITY_COLORS } from "../palette";

function formatHourET(utcHour) {
  const d = new Date(utcHour.endsWith("Z") ? utcHour : utcHour + "Z");
  return d.toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export default function ActivityChart({ org, onBarClick }) {
  const [data, setData] = useState([]);

  useEffect(() => {
    const load = () => getActivityChart(org).then(setData).catch(console.error);
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [org]);

  const handleClick = (dataKey, entry) => {
    if (entry && entry.hour && onBarClick) {
      onBarClick(dataKey, entry.hour);
    }
  };

  return (
    <div className="panel">
      <h2>Activity (last 24h) <span className="tz-label">ET</span></h2>
      {data.length === 0 ? (
        <div className="empty">No activity data</div>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={data}>
            <XAxis
              dataKey="hour"
              tickFormatter={formatHourET}
              tick={{ fontSize: 12 }}
            />
            <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
            <Tooltip
              labelFormatter={formatHourET}
              contentStyle={{ background: "#1e293b", border: "1px solid #334155", borderRadius: 6 }}
            />
            <Legend />
            {Object.entries(SEVERITY_COLORS)
              .filter(([key]) => key !== "low")
              .map(([key, color]) => (
              <Bar
                key={key}
                dataKey={key}
                stackId="a"
                fill={color}
                cursor="pointer"
                onClick={(entry) => handleClick(key, entry)}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
