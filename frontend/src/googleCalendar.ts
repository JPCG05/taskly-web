// Google Calendar (the window in the header's menu): the server's answer and what the page says about it. The page never
// sees a Google token: only the account's address, its calendars' names and the person's own choices.
import { api } from "./api";

export type Calendar = { id: string; name: string; primary: boolean };
export type ListCalendar = { list_id: string; calendar_id: string; calendar_name: string; send_notes: boolean };
export type GoogleStatus = {
  available: boolean; // false: the server isn't set up for Google, so the page shows nothing
  connected: boolean;
  email: string | null;
  problem: string | null;
  calendars: Calendar[] | null; // null when Google couldn't be asked
  lists: ListCalendar[];
  my_lists?: { id: string; name: string }[]; // every list the user is on (missing from a server from before)
  quest_list?: string; // the user's Quests list's id
};

export const googleStatus = () => api<GoogleStatus>("GET", "/api/google");

// Off to Google's sign-in; it comes back to /?google=<result> (google_routes.callback).
export async function connectGoogle(): Promise<void> {
  const { url } = await api<{ url: string }>("POST", "/api/google/connect");
  window.location.assign(url);
}

export const chooseCalendar = (listId: string, calendarId: string | null, sendNotes: boolean) =>
  api("PUT", `/api/google/lists/${listId}`, { calendar_id: calendarId, send_notes: sendNotes });

export const disconnectGoogle = () => api("DELETE", "/api/google");

// What the page says after coming back from Google's sign-in.
export function returnMessage(result: string | null): { text: string; error: boolean } | null {
  switch (result) {
    case null: return null;
    case "connected": return { text: "Google Calendar is connected. Pick a calendar for each list.", error: false };
    case "declined": return { text: "Google Calendar wasn't connected.", error: true };
    case "scopes": return { text: "Taskly needs both permissions Google asks for. Connect again and leave both ticked.", error: true };
    case "expired": return { text: "That sign-in ran out. Connect again.", error: true };
    default: return { text: "Google refused the sign-in. Try again.", error: true };
  }
}

// The ?google= the sign-in comes back with, and the query string without it (the address bar loses it).
export function splitReturn(search: string): { result: string | null; rest: string } {
  const params = new URLSearchParams(search);
  const result = params.get("google");
  params.delete("google");
  const rest = params.toString();
  return { result, rest: rest ? `?${rest}` : "" };
}

export function takeReturn(): string | null {
  const { result, rest } = splitReturn(window.location.search);
  if (result !== null) window.history.replaceState(window.history.state, "", window.location.pathname + rest + window.location.hash);
  return result;
}
