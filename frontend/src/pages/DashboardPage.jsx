import { useState } from "react";
import MetricCards from "../components/MetricCards";
import ActivityChart from "../components/ActivityChart";
import EventFeed from "../components/EventFeed";
import UserRiskTable from "../components/UserRiskTable";
import EventTypePie from "../components/EventTypePie";

export default function DashboardPage({ org }) {
  const [chartFilter, setChartFilter] = useState(null);

  const handleChartClick = (severity, hourISO) => {
    const start = new Date(hourISO.endsWith("Z") ? hourISO : hourISO + "Z");
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    setChartFilter({ severity, after: start.toISOString(), before: end.toISOString() });
  };

  return (
    <>
      <MetricCards org={org} />
      <div className="grid-2col">
        <ActivityChart org={org} onBarClick={handleChartClick} />
        <EventTypePie org={org} />
      </div>
      <UserRiskTable org={org} />
      <EventFeed org={org} chartFilter={chartFilter} onClearChartFilter={() => setChartFilter(null)} />
    </>
  );
}
