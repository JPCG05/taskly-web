# A Level for Each Class Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each Quest class earns its own XP and has its own level, and each reward the user writes belongs to a class or an area.

**Architecture:** Every XP ledger row records the class that earned it (migration 16, `'knight'` for what exists). Levels stay sums of the ledger. `hero` in the answers becomes the current class's level, so old pages and the card need no change; a new `classes` list carries all five.

**Tech Stack:** FastAPI, sqlite3, pytest; React 19, TypeScript, Vite, Vitest; the MCP Python SDK.

**Spec:** `docs/superpowers/specs/2026-12-18-class-levels-design.md`

## Global Constraints

- Only append to `MIGRATIONS`; never edit a deployed one. The new column: `xp_ledger.hero_class TEXT NOT NULL DEFAULT 'knight'`, no `CHECK`.
- Class ids, in this order everywhere: `knight`, `mage`, `archer`, `druid`, `necromancer` (`game_rules.HERO_CLASSES`).
- XP is only ever added: keep `INSERT OR IGNORE` and `UNIQUE (user_id, source, source_key)` as they are.
- The finish hook (`task_finished`, `_settle_day`, `_defeat_boss`) never raises and never commits. It must not call `profile()`.
- No class chosen (`null`), or one the server doesn't know, earns as the knight.
- Add optional fields and arguments only; rename or remove nothing (old pages and agents).
- For agents `null` and missing mean the same.
- Words, exactly (’ is the typographic apostrophe the page already uses):
  - "Each class has its own level. Your other classes keep theirs."
  - "Each class has its own level, and your knight keeps theirs. You can change your class any time from the menu."
  - "You can change your class any time from the menu."
  - "Also: Knight, level 3"
- Shared by all classes: area levels, Compound, streak, shields, trophies, trackers.
- Work in a worktree on a branch. Don't run `docker compose` there: it would replace the user's local container.
- `grep -r` in Bash is blocked by a hook: use the Grep tool with a glob.
- Commit messages start `feat:`, `fix:` or `docs:` and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A shared list's other member finishes the owner's quest: the XP goes to the **owner's** class, not the finisher's. (Task 1)
2. The stored settings are damaged or name an unknown class when a task is finished: the finish still works and pays the knight. (Task 1)
3. Two classes have a reward with the same text, and an agent claims it by text: the one that can be claimed is taken. (Task 2)
4. An old page removes one reward and resends the rest without classes: the druid's rewards stay the druid's. (Task 2)
5. The device's copy of the game is from before this release (no `classes`, no `hero_class` on rewards): the Quest tab and the class screen still draw. (Tasks 3 and 4)

---

### Task 1: The ledger knows which class earned it

**Files:**
- Modify: `taskly/db.py` (append migration 16), `taskly/game.py`, `docs/data-model.html`, `docs/data-model.svg`
- Test: `tests/test_db.py`, `tests/test_game.py`, `tests/test_mcp.py`

**Interfaces:**
- Produces, in `game.py`:
  - `_class_readonly(conn: sqlite3.Connection, user_id: int) -> str`: the current class, never raising or committing.
  - `class_levels(conn: sqlite3.Connection, user_id: int) -> list[dict]`: five of `{"class", "xp", "level", "into", "need", "roman"}`, in `HERO_CLASSES` order.
  - `state()` answers `classes` (that list), and `hero` is the current class's `{"xp", "level", "into", "need", "roman"}`. `card()`'s `hero` is `{"xp", "level"}` of the current class.

- [ ] **Step 1: Write the failing migration test** in `tests/test_db.py`, and change the two hard-coded `15`s: `test_migration_14_…` to `== len(db.MIGRATIONS) == 16`, `test_migration_15_…` to `== 16`.

