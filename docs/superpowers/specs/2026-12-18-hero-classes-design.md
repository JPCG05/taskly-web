# Hero classes and the class test (looks and matrix approved 2026-12-18)

Level and XP per class: replaced by `2026-12-18-class-levels-design.md`. A sixth class, the monk, and its answers in
the test: `2026-12-20-monk-class-design.md`.

**Why.** Everyone in the Quest is the knight. The user and their brother want classes to pick from, and a short
personality test that suggests one ("You sound like an archer"), with the others one tap away.

**References.** Two design canvases of the user's: "Campfire scene" (the 3D scenes, levels and celebrations) and
"Class test flow" (every screen of the test, and the points). Where this page and a canvas differ, this page wins.
Copies of the sources are in `C:\Project\Taskly\New_Animation\classes\` (untracked): `Mage3D`, `Archer3D`, `Druid3D`,
`Necromancer3D` and `ClassTest` (`.dc.html`), `data.json` (the matrix), `score.js`, and a level 1 still of each class (`.png`).

## What it does

- **Five classes:** knight, mage, archer, druid, necromancer. A class is the character, the scene, the chapter names and
  the props. Level, XP, streak, areas and everything else stay the same whatever the class.
- **The test opens by itself** when the account has no class yet, at the next login or refresh, before any tab: for
  people who already play and for new accounts (right after their first login). It opens only as the page opens, never
  in the middle of something, and needs a connection.
- **Every way out is a class.** Someone who has played (any XP or any area) can "Stay a knight"; someone new can "Pick a
  class myself", which shows the classes with no result. Both count as choosing, so it doesn't come back.
- **Six questions, one tap each,** with Back. A fire beside an empty seat grows with each question.
- **The result** shows the class's scene, why, and what it earns; the other four are underneath. Tapping one previews it
  in place, with the result still marked. Choosing goes to the Quest tab, where the new character celebrates once.
- **Changing class:** "Change class" in the header's menu, whenever they want. It goes straight to the classes, starting
  from the current one. No retake of the test.
- **The card in Claude and Duet** shows the same character and scene.

## Scoring

Each answer gives **2 points to one class and 1 to another**. The most points wins. On a tie, the last question's points
count ×1.5 for the tied classes; if that gives neither more, the question before counts ×1.5 too, and so on back.
Checked over all 15,625 ways to answer: always one winner, and each class wins 19.8% to 20.1%.

| Question | Answer | 2 points | 1 point |
|---|---|---|---|
| 1. A big job lands on your plate. What do you do first? | Read up on it until it makes sense | mage | necromancer |
|  | Start on it right away | knight | archer |
|  | Dig out something old I can reuse | necromancer | druid |
|  | Find the one part that matters most | archer | mage |
|  | Do a little of it every day | druid | knight |
| 2. What does a really good day look like? | A long list, all crossed off | knight | necromancer |
|  | No rush, and everything moved a bit | druid | knight |
|  | One thing, done really well | archer | mage |
|  | Something finally clicked | mage | archer |
|  | An old project, alive again | necromancer | druid |
| 3. Halfway through, it goes wrong. What now? | Step back and try another angle | archer | mage |
|  | Save what I can and rebuild | necromancer | knight |
|  | Stop and work out why | mage | druid |
|  | Give it time and come back to it | druid | necromancer |
|  | Push through it | knight | archer |
| 4. When do you do your best work? | After some time outside | druid | archer |
|  | With all my notes in front of me | mage | knight |
|  | With other people around | knight | druid |
|  | Late, when everyone is asleep | necromancer | mage |
|  | When nobody can interrupt me | archer | necromancer |
| 5. A friend is stuck on something hard. How do you help? | Find out how it was solved before | necromancer | mage |
|  | Show up and do it with them | knight | druid |
|  | Tell them the one thing to fix first | archer | knight |
|  | Check in on them every few days | druid | necromancer |
|  | Explain how it all works | mage | archer |
| 6. You get a free hour. What do you do with it? | Read about something new | mage | necromancer |
|  | Get ahead on what matters most | archer | knight |
|  | Go for a walk | druid | mage |
|  | Clear a few small things off my list | knight | archer |
|  | Open a project I never finished | necromancer | druid |

Example: druid, druid, knight, mage, necromancer, mage (each answer named by its 2-point class) ties knight and mage on 5.
Question 6 gave mage 2, which becomes 3: mage wins with 6.

## The classes

| | Knight | Mage | Archer | Druid | Necromancer |
|---|---|---|---|---|---|
| 1 | On the road | First Page | Wayfarer | Seedling | Gravedigger |
| 5 | Made camp: tent | Candlelighter: floating candles | Hidden Camp: leaf shelter | Bloomcaller: flower meadow | Candlelit: grave candles |
| 10 | Squire: cooking pot | Apprentice: cauldron | Scout: kettle | Grovekeeper: cooking pot | Acolyte: raven |
| 15 | Knight-errant: banner | Scholar: lectern | Keen Eye: target | Beekeeper: beehive | Bonecaller: skeleton |
| 20 | Champion: treasure chest | Adept: crystal ball | Nightwatch: lanterns | Stonewaker: glowing runes | Soulbinder: soul lanterns |
| 25 | Outrider: horse | Owlkeeper: owl | Foxfriend: fox | Bearfriend: bear cub | Catfriend: skeleton cat |
| 30 | Oathkeeper: oath stone | Runebinder: rune circle | Gatekeeper: moon gate | Springkeeper: spring | Ghostfriend: ghosts |
| 35 | Gilded Captain: war drum | Archmage: flying books | Silverleaf: harp | Archdruid: butterflies | Bone Lord: bone throne |
| 40 | Forgemaster: forge | Alchemist: alchemy bench | Bowyer: bow rack | Wildshaper: totem | Bandleader: skeleton band |
| 45 | Castellan: keep | Stargazer: orrery | Treewarden: tree hall | Sunkeeper: floating stones | Riftopener: rift |
| 50 | Dragonslayer: dragon skull | Dragonkeeper: dragon hatchling | Stagfriend: white stag | Treewaker: waking tree | Dragonraiser: bone dragon |

(Chapter: prop. The words after the colon are what an agent reads in `knight.props`.)

| Class | Why | Earns | Scene |
|---|---|---|---|
| Knight | You start, and keep going until it’s done. | Your camp on the road grows as you level up: a tent at level 5, a red cape at 20, a dragon’s skull at 50. | at camp |
| Mage | You understand a thing before you touch it. | Your old library wakes up as you level up: floating candles at level 5, a cloak of stars at 20, a dragon hatchling at 50. | in the old library |
| Archer | You pick one target and wait for the right shot. | Your forest glade comes alive as you level up: a leaf shelter at level 5, lanterns and a cloak at 20, a white stag at 50. | in the elven wood |
| Druid | You give things a little care every day, and they grow. | Your stone circle wakes up as you level up: a meadow in flower at level 5, a bearskin cloak at 20, and at 50 the great tree blossoms. | in the stone circle |
| Necromancer | You bring back what everyone else gave up on. | Your graveyard gets livelier as you level up: candles on the graves at level 5, soul lanterns at 20, a bone dragon at 50. | in the ruined chapel |

## Words on the screens

| Where | Words |
|---|---|
| Start, has played | "Are you really a knight?" · "Until now, everyone was. There are new classes to play, so answer 6 quick questions and see which one sounds like you." · [Take the test] [Stay a knight] |
| Start, new | "Who are you in this story?" · "Taskly turns your to-dos into quests, with a character who grows as you finish them. Answer 6 quick questions and we’ll suggest a class." · [Take the test] [Pick a class myself] |
| Question | "Question 2 of 6" · the question · five answers · [Back] |
| Result | "You sound like an archer." · why · earns · [Be an archer] · "Or pick another class" |
| Previewing another | "Or a druid, if you like." · [Be a druid]; the result's card says "Your result" |
| Picking without a result | "Be a knight?" · [Be a knight] |
| Changing, the current class | "You’re an archer." · [Stay an archer] · "Switch to another class" |
| Changing, another class | "Be a druid?" · [Be a druid]; the current one's card says "Your class now" |
| Under the button | Has played: "You keep your level and XP, and you can change your class any time from the menu." New: "You can change your class any time from the menu." Changing: "You keep your level and XP." |
| After a save that failed | the reason · [Not now] |
| On the scene after choosing | a gold chip for 2.5 s: "You’re an archer" |
| Character card | "Class Archer" |

"an" before archer, "a" before the rest. The user asked for "You have the last word" to go: don't bring it back.

## Constraints

- Installed pages from before this keep working: `knight.armor`, `props`, `pose`, `chapter`, `fire` and `celebrate` keep their shapes.
- A copy of the game, or a server, from before this has no class field: the page shows the knight and doesn't open the test.
- Only Taskly's own files: no CDNs. three.js stays in its own lazy chunk, and the page loads only the scene it shows.
- The card is one inline script: it has to carry all five scenes.
- Reduced motion, no WebGL, the page hidden and the scene off screen behave as they do for the knight.
- The card keeps its words within about 250px of height on a desktop.

## Decided by the user

Classes can be changed at any time from the settings menu, without a retake; no question that gives the class away; the
points matrix; never a tie, with the last question weighing half as much again.

## Calls made here, to check while reading

- **Where the class is kept:** `hero_class` in the game's settings, `null` until chosen. That `null` is the "hasn't taken the
  test" flag: there's no second one to fall out of step, and no database migration.
- **The scenes are ported as they are.** The knight's own code stays; the four new ones share one kit, as their prototypes do.
- **Pictures:** the start, the cards and the fallback without WebGL use level 1 stills (about 170 kB for all five, kept offline).
- An agent can also set the class (`update_game_settings`), after the user approves, like every other setting.

## Approaches

1. **One shared stage plus a file per class, in the app's three.js (picked).** The four prototypes already share the same kit and
   loop, character for character. Tried on 2026-12-18: all four build on the app's three r187; merging leaves at most 246 things
   to draw at level 50, from up to 1,063.
2. Move the knight onto the new kit as well: tidier, but it risks changing a scene the user is happy with.
3. Pictures or video instead of live scenes: lighter, but 11 levels × 3 fires × 5 classes, and the characters stop moving.

**A known cost:** merging takes 0.24 to 0.41 s on the laptop when a scene opens, so more on a phone. It is measured in the plan.

## Left to the builder

File borders inside the test's screens; CSS details; how the empty seat is drawn (the canvas has an SVG for it).
