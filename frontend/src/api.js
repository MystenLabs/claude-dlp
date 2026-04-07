const BASE = "/api";

async function fetchJSON(path) {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

export const getOrgs = () => fetchJSON("/orgs");
export const getStatus = () => fetchJSON("/status");

export const getMetrics = (org) =>
  fetchJSON(`/metrics${org ? `?org=${org}` : ""}`);

export const getEvents = ({ severity, org, after, before, limit } = {}) => {
  const params = new URLSearchParams();
  params.set("limit", String(limit || 50));
  if (severity) params.set("severity", severity);
  if (org) params.set("org", org);
  if (after) params.set("after", after);
  if (before) params.set("before", before);
  return fetchJSON(`/events?${params}`);
};

export const getEvent = (id) => fetchJSON(`/events/${id}`);

export const flagEvent = (id) =>
  fetch(`${BASE}/events/${id}/flag`, { method: "POST" }).then((r) => r.json());

export const getUsers = (org) =>
  fetchJSON(`/users${org ? `?org=${org}` : ""}`);

export const getUserProfile = (userId, org) =>
  fetchJSON(`/users/${userId}${org ? `?org=${org}` : ""}`);

export const getActivityChart = (org) =>
  fetchJSON(`/activity-chart${org ? `?org=${org}` : ""}`);

export const getUserTrend = (userId, org) =>
  fetchJSON(`/users/${userId}/trend${org ? `?org=${org}` : ""}`);

export const getEventTypes = (org) =>
  fetchJSON(`/event-types${org ? `?org=${org}` : ""}`);