```python
def test_migration_16_gives_the_xp_so_far_to_the_knight(tmp_path, monkeypatch):
    path = str(tmp_path / "taskly.db")
    migrate_to(path, 15, monkeypatch)
    insert = "INSERT INTO xp_ledger (user_id, source, source_key, xp, day) VALUES (1, 'day', ?, 10, '2026-12-10')"
    with sqlite3.connect(path) as conn:
        conn.execute("INSERT INTO users (username, password_hash) VALUES ('maria', 'x')")
        conn.execute(insert, ("day:1",))

    assert db.migrate(path) == len(db.MIGRATIONS) == 16
    with sqlite3.connect(path) as conn:
        conn.execute(insert, ("day:2",))  # an earlier version, deployed again, still pays
        assert conn.execute("SELECT source_key, xp, hero_class FROM xp_ledger ORDER BY id").fetchall() == [
            ("day:1", 10, "knight"), ("day:2", 10, "knight")]
```

- [ ] **Step 2: Write the failing game tests** in `tests/test_game.py`. `_be` sets the class; `_earned` reads the ledger.

```python
def _be(conn, uid, hero_class):
    game.update_profile(conn, uid, settings={"hero_class": hero_class})


def _earned(conn, source):
    return [r["hero_class"] for r in conn.execute("SELECT hero_class FROM xp_ledger WHERE source = ? ORDER BY id", (source,))]


def _class_xp(state):
    return {c["class"]: c["xp"] for c in state["classes"]}


def test_each_class_has_its_own_level(conn, uid):
    conn.execute("INSERT INTO xp_ledger (user_id, source, source_key, xp, day) VALUES (?, 'day', 'x', 95, ?)", (uid, D))
    conn.commit()
    assert (game.state(conn, uid, D)["hero"]["level"], game.state(conn, uid, D)["hero"]["xp"]) == (3, 95)
    _be(conn, uid, "druid")
    s = game.state(conn, uid, D)
    assert (s["hero"]["level"], s["hero"]["xp"], s["hero"]["roman"]) == (1, 0, "I")
    assert s["knight"]["class"] == "druid" and s["knight"]["props"] == []
    assert [c["class"] for c in s["classes"]] == ["knight", "mage", "archer", "druid", "necromancer"]
    assert s["classes"][0] == {"class": "knight", "xp": 95, "level": 3, "into": 20, "need": 60, "roman": "III"}
    assert game.card(conn, uid, game.day_of(conn, uid, D), D)["hero"] == {"xp": 0, "level": 1}
    _be(conn, uid, "knight")
    assert game.state(conn, uid, D)["hero"]["xp"] == 95


def test_a_cleared_day_pays_the_class_of_the_moment_and_once(conn, uid):
    game.set_area(conn, uid, "Work")
    area = game.find_area(conn, uid, "Work")["id"]
    _be(conn, uid, "druid")
    game.plan(conn, uid, D, [{"task_id": _task(conn, uid, "a", True), "area_id": area}], [])
    assert _class_xp(game.state(conn, uid, D)) == {"knight": 0, "mage": 0, "archer": 0, "druid": 15, "necromancer": 0}
    _be(conn, uid, "mage")
    s = game.state(conn, uid, D)
    assert _class_xp(s)["druid"] == 15 and _class_xp(s)["mage"] == 0  # the day stays the druid's
    assert s["day"]["cleared"] and s["areas"][0]["xp"] == 5 and s["streak"]["streak"] == 1  # shared
```

  (A cleared day with one area pays 10 to the hero and 5 through the area: 15 for the class, 5 for the area.)

  Then one test per other payment, each as the archer, using the helpers the file already has:
  - `test_a_boss_pays_the_current_class`: `_boss_task`, `start_boss`, finish it with `tasks.update_task`; `_earned(conn, "boss") == ["archer"]`.
  - `test_a_trackers_week_pays_the_current_class`: `_workouts` (target 2 a week), with 1 logged twice on `D`; `_earned(conn, "tracker_week") == ["archer"]`.
  - `test_an_encounter_pays_the_current_class`: `offer_encounters`, then `update_encounter(..., state="taken")` and `"done"`; `_earned(conn, "encounter") == ["archer"]`.

  And Review Focus 1 and 2:
  - `test_a_members_finish_pays_the_quest_owners_class`: set up as `test_a_list_member_finishing_closes_marias_quest`, with maria an archer, ana a mage and the day planned; `_earned(conn, "day") == ["archer"]`.
  - `test_a_finish_with_damaged_settings_pays_the_knight`, parametrized over stored settings `'{"hero_class": "bard"}'`, `'{"hero_class": 5}'` and `'{"hero_class": null}'`: write it to `game_profiles` with SQL, plan a day with one open task, finish it; the task is done and `_earned(conn, "day") == ["knight"]`.

