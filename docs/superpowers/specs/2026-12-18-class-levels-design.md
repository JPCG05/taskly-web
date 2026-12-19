# A level for each class (draft, 2026-12-18)

**Why.** All five classes share one level, so picking a druid at knight level 20 skips everything the druid's scene
grows through. The user wants each class to be its own character to level: "a level 1 knight, a level 20 druid, and a
level 5 mage".

Builds on `2026-12-18-hero-classes-design.md` and replaces its "Level and XP stay the same whatever the class".

## What it does

- **XP goes to the class you are when it's paid.** A new class starts at level 1 with 0 XP. Switching back finds the old
  class where it was left. How much XP things pay, and what each level costs, don't change.
- **XP earned before this release is the knight's,** for every account.
- **The scene grows with its own class's level:** props, chapter, armour and fire.
- **Each reward you write belongs to a class or to an area.** "Druid, level 5: new headphones" unlocks when the druid
  reaches level 5, and stays unlocked whatever class you are now. It can be claimed as any class. Rewards that were on
  "The hero" become the knight's; since the knight keeps all the XP so far, nothing unlocked locks again.
- **Still shared by all classes:** area levels (and rewards on an area), Compound, streak, shields, trophies, trackers.

Example: a level 3 knight with 95 XP becomes a druid: level 1, 0 XP, bare stone circle. A cleared day pays the druid.
Back to the knight: level 3, 95 XP, and the druid keeps what it earned.

## What the user sees

| Where | Now | New |
|---|---|---|
| Character card | "Class Druid" | "Class Druid", then the other classes that have XP: "Also: Knight, level 3" |
| Class cards and the class shown | no level | "Level 3" beside the name, for a class with XP; nothing for the others |
| Under the button, changing class | "You keep your level and XP." | "Each class has its own level. Your other classes keep theirs." |
| Under the button, test, has played | "You keep your level and XP, and you can change your class any time from the menu." | "Each class has its own level, and your knight keeps theirs. You can change your class any time from the menu." |
| Under the button, test, new | "You can change your class any time from the menu." | the same |
| New reward, "Level of" | "The hero", or an area | the five classes (the current one picked), or an area. Always shown, even with no areas |
| A reward's line | "Hero · level" | "Druid · level" |

The card in Claude and Duet keeps its layout: its level is the current class's.

## Data

- **Migration 16:** `xp_ledger` gets `hero_class TEXT NOT NULL DEFAULT 'knight'`. The default is what makes the XP so far the
  knight's. No `CHECK` on the names, so a later class needs no table rebuild. `docs/data-model.html` and `.svg` follow.
- **A stored reward** gets an optional `hero_class`; left out means the knight. It means nothing when `area` is set.
- **Each payment writes its class:** all four places in `game.py` (a tracker's week, a day, a boss, an encounter). No class
  chosen yet, or one the server doesn't know, counts as the knight. The finish hook must read the class as it reads
  today's date: plain SQL, never raising or committing.

## Answers

- `hero` keeps its shape and becomes the **current class's** level and XP. Old pages and the card then show the right
  level and scene with no change.
- New: `classes`, all five in order, each `{class, xp, level, into, need, roman}`. A copy of the game without it
  shows no levels on the class cards.
- `rewards` items get `hero_class` (`null` on an area's reward).
- `PATCH /api/game/settings` and the `update_game_settings` tool take an optional `hero_class` on each reward, and the tool's
  description stops saying "Level and XP stay".

## Cases to get right

- **An old page, or an agent, sends the rewards without a class.** A reward already there keeps its class, id and claim. A new
  one gets the current class (the new one, when the same call changes it). Otherwise one edit from an old page would move
  every reward.
- **Which reward is the same one:** the same text and level, on the same class or the same area. So changing a reward's class or
  area makes a new one, unclaimed, and removing "Cake" for Work never touches "Cake" for Home.
- **The same text and level for two classes** are two rewards. Each keeps its own claim. Claiming by that text (agents can)
  takes the one that can be claimed.
- **Work done as one class, sent after switching.** Changing class sends this device's queue first, so it pays the old class. Another
  phone that was offline pays whichever class is current when it syncs.
- **XP paid late** (a week judged when its days close) goes to the class at that moment.
- **Paid once, as now:** switching class and repeating something never pays it again, for either class.
- **Switching on a day already won:** the day stays cleared, and its XP stays with the class that won it.

## Going back to an earlier version

The new column breaks nothing, but that version adds all the classes' XP into one level, counts every reward as the hero's,
and its reward model refuses a key it doesn't know, so it shows no rewards once any has `hero_class` and deletes them at the
next settings save. Restoring the deploy's backup would lose everything everyone did since. Instead, run this on the
database BEFORE the old version runs, and the rewards stay:

```sql
UPDATE game_profiles SET settings = json_set(settings, '$.rewards', json((SELECT json_group_array(json(json_remove(value, '$.hero_class'))) FROM json_each(settings, '$.rewards')))) WHERE json_type(settings, '$.rewards') = 'array';
```

It takes `hero_class` off every stored reward and touches nothing else (a user with no rewards keeps the row as it was).
XP earned while the old version runs becomes the knight's.

## Approaches

1. **The class on each XP entry (picked).** Levels stay sums of the ledger, as areas already are: one new column, and no total
   that can drift from its entries.
2. A table of XP per class: quicker to read, but it's a second total to keep in step with the ledger.
3. Work it out from a history of class changes: no change to the ledger, but every sum gets harder, and changes made so far
   weren't recorded.

## Decided by the user

Each class has its own XP and level; a reward belongs to one class.

## Calls made here, to check while reading

- XP so far is the knight's for everyone, **even someone who already switched class** since today's release.
- Areas, streak and trophies are shared by all classes.
- Rewards on an area still exist beside the class ones.
- Switching is free and unlimited, as now.

## Checks

Shared cases for the rules don't change (`game.cases.json` works on a level). New server tests for each case above and for the
migration with XP in it; page tests for the words, the class cards' levels and the reward form. Then the full test suites, the
build, and a look at the Quest tab, the class screen and the card.
