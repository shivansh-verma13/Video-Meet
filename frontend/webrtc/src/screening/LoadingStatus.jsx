import { useEffect, useState } from "react";
import { Brand } from "../shell/Icon.jsx";
import "../design/tokens.css";
import "./loading-states.css";

export function LoadingMark() {
  return <span className="vm-loading-mark" aria-hidden="true" />;
}

export function InlineLoading({ children, className = "" }) {
  return <p className={"vm-inline-loading " + className} role="status">
    <LoadingMark /><span>{children}</span>
  </p>;
}

const SLOW_MS = 4000;

// The whole-page wait: the mark inside a turning ring, what is happening, and (only if it
// takes a while) why. No percentages: nothing here knows how far along the service is.
export function PageLoader({ title = "VideoMeet", heading: Heading = "p", slowNote, children, actions }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!slowNote) return undefined;
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, [slowNote]);
  return <div className="vm-loader">
    <div className="vm-orbit" aria-hidden="true"><i /><i /><span className="vm-orbit-ring" /><span className="vm-orbit-core"><Brand markOnly /></span></div>
    <Heading className="vm-loader-title">{title}</Heading>
    <p className="vm-loader-status" role="status">{children}</p>
    <div className="vm-loader-track" aria-hidden="true"><span /></div>
    <p className="vm-loader-note" aria-live="polite">{slow ? slowNote : ""}</p>
    {actions}
  </div>;
}

const Bone = ({ className = "" }) => <span className={"vm-bone " + className} aria-hidden="true" />;

// Placeholders shaped like what is coming, so the page doesn't jump when it arrives.
export function ListSkeleton({ children, rows = 3 }) {
  return <div className="vm-skeleton">
    <p className="vm-inline-loading" role="status"><LoadingMark /><span>{children}</span></p>
    <div className="vm-skeleton-card">
      {Array.from({ length: rows }, (_, i) => <div className="vm-skeleton-row" key={i}>
        <Bone className="vm-bone--dot" /><span className="vm-skeleton-lines"><Bone className="vm-bone--title" /><Bone /></span><Bone className="vm-bone--pill" />
      </div>)}
    </div>
  </div>;
}

export function DocumentSkeleton({ children }) {
  return <div className="vm-skeleton">
    <p className="vm-inline-loading" role="status"><LoadingMark /><span>{children}</span></p>
    <div className="vm-skeleton-split">
      <div className="vm-skeleton-card vm-skeleton-pad"><Bone className="vm-bone--head" /><Bone className="vm-bone--block" /><Bone className="vm-bone--title" /><Bone /><Bone /></div>
      <div className="vm-skeleton-card vm-skeleton-pad"><Bone className="vm-bone--head" /><Bone /><Bone /><Bone className="vm-bone--title" /></div>
    </div>
  </div>;
}

// The shape of the pre-call screen: preview on the left, call panel on the right.
export function CallSkeleton({ children }) {
  return <div className="vm-skeleton vm-skeleton-call">
    <div className="vm-skeleton-stage"><span className="vm-pulse" aria-hidden="true"><i /><i /><i /></span>
      <p role="status">{children}</p></div>
    <div className="vm-skeleton-card vm-skeleton-pad"><Bone className="vm-bone--head" /><Bone /><Bone className="vm-bone--block" /><Bone className="vm-bone--field" /><Bone className="vm-bone--field" /><Bone className="vm-bone--button" /></div>
  </div>;
}