- [ ] **Step 3: Update the tests this changes on purpose.** Rename `test_a_class_changes_the_words_and_nothing_else` to `test_a_new_class_starts_at_level_1_and_the_rest_stays`. The player there has no XP, so its `hero` check still holds. Nothing else should need a change: if another existing test fails later, stop and find out why.

- [ ] **Step 4: Run them to see them fail**

Run: `.venv\Scripts\python.exe -m pytest tests/test_db.py tests/test_game.py`
Expected: the new tests FAIL (`no such column: hero_class`, `KeyError: 'classes'`); the rest pass.

- [ ] **Step 5: Append migration 16** to `MIGRATIONS` in `taskly/db.py`, with a comment in the style of its neighbours: `ALTER TABLE xp_ledger ADD COLUMN hero_class TEXT NOT NULL DEFAULT 'knight';`

- [ ] **Step 6: Implement `_class_readonly`** beside `_today_readonly` in `game.py`, the same shape: select `settings` from `game_profiles`, `json.loads`, return `hero_class` if it is in `game_rules.HERO_CLASSES`, else `"knight"`. No row, SQL errors and anything malformed (`sqlite3.Error, ValueError, TypeError, AttributeError`) are the knight.

- [ ] **Step 7: Write the class at all four payments** (`_settle_tracker_week`, `_settle_day`, `_defeat_boss`, `update_encounter`): add `hero_class` to each `INSERT OR IGNORE INTO xp_ledger`, with `_class_readonly(conn, <the row's owner>)`. In `_settle_day` and `_defeat_boss` the owner is `row["user_id"]` and `boss["user_id"]`.

- [ ] **Step 8: Implement `class_levels`** with one query grouped by `hero_class`. Use it in `state()` and `card()` in place of the `total_xp` and `xp` sums, for `hero`, `classes` and the level given to `_knight`. `state()`'s reward loop keeps using `hero["level"]` until Task 2. Leave the area sums and `_xp_today` alone.

- [ ] **Step 9: Run everything on the server**

Run: `.venv\Scripts\python.exe -m pytest`
Expected: all pass.

- [ ] **Step 10: Add a card test** to `tests/test_mcp.py`: `test_the_card_shows_the_current_classs_level`. Insert 95 XP for maria, call `update_game_settings` with `hero_class="druid"`, then `plan_day`; its `card["hero"] == {"xp": 0, "level": 1}`, and `get_game`'s `classes[0]["xp"] == 95`. Run it; expected PASS.

- [ ] **Step 11: Update the data model.** In `docs/data-model.html`: `version: 16`; take "The current schema. " off version 15's text; add version 16 ("The current schema. Each class has its own XP: `xp_ledger.hero_class` is the class that earned it. Everything earned before is the knight's."); add the column to `xp_ledger` with `since: 16` and the note "The class the person was when it was paid. Levels are per class; an area's level counts them all."; and in the table's `about`, "Levels, each class's and each area's, …". Regenerate `docs/data-model.svg` by evaluating the page's script in Node and writing `renderER(MODEL.version, { standalone: true }) + "\n"`. First regenerate it from the unchanged page and confirm the result equals the committed file, so the method is known to be right.

- [ ] **Step 12: Commit** `feat: each class earns its own XP`

### Task 2: A reward belongs to a class, on the server and for agents

**Files:**
- Modify: `taskly/game.py` (`Reward`, `rewards_after`, `state`), `taskly/game_routes.py` (`RewardBody`), `taskly/mcp_server.py` (`RewardItem`, `update_game_settings`)
- Test: `tests/test_game.py`, `tests/test_game_manual.py`, `tests/test_mcp.py`

