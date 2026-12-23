// The top of every signed-in screen: the wordmark, in the wide layout the lists (ListTabs.tsx; in a row of their own
// under 1100px) and the timer (a phone has its tabs in the bar at the bottom, see TabBar), search (opens
// SearchScreen), the chat (ChatPanel.tsx), who is logged in and a menu (the burger button; wide, the avatar) with the light/dark choice, "Sync" (send waiting changes and download the latest now; the result shows in the status
// line), "Download" (install as an app), "Change class" (the Quest's; ListsPage opens its screen),
// "Reminders" (notifications on this device, Reminders.tsx), "Google Calendar" (CalendarSettings.tsx, a window), "Change password" and "Log out" (the logout itself lives in App, so it survives the switch to the
// login screen when the session has expired).
import { Menu, Search, Sparkles, Swords } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChangePassword } from "./ChangePassword";
import { Avatar, PauseIcon, PlayIcon, Wordmark } from "./Chrome";
import { sync } from "./device";
import { promptInstall, useInstall } from "./install";
import { Reminders } from "./Reminders";
import { CalendarSettings } from "./CalendarSettings";
import { takeReturn } from "./googleCalendar";
import { SCREENS, type Screen } from "./screen";
import { currentTheme, setTheme, systemDark, type Theme } from "./theme";
import { clock, remainingAt, runLabel, type Timer } from "./timer";
import { useDismiss } from "./useDismiss";
import { useHeightVar } from "./useHeightVar";
import { useNow } from "./useTimer";
import { useMedia, useWide } from "./useWide";

type Props = {
  username: string;
  lists: ReactNode; // the wide layout's tabs
  timer: Timer;
  focusTitle: string | undefined; // the task being focused on
  searching: boolean;
  chatting: boolean; // the chat is open (ChatPanel.tsx)
  online: boolean;
  onPlay: () => void;
  onFocus: () => void;
  onSearch: () => void;
  onChat: () => void;
  onChangeClass?: () => void; // left out when the game isn't here yet, or is from before classes
  onLogout: () => void;
  focusMenu: boolean; // as it appears: back from the class test or from changing class, which is in the menu
};

