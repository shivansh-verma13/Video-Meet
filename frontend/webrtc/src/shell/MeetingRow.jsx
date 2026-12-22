import { Link } from "react-router-dom";

// One row for every meeting or follow-up list (Home, Meetings, Follow-ups).
// tone: "warn" | "ok" | undefined. status is the pill text; action is { to, label }.
export default function MeetingRow({ title, meta, tone, status, action, initial }) {
  return <li className="ad-row">
    <div className="ad-row-who">
      <span className="ad-ava" aria-hidden="true">{(initial ?? title).trim().charAt(0).toUpperCase()}</span>
      <div>
        <strong>{title}</strong>
        {meta && <span className="ad-small">{meta}</span>}
      </div>
    </div>
    <div className="ad-row-act">
      {status && <span className={"ad-pill" + (tone ? " ad-pill--" + tone : "")}>{status}</span>}
      {action && <Link className="ad-btn ad-btn--sm" to={action.to}>{action.label}</Link>}
    </div>
  </li>;
}

export function RowList({ children, label }) {
  return <ul className="ad-glass ad-list" aria-label={label}>{children}</ul>;
}

export function EmptyState({ title, children }) {
  return <div className="ad-glass ad-empty"><strong>{title}</strong><p className="ad-muted">{children}</p></div>;
}
