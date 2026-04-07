import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";

export default function Layout({ header }) {
  return (
    <div className="layout">
      <Sidebar />
      <div className="main-content">
        {header}
        <div className="page-content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
