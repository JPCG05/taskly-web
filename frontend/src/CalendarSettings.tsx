// A list's Google Calendar, in its settings: connect, which of your own calendars this list goes to, whether
// its notes go too, and disconnect. Shown only when the server is set up for Google. Online only, like the
// rest of the settings. The page never holds a Google token.
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { ApiError } from "./api";
import { chooseCalendar, connectGoogle, disconnectGoogle, googleStatus, returnMessage, takeReturn, type GoogleStatus } from "./googleCalendar";

type Props = { listId: string };

export function CalendarSettings({ listId }: Props) {
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [note, setNote] = useState(() => returnMessage(takeReturn()));
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function load() {
    try {
      setStatus(await googleStatus());
    } catch {
      setStatus(null);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function act(request: () => Promise<unknown>, reload = true) {
    setBusy(true);
    try {
      await request();
      setNote(null);
    } catch (e) {
      setNote({ text: e instanceof ApiError ? e.message : "That needs a connection.", error: true });
    }
    if (reload) await load();
    setBusy(false);
  }

  if (status === null || !status.available) return null;
  return (
    <GoogleView
      status={status} listId={listId} note={note} busy={busy} confirming={confirming}
      onConnect={() => void act(connectGoogle, false)}
      onChoose={(calendarId, sendNotes) => void act(() => chooseCalendar(listId, calendarId, sendNotes))}
      onConfirm={setConfirming}
      onDisconnect={() => { setConfirming(false); void act(disconnectGoogle); }}
    />
  );
}

type ViewProps = {
  status: GoogleStatus; listId: string; note: { text: string; error: boolean } | null; busy: boolean; confirming: boolean;
  onConnect: () => void; onChoose: (calendarId: string | null, sendNotes: boolean) => void;
  onConfirm: (confirming: boolean) => void; onDisconnect: () => void;
};

export function GoogleView({ status, listId, note, busy, confirming, onConnect, onChoose, onConfirm, onDisconnect }: ViewProps) {
  const chosen = status.lists.find((choice) => choice.list_id === listId);
  const calendars = status.calendars ?? [];
  // A chosen calendar Google didn't list this time still shows, by its saved name.
  const options = chosen && !calendars.some((c) => c.id === chosen.calendar_id)
    ? [...calendars, { id: chosen.calendar_id, name: chosen.calendar_name, primary: false }]
    : calendars;
  const message = note && <p className={note.error ? "error" : "hint"} role={note.error ? "alert" : "status"}>{note.text}</p>;

  if (!status.connected) {
    return (
      <div className="google-calendar stack">
        <h2>Google Calendar</h2>
        <p className="hint">Show this list's tasks with a due date on one of your Google calendars, with its reminders.</p>
        {message}
        <div className="row">
          <button type="button" className="primary" disabled={busy} onClick={onConnect}>Connect Google Calendar</button>
        </div>
      </div>
    );
  }

  return (
    <div className="google-calendar stack">
      <h2>Google Calendar</h2>
      {message}
      {status.problem && <p className="error" role="alert">{status.problem}</p>}
      {status.problem?.includes("Connect again") && (
        <div className="row">
          <button type="button" className="primary" disabled={busy} onClick={onConnect}>Connect again</button>
        </div>
      )}
      {status.calendars !== null && (
        <>
          <label className="select">
            <select aria-label="calendar for this list" value={chosen?.calendar_id ?? ""} disabled={busy}
                    onChange={(e) => onChoose(e.target.value || null, chosen?.send_notes ?? false)}>
              <option value="">Not on a calendar</option>
              {options.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </label>
          {chosen && (
            <label className="check-label">
              <input type="checkbox" checked={chosen.send_notes} disabled={busy}
                     onChange={(e) => onChoose(chosen.calendar_id, e.target.checked)} />
              Send the tasks' notes too
            </label>
          )}
          <p className="hint">
            {chosen
              ? "Tasks with a due date show there within a minute, and Google Calendar reminds you. Only the title, the date and a link to Taskly go to Google" + (chosen.send_notes ? ", with the notes." : ".")
              : "Only calendars you own are listed."}
          </p>
        </>
      )}
      {confirming ? (
        <div className="row confirm">
          <span>Disconnect {status.email}? Events already on your calendars stay there.</span>
          <button type="button" className="primary" disabled={busy} onClick={onDisconnect}>Disconnect</button>
          <button type="button" className="text" onClick={() => onConfirm(false)}>Cancel</button>
        </div>
      ) : (
        <div className="row">
          <span className="hint">Connected as {status.email}</span>
          <button type="button" className="text" onClick={() => onConfirm(true)}>Disconnect</button>
        </div>
      )}
    </div>
  );
}
