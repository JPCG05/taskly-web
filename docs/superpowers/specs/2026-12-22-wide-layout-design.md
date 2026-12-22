# The wide layout: lists as tabs, the Quest always there

Chosen by Sebas on December 22, 2026, from working mockups (option C), with the Quest bar 10% bigger than first drawn.

## Why

On a computer the five tabs (Today, List, Board, Focus, Quest) mixed kinds of things: places (Today, a list), ways to
show one (list, board), a tool (the timer) and the game, which was out of sight on every other tab.

## Wide (700px and up; phones keep tabs)

- **Header:** Today and the lists are the tabs, as many as fit; the rest are in "All lists", with how many tasks are
  open, and "New list". Under 1100px they have a row of their own, which scrolls away. Then the timer, search, and the
  avatar, which opens the menu (light/dark moved in there).
- **The Quest bar**, under the header on every list, dark in both themes. Folded: the hero (a still picture that moves
  only to celebrate), the level, the day's quests to tick, each area's level, the first boss's HP and the first trackers
  to add to, with "+2" for the rest. "Open camp" opens the whole Quest in place, three columns (two under 1100px), and
  "Fold" closes it; the device remembers. A boss opens where it is, with its steps.
- **The tasks**, under a row that stays at the top: the name, the list's settings and "Due today", the add bar, and
  List | Board. Today has a board too. Cards are short; what moves one on is in the dialog a click opens, and dragging.
- **Many tasks:** a column shows 5 (Done 3), a section 8 (done 3), the camp 4 trackers, then "Show 10 more". What is
  hidden is settled when it's first drawn, so a task just added, moved or found never hides.
- **Focus is a window** over the page, on a phone too. A task's timer button starts the timer and opens it. It shows the
  task's list, area, due date, notes and steps, finishes it, and changes to another from any list. Closed, the timer
  goes on in the header.

## Phone

The same tabs, with the Quest raised in the middle and Focus at the end, which opens the window (its name is the clock
while the timer runs). The Quest tab keeps one column; bosses open in place, and rewards and waiting quests fold.

## Not changed

The server, the API, the tasks, the game and the device's queue. New on the device: `taskly.view`, `taskly.camp`.
