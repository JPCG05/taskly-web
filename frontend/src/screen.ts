// Which screen shows: Today (every list), List or Board (the chosen list), or Quest (the game, which needs no
// list). A phone has them as tabs, with the Quest in the middle and Focus at the end, which opens a window
// (FocusWindow.tsx) and so isn't a screen. From 700px (useWide.ts) Today and the lists are the tabs, List and
// Board are two views of each, and the Quest is the bar above them, folded or open. All kept on this device; a
// new one starts on List, or wide on Today.
export type Screen = "today" | "list" | "board" | "quest";
export type View = "list" | "board";

const KEY = "taskly.screen";
const VIEW = "taskly.view";
const CAMP = "taskly.camp";
const RECAP = "taskly.recap";
const CHAT = "taskly.chat";
export const SCREENS: { screen: Screen; label: string }[] = [
  { screen: "today", label: "Today" },
  { screen: "list", label: "List" },
  { screen: "quest", label: "Quest" },
  { screen: "board", label: "Board" },
];

// localStorage can throw (private windows, blocked storage): then nothing is remembered.
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // not remembered; harmless
  }
}

export function savedScreen(wide = false): Screen {
  const saved = read(KEY);
  return SCREENS.find((s) => s.screen === saved)?.screen ?? (wide ? "today" : "list"); // "focus" was a screen once
}

export const saveScreen = (screen: Screen): void => write(KEY, screen);

// The wide layout's: how Today and the lists show, and whether the Quest is open.
export const savedView = (): View => (read(VIEW) === "list" ? "list" : "board");
export const saveView = (view: View): void => write(VIEW, view);
export const savedCamp = (): boolean => read(CAMP) === "open";
export const saveCamp = (open: boolean): void => write(CAMP, open ? "open" : "folded");

// Whether the chat opens large, in the middle of a wide window.
export const savedLargeChat = (): boolean => read(CHAT) === "large";
export const saveLargeChat = (large: boolean): void => write(CHAT, large ? "large" : "small");

// The last week ("2026-W52") whose recap was watched on this device, or put away.
export const savedRecap = (): string | null => read(RECAP);
export const saveRecap = (week: string): void => write(RECAP, week);
