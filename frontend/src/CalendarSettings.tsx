// The Google Calendar window, from the header's menu: connect, then which of your own calendars each of your
// lists goes to (or none), whether its notes go too, and disconnect. Online only, like the rest of the
// settings. The page never holds a Google token. Coming back from Google's sign-in (/?google=...) opens it.
import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { ApiError } from "./api";
import { chooseCalendar, connectGoogle, disconnectGoogle, googleStatus, returnMessage, type GoogleStatus } from "./googleCalendar";
import { closeWindow, openWindow } from "./motion";

type Note = { text: string; error: boolean } | null;

export function CalendarSettings({ back, onDone: onGone }: { back: string | null; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const onDone = () => closeWindow(dialog.current, onGone);
  const [status, setStatus] = useState<GoogleStatus | null | "failed">(null);
  const [note, setNote] = useState<Note>(() => returnMessage(back));
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function load() {
    try {
      setStatus(await googleStatus());
    } catch {
      setStatus("failed");
    }
  }

  useEffect(() => {
    const shown = dialog.current;
    openWindow(shown);
    void load();
    return () => shown?.close();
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

  return (
    <dialog
      ref={dialog}
      className="checklist-dialog calendar-dialog"
      aria-labelledby="calendar-title"
      onCancel={(e) => {
        e.preventDefault(); // closed by unmounting, so React and the dialog agree
        onDone();
      }}
      onClick={(e) => e.target === e.currentTarget && onDone()} // the backdrop
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id="calendar-title">Google Calendar</h2>
          <button type="button" className="delete" aria-label="close" onClick={onDone}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {status === null && <p className="hint">Loading…</p>}
        {status === "failed" && <p className="error" role="alert">That needs a connection.</p>}
        {status !== null && status !== "failed" && (
          <GoogleView
            status={status} note={note} busy={busy} confirming={confirming}
            onConnect={() => void act(connectGoogle, false)}
            onChoose={(listId, calendarId, sendNotes) => void act(() => chooseCalendar(listId, calendarId, sendNotes))}
            onConfirm={setConfirming}
            onDisconnect={() => { setConfirming(false); void act(disconnectGoogle); }}
          />
        )}
      </div>
    </dialog>
  );
}

type ViewProps = {
  status: GoogleStatus; note: Note; busy: boolean; confirming: boolean;
  onConnect: () => void; onChoose: (listId: string, calendarId: string | null, sendNotes: boolean) => void;
  onConfirm: (confirming: boolean) => void; onDisconnect: () => void;
};

export function GoogleView({ status, note, busy, confirming, onConnect, onChoose, onConfirm, onDisconnect }: ViewProps) {
  const message = note && <p className={note.error ? "error" : "hint"} role={note.error ? "alert" : "status"}>{note.text}</p>;

  if (!status.available) {
    return <p className="hint">Google Calendar isn't set up on this server yet.</p>;
  }

  if (!status.connected) {
    return (
      <div className="google-calendar stack">
        <p className="hint">Put your lists' tasks with a due date on your own Google calendars, with their reminders.</p>
        {message}
        <div className="row">
          <button type="button" className="primary" disabled={busy} onClick={onConnect}>Connect Google Calendar</button>
        </div>
      </div>
    );
  }

  const calendars = status.calendars ?? [];
  const lists = status.my_lists ?? [];
  const anyNotes = status.lists.some((choice) => choice.send_notes);

  return (
    <div className="google-calendar stack">
      {message}
      {status.problem && <p className="error" role="alert">{status.problem}</p>}
      {status.problem?.includes("Connect again") && (
        <div className="row">
          <button type="button" className="primary" disabled={busy} onClick={onConnect}>Connect again</button>
        </div>
      )}
      {status.calendars !== null && (
        <>
          <p className="hint">Each list's tasks with a due date show on its calendar within a minute, and Google Calendar reminds you. Only calendars you own are listed.</p>
          {lists.length === 0 && <p className="hint">You have no lists yet.</p>}
          <ul className="calendar-map">
            {lists.map((list) => {
              const chosen = status.lists.find((choice) => choice.list_id === list.id);
              // A chosen calendar Google didn't list this time still shows, by its saved name.
              const options = chosen && !calendars.some((c) => c.id === chosen.calendar_id)
                ? [...calendars, { id: chosen.calendar_id, name: chosen.calendar_name, primary: false }]
                : calendars;
              return (
                <li key={list.id}>
                  <span className="calendar-list-name">
                    {list.name}
                    {list.id === status.quest_list && <small className="hint">Also shows every quest of your days, whatever list it's on.</small>}
                  </span>
                  <label className="select">
                    <select aria-label={`calendar for ${list.name}`} value={chosen?.calendar_id ?? ""} disabled={busy}
                            onChange={(e) => onChoose(list.id, e.target.value || null, chosen?.send_notes ?? false)}>
                      <option value="">Not on a calendar</option>
                      {options.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}
                    </select>
                    <ChevronDown size={16} aria-hidden="true" />
                  </label>
                  {chosen && (
                    <label className="check-label">
                      <input type="checkbox" checked={chosen.send_notes} disabled={busy}
                             onChange={(e) => onChoose(list.id, chosen.calendar_id, e.target.checked)} />
                      Notes too
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="hint">
            Only the title, the date and a link to Taskly go to Google{anyNotes ? ", and the notes of the lists ticked." : "."}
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
