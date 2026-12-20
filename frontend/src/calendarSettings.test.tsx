import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { GoogleView } from "./CalendarSettings";
import type { GoogleStatus } from "./googleCalendar";

const none = () => {};
const handlers = { onConnect: none, onChoose: none, onConfirm: none, onDisconnect: none };
const connected: GoogleStatus = {
  available: true, connected: true, email: "me@example.com", problem: null,
  calendars: [{ id: "me@example.com", name: "Personal", primary: true }, { id: "w", name: "Work", primary: false }],
  lists: [{ list_id: "l1", calendar_id: "w", calendar_name: "Work", send_notes: false }],
  my_lists: [{ id: "l1", name: "Chores" }, { id: "l2", name: "Groceries" }],
};
const view = (status: GoogleStatus) =>
  renderToStaticMarkup(<GoogleView status={status} note={null} busy={false} confirming={false} {...handlers} />);

test("before connecting it offers the sign-in", () => {
  expect(view({ ...connected, connected: false, email: null, calendars: null, lists: [] })).toContain("Connect Google Calendar");
});

test("a server without Google says so", () => {
  expect(view({ ...connected, available: false })).toContain("isn&#x27;t set up");
});

test("once connected it maps every list to a calendar and says who is connected", () => {
  const html = view(connected);
  const [chores, groceries] = html.split("<li>").slice(1);
  expect(chores).toContain("Chores");
  expect(chores).toContain('<option value="w" selected="">Work</option>');
  expect(chores).toContain("Notes too");
  expect(groceries).toContain("Groceries");
  expect(groceries).toContain('<option value="" selected="">Not on a calendar</option>');
  expect(groceries).not.toContain("Notes too");
  expect(html).toContain("Connected as me@example.com");
});

test("a calendar Google didn't list this time still shows by its saved name", () => {
  const html = view({ ...connected, calendars: [{ id: "me@example.com", name: "Personal", primary: true }] });
  expect(html).toContain('<option value="w" selected="">Work</option>');
});

test("a lost connection asks for a new sign-in", () => {
  const html = view({ ...connected, calendars: null, problem: "Google access was taken back. Connect again." });
  expect(html).toContain("Connect again</button>");
  expect(html).not.toContain("<select");
});
