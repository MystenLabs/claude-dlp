import { useEffect, useState } from "react";
import { getUserProfile } from "../api";
import { BADGE_COLORS, riskColor } from "../palette";
import EventModal from "./EventModal";

function timeAgo(iso) {
  if (!iso) return "";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) {
    const mins = Math.floor(diff / 60);
    const secs = Math.floor(diff % 60);
    return secs > 0 ? `${mins}m ${secs}s ago` : `${mins}m ago`;
  }
  if (diff < 86400) {
    const hrs = Math.floor(diff / 3600);
    const mins = Math.floor((diff % 3600) / 60);
    return mins > 0 ? `${hrs}h ${mins}m ago` : `${hrs}h ago`;
  }
  const days = Math.floor(diff / 86400);
  const hrs = Math.floor((diff % 86400) / 3600);
  return hrs > 0 ? `${days}d ${hrs}h ago` : `${days}d ago`;
}

export default function UserProfileModal({ userId, org, onClose }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedEventId, setSelectedEventId] = useState(null);

  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    getUserProfile(userId, org)
      .then(setProfile)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [userId, org]);

  if (!userId) return null;

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget) onClose();
  };

  if (selectedEventId) {
    return (
      <EventModal
        eventId={selectedEventId}
        onClose={() => setSelectedEventId(null)}
      />
    );
  }

  return (
    <div className="modal-backdrop" onClick={handleBackdropClick}>
      <div className="modal modal-wide">
        <div className="modal-header">
          <h3>User Profile</h3>
          <button className="modal-close" onClick={onClose}>
            &times;
          </button>
        </div>

        {loading ? (
          <div className="modal-loading">Loading...</div>
        ) : profile ? (
          <div className="modal-body">
            {/* User summary */}
            <div className="user-profile-header">
              <div className="user-avatar">
                {(profile.email || "?")[0].toUpperCase()}
              </div>
              <div className="user-profile-info">
                <div className="user-profile-email">{profile.email || "Unknown"}</div>
                <div className="user-profile-meta">
                  <span>{profile.total_events} events</span>
                  <span className="user-profile-sep" />
                  <span>Last seen {timeAgo(profile.last_seen)}</span>
                </div>
              </div>
              <div className="user-profile-score">
                <div
                  className="user-score-circle"
                  style={{ borderColor: riskColor(profile.risk_score) }}
                >
                  {profile.risk_score}
                </div>
                <div className="user-score-label">Risk Score</div>
              </div>
            </div>

            {/* Event stream */}
            <div className="modal-section">
              <h4>Activity Stream</h4>
              <div className="user-event-stream">
                {profile.events.map((e) => (
                  <div
                    key={e.id}
                    className="user-event-row clickable"
                    onClick={() => setSelectedEventId(e.id)}
                  >
                    <span
                      className="badge"
                      style={{ background: BADGE_COLORS[e.risk_level] }}
                    >
                      {e.risk_level}
                    </span>
                    <span className="event-type">{e.activity_type}</span>
                    {e.actor_ip && (
                      <span className="user-event-ip">{e.actor_ip}</span>
                    )}
                    <span className="event-time">{timeAgo(e.created_at)}</span>
                  </div>
                ))}
                {profile.events.length === 0 && (
                  <div className="empty">No events for this user</div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="modal-loading">User not found</div>
        )}
      </div>
    </div>
  );
}