**Interfaces:**
- Consumes: `class_levels`, and `state()`'s `classes`, from Task 1.
- Produces:
  - `Reward.hero_class`, `RewardBody.hero_class`, `RewardItem.hero_class`: one of the five names or `None`, default `None`.
  - `state()["rewards"][i]["hero_class"]`: the class name, or `None` on an area's reward. A stored one with no class and no area answers `"knight"`.

- [ ] **Step 1: Write the failing tests**

`tests/test_game.py`:

```python
def test_a_reward_unlocks_at_its_own_classs_level(conn, uid):
    game.update_profile(conn, uid, settings={"rewards": [
        {"id": "old", "level": 2, "text": "A coffee"},
        {"id": "druid", "level": 2, "text": "A walk", "hero_class": "druid"}]})
    conn.execute("INSERT INTO xp_ledger (user_id, source, source_key, xp, day, hero_class) VALUES (?, 'day', 'x', 30, ?, 'druid')", (uid, D))
    conn.commit()
    for now in ("knight", "druid", "mage"):  # whatever class they are
        _be(conn, uid, now)
        assert [(r["id"], r["hero_class"], r["unlocked"]) for r in game.state(conn, uid, D)["rewards"]] == [
            ("old", "knight", False), ("druid", "druid", True)]
```

`tests/test_game_manual.py`, with `save` moved out of the existing test into a module helper `save_rewards(client, *rewards)`, and a helper that inserts XP for a class:

```python
def give_xp(settings, hero_class, xp=1000):
    with closing(db.connect(settings.db_path)) as conn, conn:
        conn.execute("INSERT INTO xp_ledger (user_id, source, source_key, xp, day, hero_class) VALUES (1, 'day', ?, ?, ?, ?)",
                     (f"x:{hero_class}", xp, DAY, hero_class))


def be(client, hero_class):
    assert client.patch("/api/game/settings", json={"settings": {"hero_class": hero_class}}).status_code == 200


def test_rewards_sent_without_a_class_keep_theirs_and_a_new_one_gets_the_current(client, settings):
    cake, walk = {"level": 2, "text": "Cake"}, {"level": 2, "text": "Walk"}
    save_rewards(client, {**cake, "hero_class": "knight"}, {**walk, "hero_class": "druid"})
    before = {r["text"]: r for r in state(client)["rewards"]}
    be(client, "mage")
    save_rewards(client, walk, {"level": 3, "text": "New"}, {"level": 4, "text": "Trip", "area": "Work"})  # an old page
    after = {r["text"]: r for r in state(client)["rewards"]}
    assert {text: r["hero_class"] for text, r in after.items()} == {"Walk": "druid", "New": "mage", "Trip": None}
    assert after["Walk"]["id"] == before["Walk"]["id"]


def test_two_classes_can_have_the_same_reward_and_each_keeps_its_claim(client, settings):
    cakes = [{"level": 2, "text": "Cake", "hero_class": "knight"}, {"level": 2, "text": "Cake", "hero_class": "druid"}]
    save_rewards(client, *cakes)
    knights, druids = state(client)["rewards"]
    assert knights["id"] != druids["id"]
    give_xp(settings, "druid")
    claim = lambda ref: client.patch("/api/game/settings", json={"claim_reward": ref, "today": DAY})
    assert claim(knights["id"]).status_code == 422  # the druid's level doesn't count
    assert claim("cake").status_code == 200  # by its text: the one that can be claimed
    for sent in (cakes, cakes[::-1], [{"level": 2, "text": "Cake"}] * 2):  # the last as an old page sends them
        save_rewards(client, *sent)
        assert {r["hero_class"]: r["claimed_on"] for r in state(client)["rewards"]} == {"knight": None, "druid": DAY}


def test_a_rewards_class_must_be_one_of_the_five(client):
    assert save_rewards(client, {"level": 2, "text": "Cake", "hero_class": "bard"}).status_code == 422
```

`tests/test_mcp.py`, `test_an_agents_reward_belongs_to_a_class`: as a mage, `update_game_settings(rewards=[{"level": 5, "text": "Headphones", "hero_class": "druid"}, {"level": 5, "text": "Trip", "hero_class": None}])`; `get_game`'s rewards have `hero_class` `["druid", "mage"]`.

