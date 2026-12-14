# Tracker Week Celebration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The knight celebrates a tracker's met week (seated, fist up, 2.5 s, "<name>: week done", "+15 XP") on the Quest tab and on the MCP knight card.

**Architecture:** The page decides from the tracker's server-sent `week_met` (`celebrations.ts`); the card shows the server's `knight.celebrate`, which `game._knight` extends with tracker weeks paid today. Both play the existing "day" act.

**Tech Stack:** Python (FastAPI, sqlite3, pytest), React + TypeScript (Vitest), the card's plain JS in `taskly/knight_card.html`.

**Spec:** `docs/superpowers/specs/2026-12-13-tracker-celebration-design.md`

## Global Constraints

- Event id: `tracker:<tracker id>:<ISO week>`, e.g. `tracker:abc:2026-W50` (the ledger's `source_key` prefixed).
- Words: `<name>: week done`; duration 2500 ms; XP shown is the tracker's 15 (`TRACKER_WEEK_XP`).
- No schema change, no new animation: the 3D world keeps `act: "day" | "boss"`.
- Card text goes in with `textContent` only.
- Server order: latest boss paid today first (unchanged); else the later (by `xp_ledger.id`) of the cleared day and the latest tracker week paid today.
- Page order: boss, day, then trackers in list order; a tracker settles only its own event.

## Review Focus

- A tracker whose week was met, then its target raised (`week_met` false), then met again: same event, no second celebration. (Task 2 test.)
- An archived tracker with `week_met`: no celebration. (Task 2 test.)
- A cleared day and a tracker week in the same answer: the day plays, then the tracker, never both at once. (Task 2 test.)
- A tracker week paid on an earlier day (settled late): the server names nothing for it today. (Task 1 test.)
- A long tracker name doesn't break the chip: it ends with an ellipsis (CSS on page and card; checked by eye in Task 3).

---

### Task 1: Server names a tracker week in `knight.celebrate`

**Files:**
- Modify: `taskly/game.py` (`_knight`, ~line 1054)
- Test: `tests/test_game.py`, `tests/test_mcp.py`

**Interfaces:**
- Produces: `knight.celebrate` may be `{"kind": "tracker", "event": "tracker:<id>:<week>", "xp": 15, "name": "<tracker name>"}`.

- [ ] **Step 1: Write the failing tests** in `tests/test_game.py`:

```python
def test_the_knight_celebrates_a_trackers_week(conn, uid):
    t = game.set_tracker(conn, uid, "Workouts", unit="count", direction="at_least", target=2, period="week")
    game.log_tracker(conn, uid, t["id"], 1, D)
    assert game.state(conn, uid, D)["knight"]["celebrate"] is None
    game.log_tracker(conn, uid, t["id"], 1, D)
    assert game.state(conn, uid, D)["knight"]["celebrate"] == {
        "kind": "tracker", "event": f"tracker:{t['id']}:2026-W50", "xp": 15, "name": "Workouts"}

def test_the_latest_of_the_day_and_a_trackers_week_is_named(conn, uid):
    # tracker met first, then the day cleared: the day; and the other way round: the tracker
    ...
    # a tracker week whose ledger row is dated another day names nothing

def test_a_boss_still_comes_before_a_trackers_week(conn, uid):
    ...
```

Fill the `...` with the existing helpers (`_task`, `_boss_task`, `game.plan`, `tasks.update_task`), as in `test_the_knight_celebrates_a_cleared_day_and_a_boss_before_it`.

- [ ] **Step 2: Run** `.venv\Scripts\python.exe -m pytest tests/test_game.py -k "celebrat" -q`. Expected: the new tests FAIL (`celebrate` is `None` or the day).

- [ ] **Step 3: Implement in `_knight`:** read the latest `source = 'tracker_week'` row with `day = day["day"]` (`source_key`, `xp`, `id`) and the tracker's name (`trackers`, archived included); when no boss, pick the day or the tracker by the higher ledger `id` (the day's: `MAX(id)` of its `source = 'day'` rows). Fire stays as it is (a tracker doesn't roar it).

- [ ] **Step 4: Run** `.venv\Scripts\python.exe -m pytest -q`. Expected: all pass, including `test_mcp.py`'s card tests.

- [ ] **Step 5: Commit** `feat: the server names a tracker's met week for the knight to celebrate`.

### Task 2: The page celebrates a tracker's week

**Files:**
- Modify: `frontend/src/celebrations.ts`, `frontend/src/KnightScene.tsx` (the `act` and `Won`), `frontend/src/style.css` (chip ellipsis)
- Test: `frontend/src/celebrations.test.ts`

**Interfaces:**
- Produces: `Celebration = { kind: "day" | "boss" | "tracker"; event; settles; xp; name?: string }`; `CELEBRATION_MS = { day: 2500, boss: 4200, tracker: 2500 }`.
- Consumes: `isoWeek` and `TRACKER_WEEK_XP` from `gameRules.ts`; `Game.trackers` (`id`, `name`, `week_met`, `archived`).

- [ ] **Step 1: Write the failing tests** (the `game()` helper gains `trackers`):
  - `a tracker's met week, once, with its name and 15 XP`: one tracker `{id: "w", name: "Workouts", week_met: true, archived: false}` → `{kind: "tracker", event: "tracker:w:2026-W50", settles: ["tracker:w:2026-W50"], xp: 15, name: "Workouts"}`; with that event seen → `null`; seen for `2026-W49` → still plays.
  - `not met, or archived: nothing`.
  - `the day first, then each tracker`: cleared day plus two met trackers → day; day seen → first tracker; both seen → second.
  - `a boss and the day settle together, the tracker still plays after`.
  - Update `how long each takes` to `{ day: 2500, boss: 4200, tracker: 2500 }`.

- [ ] **Step 2: Run** `npm --prefix frontend test -- celebrations`. Expected: FAIL.

- [ ] **Step 3: Implement** in `celebrationFor` after the day; in `KnightScene` map `kind === "boss" ? "boss" : "day"` for `act`, and in `Won` show `${name}: week done` for a tracker (the day's dot). Chip: `max-width` with `text-overflow: ellipsis`.

- [ ] **Step 4: Run** `npm --prefix frontend test` and `npm --prefix frontend run build`. Expected: all pass; build typechecks.

- [ ] **Step 5: Commit** `feat: the knight celebrates a tracker's met week on the Quest tab`.

### Task 3: The card celebrates it; the skill shows the card; docs

**Files:**
- Modify: `taskly/knight_card.html` (`WON`, `worldState`, `celebrate`, `#won` CSS), `CLAUDE.md` (the camp and card paragraphs), `C:\Management\skills\game-master\SKILL.md` and its zip (outside the repo)
- Test: `tests/test_mcp.py` (existing card tests), a browser check

- [ ] **Step 1: Implement** `WON.tracker = ["week done", 2500]`; the words `won.name + ": " + WON.tracker[0]` for a tracker; `act` is `"boss"` for a boss, else `"day"`; only a boss marks `day:<date>` over. `#won` gets `max-width` and an ellipsis.
- [ ] **Step 2: Browser check** (CLAUDE.md "Duet renders MCP Apps"): `mcp_app.knight_html("taskly/static")` in a sandboxed `srcdoc` iframe answering `ui/initialize`, fed a `get_game` result whose `knight.celebrate` is the Task 1 tracker shape. Expected: "Workouts: week done", "+15 XP", fist up, then rest; a 40-character name ends in an ellipsis.
- [ ] **Step 3: Skill:** in Game Master's "During the day", after `log_tracker` answers with `xp` above 0, call `get_game(today)` so the card shows and celebrates; say the XP in one line. Rebuild `game-master.zip`.
- [ ] **Step 4: Docs:** CLAUDE.md: `celebrationFor` picks `tracker:<id>:<week>` too; `knight.celebrate` can be a tracker with `name`.
- [ ] **Step 5: Run** `.venv\Scripts\python.exe -m pytest -q` and `npm --prefix frontend test`. Expected: all pass.
- [ ] **Step 6: Commit** `feat: the knight card celebrates a tracker's met week`.