export function Header({ username, lists, timer, focusTitle, searching, chatting, online, onPlay, onFocus, onSearch, onChat, onChangeClass, onLogout, focusMenu }: Props) {
  const wide = useWide();
  const oneRow = useMedia("(min-width: 1100px)");
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const [reminding, setReminding] = useState(false);
  // Back from Google's sign-in (/?google=...): the Google Calendar window opens and says how it went.
  const [calendar, setCalendar] = useState<{ back: string | null } | null>(() => {
    const back = takeReturn();
    return back === null ? null : { back };
  });
  const [steps, setSteps] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const install = useInstall();
  const menu = useRef<HTMLDivElement>(null);
  const toggleButton = useRef<HTMLButtonElement>(null);
  const pinned = useHeightVar("--stick-top"); // the header stays at the top (style.css, "Pinned")

  useEffect(() => {
    if (focusMenu) toggleButton.current?.focus({ preventScroll: true });
  }, []);

  useDismiss(open, () => setOpen(false), menu, toggleButton);

  // Every item closes the menu first.
  const pick = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  async function syncNow() {
    setSyncing(true);
    await sync.request(); // always resolves
    setSyncing(false);
  }

  function download() {
    if (install === "prompt") promptInstall().catch(() => setSteps(true));
    else setSteps(!steps);
  }

  const themeLabel = theme === "dark" ? "Light mode" : "Dark mode";

  return (
    <>
      <header className="top" ref={pinned}>
        <Wordmark />
        {oneRow && lists}
        <div className="who">
          {wide && <MiniTimer timer={timer} title={focusTitle} onPlay={onPlay} onOpen={onFocus} />}
          <button
            type="button"
            className={wide ? "round outline" : "round"}
            aria-label="Search"
            aria-pressed={searching}
            title="Search every list"
            onClick={onSearch}
          >
            <Search size={wide ? 18 : 20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={wide ? "round outline" : "round"}
            aria-label="Chat"
            aria-expanded={chatting}
            title="Chat about your tasks"
            onClick={onChat}
          >
            <Sparkles size={wide ? 18 : 20} aria-hidden="true" />
          </button>
          {!wide && <Avatar name={username} />}
          <div className="menu" ref={menu}>
            <button
              type="button"
              className="round"
              ref={toggleButton}
              aria-label="Menu"
              aria-expanded={open}
              aria-controls="account-menu"
              onClick={() => setOpen(!open)}
            >
              {wide ? <Avatar name={username} /> : <Menu size={20} aria-hidden="true" />}
            </button>
            {open && (
              <div className="menu-items" id="account-menu">
                <span className="menu-who">{username}</span>
                <button type="button" onClick={pick(() => void syncNow())} disabled={syncing}>
                  {syncing ? "Syncing…" : "Sync"}
                </button>
                <button type="button" onClick={pick(toggleTheme)}>{themeLabel}</button>
                {install !== "installed" && <button type="button" onClick={pick(download)}>Download</button>}
                {onChangeClass && (
                  <button type="button" onClick={pick(onChangeClass)} disabled={!online} title={online ? undefined : "Needs a connection"}>Change class</button>
                )}
                <button type="button" onClick={pick(() => setReminding(!reminding))} disabled={!online} title={online ? undefined : "Needs a connection"}>Reminders</button>
                <button type="button" onClick={pick(() => setCalendar({ back: null }))} disabled={!online} title={online ? undefined : "Needs a connection"}>Google Calendar</button>
                <button type="button" onClick={pick(() => setChanging(!changing))}>Change password</button>
                <button type="button" onClick={pick(onLogout)}>Log out</button>
              </div>
            )}
          </div>
        </div>
      </header>
      {wide && !oneRow && lists && <div className="lists-row">{lists}</div>}
      {steps && install !== "installed" && <InstallSteps onClose={() => setSteps(false)} />}
      {reminding && <Reminders onDone={() => setReminding(false)} />}
      {calendar && <CalendarSettings back={calendar.back} onDone={() => setCalendar(null)} />}
      {changing && <ChangePassword onDone={() => setChanging(false)} />}
    </>
  );
}

// The timer in the wide header: play or pause, the clock and the task. Playing opens the Focus window, as does the clock.
function MiniTimer({ timer, title, onPlay, onOpen }: { timer: Timer; title: string | undefined; onPlay: () => void; onOpen: () => void }) {
  const now = useNow(timer.running);
  return (
    <div className="mini-timer">
      <button type="button" className="mini-play" aria-label={`${runLabel(timer, now)} the timer`} onClick={onPlay}>
        {timer.running ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
      </button>
      <button type="button" className="mini-clock" aria-label="open the Focus window" onClick={onOpen}>
        <b>{clock(remainingAt(timer, now))}</b>
        <span>{timer.mode === "focus" ? title ?? "Focus" : "On a break"}</span>
      </button>
    </div>
  );
}

// The phone's tab bar, at the bottom of the screen: the Quest raised in the middle, and Focus, which opens its
// window; while the timer runs, its clock is the tab's name.
export function TabBar({ screen, timer, onScreen, onFocus }: { screen: Screen; timer: Timer; onScreen: (screen: Screen) => void; onFocus: () => void }) {
  const now = useNow(timer.running);
  return (
    <div className="tabbar">
      <nav aria-label="Screens">
        {SCREENS.map((s) => (
          <button key={s.screen} type="button" className={s.screen === "quest" ? "tab-quest" : undefined} aria-current={s.screen === screen ? "page" : undefined}
                  onClick={() => onScreen(s.screen)}>
            {s.screen === "quest" && <Swords size={22} aria-hidden="true" />}
            {s.label}
          </button>
        ))}
        <button type="button" className={timer.running ? "tab-clock" : undefined} aria-haspopup="dialog" aria-label={timer.running ? "Focus, the timer is running" : undefined} onClick={onFocus}>
          {timer.running ? clock(remainingAt(timer, now)) : "Focus"}
        </button>
      </nav>
    </div>
  );
}

// Light or dark; until someone chooses, the page follows the device, which can change while it's open.
function useTheme(): [Theme, () => void] {
  const [theme, setShown] = useState<Theme>(currentTheme);

  useEffect(() => {
    const follow = () => setShown(currentTheme());
    systemDark.addEventListener("change", follow);
    return () => systemDark.removeEventListener("change", follow);
  }, []);

  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setShown(next);
  }

  return [theme, toggle];
}

function InstallSteps({ onClose }: { onClose: () => void }) {
  return (
    <div className="card panel stack">
      <p className="hint">Install Taskly to open it like an app and use it offline:</p>
      <ul className="steps">
        <li><b>iPhone or iPad (Safari):</b> Share → Add to Home Screen</li>
        <li><b>Android (Chrome):</b> menu → Install app</li>
        <li><b>Computer (Chrome or Edge):</b> the install icon at the end of the address bar</li>
        <li><b>Mac (Safari):</b> File → Add to Dock</li>
      </ul>
      <p className="hint">Already installed? Open Taskly from your home screen or apps.</p>
      <div className="row">
        <button type="button" className="text" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