- [ ] **Step 2: Run them to see them fail**

Run: `.venv\Scripts\python.exe -m pytest tests/test_game.py tests/test_game_manual.py tests/test_mcp.py`
Expected: the new tests FAIL; the rest pass.

- [ ] **Step 3: Add the fields.** In `game.py` name the `Literal` once (`HeroClass = Literal["knight", "mage", "archer", "druid", "necromancer"]`) and use it in `GameSettings`, `Reward`, `RewardBody` and the tool's types.

- [ ] **Step 4: Unlock by class in `state()`:** area → the area's level as now; else the level of `reward["hero_class"] or "knight"` from `class_levels`. Answer `hero_class` as the Interfaces say.

- [ ] **Step 5: Match and claim in `rewards_after`.** For each reward sent, take the first old one **not taken yet** with the same text (casefold) and level that fits, matching the ones that name an area or a class before the ones that name neither (the answer keeps the order sent):
  - sent with an area: an old one on the same area (an id and its name are the same area). Store `hero_class: None`.
  - sent with a class: an old one without an area whose class (`or "knight"`) is the same.
  - sent with neither: any old one without an area. It keeps its stored class; a new one gets the current class: the one the same call sets, else the stored one, else the knight.

  Claiming: an id match first. Else, among those with that text, the first that is unlocked and unclaimed, else the first unlocked, else the first. "Unlocked" uses the same rule as `state()`; put it in one helper both use. Keep both refusals' words as they are.

- [ ] **Step 6: The tool's words.** `RewardItem.hero_class`: "The class whose level unlocks it; leave out for the current class's, or with an area." `level`: "The level (the class's, or the area's) that unlocks it." `area`: "The area's name; leave out for a class's level." In `update_game_settings`, `hero_class`: "The hero's class: the character and the scene the user sees. Each class has its own XP and level. Leave out to keep."; `rewards`: "each {level (2 or more), area? or hero_class?, text}". In `get_game`'s docstring, say the hero's level is the current class's and `classes` has them all.

- [ ] **Step 7: Run the whole server suite**

Run: `.venv\Scripts\python.exe -m pytest`
Expected: all pass, with the existing reward tests unchanged apart from the moved helper.

- [ ] **Step 8: Commit** `feat: a reward belongs to a class`

### Task 3: The page shows each class's level

**Files:**
- Modify: `frontend/src/api.ts`, `heroClasses.ts`, `CharacterSheet.tsx`, `ClassFlowScreen.tsx`, `style.css`
- Test: `frontend/src/heroClasses.test.ts`, `classFlowScreen.test.tsx`

**Interfaces:**
- Consumes: `classes` from Task 1.
- Produces:
  - `api.ts`: `export type ClassLevel = Level & { class: HeroClass; xp: number; roman: string }`, and `Game.classes?: ClassLevel[]` (missing in a copy from before).
  - `heroClasses.ts`: `classLevels(game: Game): Partial<Record<HeroClass, number>>`, the level of each class with XP above 0 that this page knows; `alsoPlayed(game: Game): string`.
  - `FlowView` takes `levels: Partial<Record<HeroClass, number>>`.

- [ ] **Step 1: Write the failing tests**

`heroClasses.test.ts`:

```ts
const played = (hero_class: string, xp: Record<string, [xp: number, level: number]>): Game =>
  ({ settings: { hero_class }, classes: Object.entries(xp).map(([cls, [got, level]]) => ({ class: cls, xp: got, level })) }) as unknown as Game;

test("a class has a level to show once it has XP", () => {
  expect(classLevels(played("druid", { knight: [95, 3], mage: [0, 1], druid: [5, 1], bard: [40, 2] }))).toEqual({ knight: 3, druid: 1 });
  expect(classLevels({ settings: {} } as unknown as Game)).toEqual({}); // a copy from before
});

test("the other classes played are named with their levels", () => {
  expect(alsoPlayed(played("druid", { knight: [95, 3], druid: [5, 1] }))).toBe("Also: Knight, level 3");
  expect(alsoPlayed(played("druid", { knight: [95, 3], mage: [40, 2], druid: [0, 1] }))).toBe("Also: Knight, level 3 · Mage, level 2");
  expect(alsoPlayed(played("knight", { knight: [95, 3], mage: [0, 1] }))).toBe("");
  expect(alsoPlayed({ settings: {} } as unknown as Game)).toBe("");
});
```

