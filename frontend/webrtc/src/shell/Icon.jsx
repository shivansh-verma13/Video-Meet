const paths = {
  home: <><path d="M4 11l8-7 8 7v9H4z" /><path d="M10 20v-6h4v6" /></>,
  video: <><rect x="3" y="6" width="13" height="12" rx="2.5" /><path d="M16 10.5l5-3v9l-5-3z" /></>,
  task: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  logo: <><circle cx="9" cy="12" r="5" /><circle cx="15" cy="12" r="5" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />,
  auto: <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" /></>,
  logout: <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" />,
  cal: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  lock: <><rect x="5" y="10" width="14" height="10" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.7-4.4 4-6.5 8-6.5s7.3 2.1 8 6.5" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20c.5-4 3-6 6-6s5.5 2 6 6" /><path d="M16 5a3.5 3.5 0 0 1 0 7M18 14.5c1.8.7 2.8 2.6 3 5.5" /></>,
  mic: <><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  cam: <><rect x="3" y="6" width="13" height="12" rx="2.5" /><path d="M16 10.5l5-3v9l-5-3z" /></>,
  cc: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M10.5 10.2a2 2 0 1 0 0 3.6M17 10.2a2 2 0 1 0 0 3.6" /></>,
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  end: <path d="M3 14c5-5 13-5 18 0l-2.5 3-3.5-1.5V13a9 9 0 0 0-6 0v2.5L5.5 17z" />,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9" /></>,
  shield: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></>,
  doc: <><path d="M6 3h8l5 5v13H6z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  edit: <path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  pin: <path d="m15 3 6 6-2 2-2-1-4 4v3l-1 1-6-6 1-1h3l4-4-1-2zM9 15l-5 5" />,
  send: <path d="M12 19V5m-6 6 6-6 6 6" />,
  chevron: <path d="M7 10l5 5 5-5" />,
  alert: <><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17.5h.01" /></>,
};

// off draws a diagonal slash over the glyph (muted mic, camera off).
export function Icon({ name, off = false }) {
  return <svg className="ad-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{paths[name]}{off && <path d="M4 4l16 16" />}</svg>;
}

export function Brand({ markOnly = false }) {
  return <>
    <span className="ad-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="9" cy="12" r="5" /><circle cx="15" cy="12" r="5" /></svg></span>
    {!markOnly && "VideoMeet"}
  </>;
}
