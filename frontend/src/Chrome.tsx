// Small pieces every screen shares: the wordmark, an avatar, the decorative blobs behind the
// page, the play and pause shapes (filled, unlike Lucide's), and the empty-state box.
import type { ReactNode } from "react";

export function Wordmark() {
  return (
    <div className="wordmark">
      {/* The app's icon (public/icon.svg), drawn inline so it needs no fetch. */}
      <svg className="wordmark-mark" viewBox="0 0 512 512" aria-hidden="true">
        <rect width="512" height="512" rx="112" fill="#398fc9" />
        <circle cx="256" cy="100" r="26" fill="#e2b85c" />
        <rect x="236" y="104" width="40" height="76" rx="14" fill="#e2b85c" />
        <rect x="136" y="176" width="240" height="50" rx="25" fill="#f8f4f4" />
        <path d="M226 222h60v138l-30 56-30-56z" fill="#f8f4f4" stroke="#f8f4f4" strokeWidth="8" strokeLinejoin="round" />
      </svg>
      taskly
    </div>
  );
}

// The first letter of a username, as it's written ("s" for scalza).
export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  return (
    <span className={`avatar avatar-${size}`} aria-hidden="true">
      {Array.from(name)[0] ?? "?"}
    </span>
  );
}

export function Blobs() {
  return (
    <div className="blobs" aria-hidden="true">
      <span className="blob blob-big pebble-a" />
      <span className="blob blob-small pebble-b" />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty-box">{children}</p>;
}

export function PlayIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" />
    </svg>
  );
}

export function PauseIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="4" width="4" height="16" rx="1.5" />
      <rect x="14" y="4" width="4" height="16" rx="1.5" />
    </svg>
  );
}