`classFlowScreen.test.tsx`: give `draw` the default `levels={{}}`; replace the three old "You keep your level and XP" expectations with the words in Global Constraints (for someone new, `not.toContain("Each class has its own level")`); and add:

```tsx
test("a class that has been played shows its level, on its card and when it is the one shown", () => {
  const html = draw(pick("druid"), { mode: "switch", current: "druid", played: true, levels: { knight: 3, druid: 1 } });
  expect(html).toMatch(/>You’re a druid\.<\/h1><p class="flow-level">Level 1<\/p>/);
  expect(html).toMatch(/Knight<span class="flow-level">Level 3<\/span>/);
  expect(times(html, "flow-level")).toBe(2);
  expect(draw(pick("druid"))).not.toContain("flow-level");
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm --prefix frontend test`
Expected: the new and changed tests FAIL.

- [ ] **Step 3: Implement the two helpers** in `heroClasses.ts`, in `HERO_CLASSES` order whatever order the game lists them in.

- [ ] **Step 4: The class screen.** `ClassFlow` passes `levels={classLevels(shown)}` (`shown`, so nothing changes while it saves). `FlowView` draws the level under the title and after the card's name, before the "Your class now" mark, only where `levels` has one, and the new words under the button. `.flow-level` is muted, 14px, weight 500, with `margin: 0`.

- [ ] **Step 5: The character card.** Under "Class Druid", `<p className="hero-class">{alsoPlayed(game)}</p>` when it isn't empty.

- [ ] **Step 6: Run the tests and the build**

Run: `npm --prefix frontend test`, then `npm --prefix frontend run build`
Expected: all pass; the build has no type errors.

- [ ] **Step 7: Commit** `feat: each class's level on the page`

### Task 4: Writing a reward for a class

**Files:**
- Modify: `frontend/src/api.ts` (`StoredReward`), `questEdit.ts`, `heroClasses.ts`, `RewardsEditor.tsx`, `CharacterSheet.tsx` (`RewardRow`)
- Test: `frontend/src/questEdit.test.ts`, `heroClasses.test.ts`

**Interfaces:**
- Consumes: `rewards[].hero_class` from Task 2, `classLevels` and `HERO` from Task 3.
- Produces:
  - `StoredReward.hero_class?: HeroClass | null`.
  - `questEdit.ts`: `newReward(text: string, level: number, of: string): NewReward`, where `of` is a class id or an area's id; `NewReward` gains `hero_class: HeroClass | null`.
  - `heroClasses.ts`: `rewardOf(reward: StoredReward, game: Game): string`, whose level it waits for.

- [ ] **Step 1: Write the failing tests**

```ts
// questEdit.test.ts: in the existing rewards test, give "1" hero_class "druid" and "2" none, then
expect(rewardsBody(rewards, { remove: "2" })).toEqual({ rewards: [{ level: 2, area: null, text: "Game", hero_class: "druid" }] });
expect(rewardsBody(rewards, { remove: "1" })).toEqual({ rewards: [{ level: 5, area: "Work", text: "Trip", hero_class: null }] });

test("a new reward is for a class or an area", () => {
  expect(newReward(" Cake ", 5, "druid")).toEqual({ level: 5, text: "Cake", area: null, hero_class: "druid" });
  expect(newReward("Cake", 5, "a1")).toEqual({ level: 5, text: "Cake", area: "a1", hero_class: null });
});

// heroClasses.test.ts
test("a reward says whose level it waits for", () => {
  const game = { areas: [{ id: "a1", name: "Work", emoji: "💼" }] } as unknown as Game;
  const of = (extra: object) => rewardOf({ id: "r", level: 5, area: null, text: "Cake", claimed_on: null, ...extra } as StoredReward, game);
  expect(of({ hero_class: "druid" })).toBe("Druid");
  expect(of({ area: "a1" })).toBe("💼 Work");
  expect(of({ area: "work" })).toBe("💼 Work");
  expect(of({ area: "gone" })).toBe("An area");
  expect(of({})).toBe("Knight"); // a copy from before
  expect(of({ hero_class: "bard" })).toBe("Knight");
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm --prefix frontend test`
Expected: FAIL (`newReward`, `rewardOf` not defined; no `hero_class` in the body).

