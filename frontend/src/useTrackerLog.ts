// Logging on a tracker, from its row and from the folded Quest bar: queued, so it works offline. The last log can
// be taken back for 5 seconds (a -1 on the log's own day, even just past midnight).
import { useEffect, useState } from "react";
import type { Tracker } from "./api";
import { trackerLog } from "./gameView";
import type { Enqueue } from "./useLocal";

const UNDO_MS = 5000;

export function useTrackerLog(tracker: Tracker, enqueue: Enqueue) {
  const [last, setLast] = useState<{ at: number; amount: number } | null>(null); // while Undo shows

  useEffect(() => {
    if (!last) return;
    const timer = window.setTimeout(() => setLast(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [last]);

  function add(amount: number) {
    const at = new Date();
    void enqueue(trackerLog(tracker.id, amount, at));
    setLast({ at: at.getTime(), amount });
  }

  function undo() {
    if (!last) return;
    setLast(null);
    void enqueue(trackerLog(tracker.id, -last.amount, new Date(last.at)));
  }

  return { last, add, undo };
}
