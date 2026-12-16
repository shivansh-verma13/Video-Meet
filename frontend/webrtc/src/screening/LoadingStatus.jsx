import "./loading-states.css";

export function LoadingMark() {
  return <span className="vm-loading-mark" aria-hidden="true" />;
}

export function InlineLoading({ children, className = "" }) {
  return <p className={"vm-inline-loading " + className} role="status">
    <LoadingMark /><span>{children}</span>
  </p>;
}
