# The weekly recap

On Sunday the hero sits by the fire and seven paper lanterns light up, one for each day. Then the week is told in
parts. The owner saw a playable mock-up and approved it, asking for the same in the card in Claude and for the
Game Master's Sunday check-in to use it.

## Decisions

- **It reports, it never scolds.** A part with nothing to tell is skipped; a boss that got away and a tracker
  nobody touched aren't mentioned; a day that isn't cleared but had a quest done gets a warm lantern.
- **Warm lanterns are looks only.** No XP rule changes.
- **It appears on Sunday at the debrief time**, as a strip over the Quest, and never opens by itself. Watched (the
  last part shown) or put away, it's gone from that device. Seen ones aren't synced.
- **One suggestion:** of the days with quests that are over, under 60% cleared suggests one quest fewer a day, 90%
  or more one more, and in between the same number. Under 3 such days it says nothing. Nothing is saved without a press.
- **Past weeks** can be asked for through the API and `get_recap`; the page has no list of them yet.
- **No push to an agent.** Claude shows a card only when it calls the tool, so the Game Master's Sunday section calls
  `get_recap`. Taskly's own Sunday reminder mentions the recap.

## The story

| Part | How long | Camera | What happens |
|---|---|---|---|
| Open | 3.6 s | wide | The dates; the lanterns are dark |
| Days | 7 s | up at the lanterns | They light, Monday first; days cleared, quests done, each day's done/planned |
| Areas | 7.5 s | near | XP by area, the most first, and the levels gained |
| Bosses | 6.8 s | near | The hero celebrates as when a boss falls |
| Trackers | 5.6 s | at the fire | The ones logged; a cheer if one was met |
| Close | stays | at the fire | XP, the new level and what it adds to the camp, the suggestion |

Back, Pause and Next, the arrow keys, and a bar for each part. With reduced motion nothing plays by itself.

## No migration

Everything comes from `days`, `day_quests`, `tracker_logs`, `bosses` and `xp_ledger`, which keep their dates. So weeks
from before work too, and an earlier version can be deployed again.
