# Google Calendar sync

December 2026. Asked for by the user: tasks on a Google calendar they pick (they have Personal, Work and
Family calendars), changes made through Duet or Taskly showing there, changes on the calendar coming
back, and reminders on the phone and the computer. Approved in three releases; this file describes the
plan and what release 1 built. The discussion doc: https://claude.ai/artifact/XCFjZGJmKixS88jbGVMHN4

## Releases

| Release | What | State |
| --- | --- | --- |
| 1 | Connect Google; each list picks one of your own calendars or none; its tasks with a due date become events and stay current | Built (schema 17) |
| 2 | Both ways: moving, renaming or deleting one of those events in Google Calendar changes the task | Planned |
| 3 | Optional: new events on a chosen calendar become tasks in a chosen list | Maybe |

This replaces the Enhancements items "Calendar feed (.ics)" and "Two-way sync with Google Tasks".

## Google sign-in

A Google Cloud project in **Personal** mode (new in 2026): no app verification, no user cap, no 7-day
token expiry, no unverified-app screen, but only the Google account that created the project can
authorize, and the mode can't be changed later
([Google](https://support.google.com/cloud/answer/15549945)). Fallback: External, published unverified
(a warning screen, at most 100 accounts ever, tokens don't expire). Testing mode is no good: tokens die
after 7 days. Letting other Taskly users connect their own Google accounts would need sensitive-scope
verification: a domain of our own in Search Console, a privacy policy there and a demo video.

## Security

- Only the server talks to Google. The page, Duet and Claude never hold a Google token.
- Two scopes only: `calendar.events.owned` (events on calendars the person owns) and
  `calendar.calendarlist.readonly` (calendar names for the picker). A sign-in that comes back without
  both is revoked and refused. A calendar someone else owns can't be picked.
- The refresh token is stored encrypted (Fernet) with `GOOGLE_TOKEN_KEY` from `.env`, never in the
  database or its backups. Access tokens live only in memory.
- Sign-in: authorization code with PKCE (S256); a single-use `state`, 10 minutes, tied to the Taskly user
  who started it; one fixed redirect address; `POST /api/google/connect` is same-origin only.
- What goes to Google: the title (a check mark first when done), the day or time, a link to the site.
  Notes only for a list with "Send notes" on. Never checklists, Quest data or other people's names.
- Disconnect, a password change and the admin's `reset-password`, `disable-user` and `revoke-sessions`
  revoke the token at Google and delete it. The connection ends at once; if Google can't be reached, the
  still-encrypted token waits in `google_revocations` and the sync retries (1 minute, doubling to an hour)
  until Google confirms, giving up after 30 days with a warning.
- Nothing logs a token, a code or Google's error text; only the status and its short reason code.
- Release 2's push channels will carry a per-channel secret, checked on every ping; a ping carries no
  data, so Taskly asks Google itself.

## Release 1: how tasks become events

| Taskly | Event |
| --- | --- |
| Due date, no time | All-day event that day |
| Due date with time and zone | 30 minutes from that moment, in that zone |
| Done | Kept, title starts with "✓ ", no reminders |
| Open | The calendar's default reminders |
| Repeating | One event per task: the next task gets its own when it appears |
| Undated, or the list not synced | No event (an existing one is deleted) |
| Deleted | Event deleted |

Events are `transparent` (a task doesn't make you busy) and carry the task id in
`extendedProperties.private.tasklyTask`.

**The sync is a reconcile pass.** Every 5 seconds the app works out the event each dated task on a synced
list should have, compares its hash with what it last sent (`calendar_events.sent_hash`), sends only what
differs, and deletes the events whose task is gone, undated or no longer on a synced list (or whose owner
left the list). Every way a task changes (the page and its offline queue, agents, a repeating task's next
one, a deleted list) is covered without hooks, and a pass cut short is simply done again; a new link first
looks for an event already carrying the task id, so there are no duplicates. A connection whose calls fail
waits 30 s, doubling to an hour; one whose access is gone (`invalid_grant`, or the key changed) stops until
a new sign-in, and List settings say so.

In release 1 an event changed in Google Calendar stays changed until the task changes, and an event
deleted there comes back with the task's next change.

## Release 2 (built, schema 20)

Google pings `https://<site>/api/google/notify` on a change (events.watch, renewed daily), plus a check
every 5 minutes since pings can be lost; Taskly fetches changes with the sync token. Each link keeps the
fields both sides last agreed on; a field changed on one side wins, the same field changed on both takes
the later change. An event deleted in Google removes the task's due date (never the task: deleting is for
everyone on the list, for good). A time set in Google comes back in the calendar's zone; all-day removes
the time.

### As built (2026-12-20)

- No push channels (events.watch): each pass reads a synced calendar's changes with its sync token at most
  every 30 seconds instead. That keeps the site free of a public webhook and its secrets, and a change still
  arrives within about a minute.
- `calendar_events.agreed` holds `{title, date, time, zone}` as last sent; `calendar_syncs` the sync token.
- Only Taskly's events for a list's task come back. The Quests calendar's copies of quests from other
  lists stay one way. Done or not never comes back (the check mark isn't part of the title).
