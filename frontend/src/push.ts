// Reminders as notifications on this device (Web Push). The browser gives the page a subscription (an address
// at its push service and two keys) for the server's public key; the page stores it on the server, which sends
// reminders there (taskly/reminders.py). The service worker shows them (public/push-sw.js). Each device is
// turned on by itself, from the Reminders panel; the reminder switches are the user's, on every device.
import { api, ApiError } from "./api";

export type DeviceState = "unsupported" | "blocked" | "off" | "on";
export type ReminderSettings = { due: boolean; morning: boolean; morning_at: string; debrief: boolean };

// The server's key, "BNc…" (base64url), as subscribe wants it.
export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const base64 = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const text = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(text.length));
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  // No service worker in the dev server (npm run dev): ready would never settle.
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

async function subscription(): Promise<PushSubscription | null> {
  return (await (await registration())?.pushManager.getSubscription()) ?? null;
}

export async function deviceState(): Promise<DeviceState> {
  if (!pushSupported() || !(await registration())) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && (await subscription()) ? "on" : "off";
}

function zone(): string | undefined {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
}

function send(sub: PushSubscription) {
  const { endpoint, keys } = sub.toJSON();
  return api("PUT", "/api/push/subscription", { endpoint, keys, time_zone: zone() });
}

// Asks the browser for permission (the button's tap is the gesture it needs), subscribes and tells the server.
export async function turnOn(): Promise<DeviceState> {
  const reg = await registration();
  if (!reg) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  const { key } = await api<{ key: string }>("GET", "/api/push/key");
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe(); // made for another server key: the server couldn't send to it
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await send(sub);
  return "on";
}

function sameKey(sub: PushSubscription, key: string): boolean {
  const own = sub.options.applicationServerKey;
  if (!own) return true;
  const mine = new Uint8Array(own);
  const theirs = keyBytes(key);
  return mine.length === theirs.length && mine.every((byte, i) => byte === theirs[i]);
}

// This device stops getting reminders. The server is told first; offline, the browser's subscription still
// goes, and the server forgets the address the next time its push service says it is gone.
export async function turnOff(): Promise<void> {
  const sub = await subscription();
  if (!sub) return;
  await api("POST", "/api/push/subscription/remove", { endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe();
}

// Once per page load: tell the server this device's subscription again, in case it forgot it (someone else
// signed in on this browser, or the push service changed the address). Never throws.
export async function renew(): Promise<void> {
  try {
    if (!pushSupported() || Notification.permission !== "granted") return;
    const sub = await subscription();
    if (sub) await send(sub);
  } catch {
    // offline or signed out: the next load tries again
  }
}

// Logging out: this device stops getting this person's reminders. Offline, the logout fails anyway, so
// reminders stay on. Any answer from the server (a 401 after the session expired, too) means the logout goes
// ahead: the browser unsubscribes even if the server couldn't forget the device, which it then does at the
// push service's next 410. Never throws.
export async function forget(): Promise<void> {
  let sub: PushSubscription | null = null;
  try {
    sub = await subscription();
    if (!sub) return;
    await api("POST", "/api/push/subscription/remove", { endpoint: sub.endpoint });
    await sub.unsubscribe();
  } catch (error) {
    if (sub && error instanceof ApiError) await sub.unsubscribe().catch(() => undefined);
  }
}

export async function test(): Promise<void> {
  const sub = await subscription();
  if (!sub) throw new ApiError(404, "This device isn't signed up for reminders");
  await api("POST", "/api/push/test", { endpoint: sub.endpoint });
}

export const loadSettings = () => api<ReminderSettings>("GET", "/api/reminders");
export const saveSettings = (changes: Partial<ReminderSettings>) => api<ReminderSettings>("PATCH", "/api/reminders", changes);

// What to say about this device, by its state and the browser.
export function deviceHint(state: DeviceState, userAgent: string): string {
  const windows = /Windows/.test(userAgent);
  const iphone = /iPhone|iPad/.test(userAgent);
  if (state === "unsupported")
    return iphone ? "On an iPhone or iPad, add Taskly to the Home Screen first (Share, then Add to Home Screen), and open it from there."
      : "This browser can't show Taskly's reminders. Chrome or Edge can.";
  if (state === "blocked")
    return "Notifications are blocked for Taskly in this browser. Allow them in the site's settings (the icon left of the address), then come back.";
  if (windows) return "On Windows, reminders show while Chrome or Edge is running, even in the background. If it's fully closed, they wait until it opens.";
  return "Reminders show on this device even when Taskly is closed.";
}
