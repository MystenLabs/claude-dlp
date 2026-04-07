import { NavLink } from "react-router-dom";
import { useState, useEffect } from "react";

const NAV_ITEMS = [
  { path: "/", label: "Dashboard", icon: "\u25A3" },
  { path: "/users", label: "Users", icon: "\u2606" },
  { path: "/events", label: "Events", icon: "\u26A0" },
];

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("sidebar-collapsed") === "true"
  );

  useEffect(() => {
    localStorage.setItem("sidebar-collapsed", collapsed);
  }, [collapsed]);

  return (
    <nav className={`sidebar ${collapsed ? "collapsed" : ""}`}>
      <div className="sidebar-accent" />
      <div className="sidebar-inner">
        <div className="sidebar-brand">{collapsed ? "D" : "DLP"}</div>
        <div className="sidebar-nav">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
              title={collapsed ? item.label : undefined}
            >
              <span className="sidebar-icon">{item.icon}</span>
              {!collapsed && <span className="sidebar-label">{item.label}</span>}
            </NavLink>
          ))}
        </div>
        <button
          className="sidebar-collapse-btn"
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Expand" : "Collapse"}
        >
          <span className="sidebar-icon">{collapsed ? "\u2192" : "\u2190"}</span>
          {!collapsed && <span className="sidebar-label">Collapse</span>}
        </button>
      </div>
    </nav>
  );
}