- [ ] **Step 3: Implement the helpers.** `rewardsBody` sends `hero_class: r.hero_class ?? null`. `rewardOf` takes over what `RewardRow` works out for `where`. If importing `areaLabel` from `QuestFields.tsx` into `heroClasses.ts` makes an import cycle, move `areaLabel` to `questText.ts` and re-export it from `QuestFields.tsx`.

- [ ] **Step 4: The form.** "Level of" is always shown: the five classes (`[cls, HERO[cls].name]`), then the areas, starting on `heroClass(game)`. "At level" starts at that class's level + 1 as now. Each reward in the form's own list shows `rewardOf` after its text in a `reward-level` span, so two with the same text can be told apart; put it in the remove button's label too (`remove the reward "Cake" (Druid)`).

- [ ] **Step 5: The reward's line** in `RewardRow` uses `rewardOf(reward, game)` in place of "Hero".

- [ ] **Step 6: Run the tests and the build**

Run: `npm --prefix frontend test`, then `npm --prefix frontend run build`
Expected: all pass.

- [ ] **Step 7: Commit** `feat: write a reward for a class`

### Task 5: The docs, and a look at the real thing

**Files:**
- Modify: `README.md`, `CLAUDE.md`, `docs/superpowers/specs/2026-12-18-hero-classes-design.md`

- [ ] **Step 1: README.** The `GET /api/game` row (add `classes`; `hero` is the current class's); the `PATCH /api/game/settings` row (`rewards` as `[{"level", "text", "area", "hero_class"}]`, and what leaving the class out does); "the hero levels up" under the Quest (your current class does); the "Classes" section, replacing "Level, XP, streak, areas and everything else stay the same whatever the class" and "you keep your level and XP"; "schema 15" in the data model picture's text to 16.

- [ ] **Step 2: CLAUDE.md.** In **Game (Quest)** and **Hero classes**: the ledger's `hero_class` and who writes it (`_class_readonly`, usable in the hook); `hero` against `classes`; how `rewards_after` matches a reward sent without a class; that `class_levels` ignores a class it doesn't know; and that going back to a version before schema 16 needs the backup, because its `Reward` forbids `hero_class` and drops every reward at the next settings save. Change "there is no schema change and an earlier version can be deployed again" to say that was so until schema 16.

- [ ] **Step 3: The older spec.** Under its title, one line: "Level and XP per class: replaced by `2026-12-18-class-levels-design.md`."

- [ ] **Step 4: Check the real app.** Run the API with a scratch `DB_PATH` outside the repo and the built page, with a local test account. In the browser, at 390px and 1280px wide, light and dark:
  1. Earn XP as the knight, then change to the druid: the menu's class screen shows "Level N" on the knight, the Quest tab shows a level 1 druid with a bare scene, and the character card says "Also: Knight, level N".
  2. Add a reward for the druid and one for an area; the lines name them. Clear a day: only the druid's XP moves.
  3. Go back to the knight: the level, scene and XP are as they were.
  4. Open the card (`mcp_app.knight_html("taskly/static")`, the way CLAUDE.md describes) with the druid's answer: level 1 and the druid's scene.

- [ ] **Step 5: Run everything once more**

Run: `.venv\Scripts\python.exe -m pytest`, `npm --prefix frontend test`, `npm --prefix frontend run build`
Expected: all pass.

- [ ] **Step 6: Commit** `docs: a level for each class`

Merging, pushing and deploying are the user's to ask for. The deploy runs migration 16, after its own backup.
