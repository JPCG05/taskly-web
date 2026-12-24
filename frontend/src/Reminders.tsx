// The Reminders panel, from the header's menu: turn notifications on or off on this device, send a test, and
// choose which reminders come (the user's, for every device): when a timed task is due, the morning summary
// at a time of their choosing, and the debrief nudge at the Quest's debrief time. Needs a connection.
import { useEffect, useRef, useState } from "react";
import { reminderMessage as messageOf } from "./messages";
import { deviceHint, deviceState, loadSettings, saveSettings, test, turnOff, turnOn, type DeviceState, type ReminderSettings } from "./push";

export function Reminders({ onDone }: { onDone: () => void }) {
  const [state, setState] = useState<DeviceState | null>(null);
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null); // the morning time being typed, saved when the field is left
  const latest = useRef(0); // the newest save: an older answer arriving after it is ignored

  useEffect(() => {
    void deviceState().then(setState);
    loadSettings().then(setSettings, (e) => setError(messageOf(e)));
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await action();
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }

  const toggleDevice = () => run(async () => {
    if (state === "on") {
      await turnOff();
      setState("off");
    } else {
      const now = await turnOn();
      setState(now);
      if (now === "on") setNote("Reminders are on for this device.");
    }
  });

  const sendTest = () => run(async () => {
    await test();
    setNote("Sent. It should pop up in a few seconds.");
  });

  // A switch shows its new state at once and goes back if the save fails. Saving doesn't disable the fields,
  // which would take the focus from the one being used.
  async function change(changes: Partial<ReminderSettings>) {
    if (!settings) return;
    const before = settings;
    const mine = ++latest.current;
    setSettings({ ...settings, ...changes });
    setError(null);
    setNote(null);
    try {
      const saved = await saveSettings(changes);
      if (mine === latest.current) setSettings(saved);
    } catch (e) {
      if (mine === latest.current) setSettings(before);
      setError(messageOf(e));
    }
  }

  function saveTime() {
    if (settings && time && time !== settings.morning_at) void change({ morning_at: time });
    setTime(null);
  }

  return (
    <section className="card panel stack" aria-label="Reminders">
      <h2 className="reminders-title">Reminders</h2>
      {state && <p className="hint">{deviceHint(state, navigator.userAgent)}</p>}
      {(state === "on" || state === "off") && (
        <div className="row">
          <button type="button" className={state === "on" ? "text" : "primary"} onClick={toggleDevice} disabled={busy}>
            {state === "on" ? "Turn off on this device" : "Turn on for this device"}
          </button>
          {state === "on" && <button type="button" className="text" onClick={sendTest} disabled={busy}>Send a test</button>}
        </div>
      )}
      {settings && (
        <fieldset className="stack reminder-kinds" disabled={busy}>
          <legend className="hint">On every device with reminders on:</legend>
          <label className="reminder-option">
            <input type="checkbox" checked={settings.due} onChange={(e) => change({ due: e.target.checked })} />
            <span>When a task with a time is due</span>
          </label>
          <label className="reminder-option">
            <input type="checkbox" checked={settings.morning} onChange={(e) => change({ morning: e.target.checked })} />
            <span>Each morning: what's due today and the day's quests</span>
          </label>
          {settings.morning && (
            <label className="reminder-at">
              At
              <input type="time" value={time ?? settings.morning_at} onChange={(e) => setTime(e.target.value)} onBlur={saveTime}
                onKeyDown={(e) => e.key === "Enter" && saveTime()} />
            </label>
          )}
          <label className="reminder-option">
            <input type="checkbox" checked={settings.debrief} onChange={(e) => change({ debrief: e.target.checked })} />
            <span>In the evening, if the Quest's day is still open: at the debrief time set there. On Sundays, when your week is ready too</span>
          </label>
        </fieldset>
      )}
      {note && <p className="hint" role="status">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button type="button" className="text" onClick={onDone}>Close</button>
      </div>
    </section>
  );
}
