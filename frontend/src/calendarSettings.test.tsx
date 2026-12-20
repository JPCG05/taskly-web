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
};

test("before connecting it offers the sign-in", () => {
  const html = renderToStaticMarkup(
    <GoogleView status={{ ...connected, connected: false, email: null, calendars: null, lists: [] }} listId="l1" note={null} busy={false} confirming={false} {...handlers} />);
  expect(html).toContain("Connect Google Calendar");
});

test("once connected it shows this list's calendar and who is connected", () => {
  const html = renderToStaticMarkup(<GoogleView status={connected} listId="l1" note={null} busy={false} confirming={false} {...handlers} />);
  expect(html).toContain('<option value="w" selected="">Work</option>');
  expect(html).toContain("Send the tasks&#x27; notes too");
  expect(html).toContain("Connected as me@example.com");
  const other = renderToStaticMarkup(<GoogleView status={connected} listId="l2" note={null} busy={false} confirming={false} {...handlers} />);
  expect(other).toContain('<option value="" selected="">Not on a calendar</option>');
  expect(other).not.toContain("notes too");
});

test("a lost connection asks for a new sign-in", () => {
  const html = renderToStaticMarkup(
    <GoogleView status={{ ...connected, calendars: null, problem: "Google access was taken back. Connect again." }} listId="l1" note={null} busy={false} confirming={false} {...handlers} />);
  expect(html).toContain("Connect again</button>");
  expect(html).not.toContain("<select");
});
