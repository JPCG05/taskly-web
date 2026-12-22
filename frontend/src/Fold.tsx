// A part of the Quest that stays closed until it's wanted: "Rewards and wins", "Still waiting". opened: it opens
// by itself when this turns true (a reward to claim).
import { ChevronDown } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

type Props = { label: string; note?: string; opened?: boolean; children: ReactNode };

export function Fold({ label, note, opened = false, children }: Props) {
  const [open, setOpen] = useState(opened);
  useEffect(() => {
    if (opened) setOpen(true);
  }, [opened]);
  return (
    <div className="fold">
      <button type="button" className="fold-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="fold-label">{label}</span>
        {note && <span className="fold-note">{note}</span>}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && <div className="fold-body">{children}</div>}
    </div>
  );
}
