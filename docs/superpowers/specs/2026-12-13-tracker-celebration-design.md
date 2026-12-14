# The knight celebrates a tracker's week (no schema change)

## Context

When a tracker's weekly goal is met (the 5th workout of the week), the user gets 15 XP and a ✓ next to
the tracker, but nothing else: the knight only celebrates a cleared day and a fallen boss. The user wants
the same moment for a tracker's week, on the page and on the MCP card in Duet.

Decided with the user (2026-12-13):
- **Like a closed day:** the same seated, fist-up celebration (2.5 s), with its own words and "+15 XP".
- **Both places:** the Quest tab and the knight card.

## Approaches

1. **Page from the tracker's `week_met`, card from the server's `knight.celebrate`** (picked). Both places
   already work this way for days and bosses: the page decides from its copy of the game, the card shows
   what the server names. `week_met` is the server's (it pays the XP), so the page needs no new data.
2. **The server names every win, the page reads that too.** One source, but the page would lose what it
   celebrates before the server answers, and `celebrate` holds one win, so the page would need a list.
3. **The page works the week out itself from the logs.** Offline, but it would duplicate the server's
   judging, which `gameView` leaves to the server on purpose (`week_met` stays the server's to pay).

## Design

- **Event id** `tracker:<tracker id>:<ISO week>` (`2026-W50`), the XP ledger's `source_key` with the
  prefix, so each tracker celebrates once a week, wherever it was met.
- **Page** (`celebrations.ts`): `celebrationFor` gains `kind: "tracker"` with the tracker's `name`, for each
  live tracker with `week_met`, in the week of `game.today`. Order: boss, then the day, then trackers (one
  at a time, in the tracker list's order). A tracker's celebration settles only itself. `CELEBRATION_MS`
  gains `tracker: 2500`. `KnightScene` plays it as the day's act (`knightWorld` keeps `"day" | "boss"`) and
  its chip reads "<name>: week done" with "+15 XP".
- **Server** (`game._knight`): `celebrate` is the latest boss paid today, else the cleared day, as now;
  but the latest live (not archived) tracker week paid today wins when it was paid after either
  (`xp_ledger` order), as `{kind: "tracker", event, xp, name}`, so the card the skill opens after a log
  shows it. `pose` stays "victory" only for a boss or the day: older pages read it as a boss fallen
  today. A tracker week paid on another day (an "at most" week judged after it ends, by `settle`) names
  nothing.
- **Card** (`knight_card.html`): `WON` gains `tracker` (2.5 s); the words are "<name>: week done"
  (`textContent`); the 3D act is `"day"`. Only a boss settles the day's event with it.
- **Duet**: `log_tracker` shows no card (a card on every log would be noise). The Game Master skill calls
  `get_game` after a `log_tracker` that answers with `xp` above 0, so the card comes up and celebrates.

Non-goals: no new animation, no sound; a weekly "at most" tracker (judged after Sunday) gets none.

Calls left to the builder: how a long tracker name fits the chip (ellipsis); tests per the existing ones
(`celebrations.test.ts`, `test_game.py`, `test_mcp.py`).
