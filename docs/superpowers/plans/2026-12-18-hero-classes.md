# Hero Classes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four new Quest classes (mage, archer, druid, necromancer) beside the knight, each with its own 3D scene on the page and the card, and a short test that suggests one.

**Architecture:** The class is one field in the game's settings, `hero_class`, `null` until chosen; that `null` opens the test. The 3D world (`knightWorld.ts`) keeps the renderer, camera, loop and celebrations, and takes the scene to show as an argument. The knight's scene stays as it is behind that interface; the four new ones are ported from prototypes onto one shared kit (`stage.ts`). The test is pure logic (`classTest.ts`, `classFlow.ts`) under a thin React screen.

**Tech Stack:** FastAPI + pydantic + sqlite3; React 19 + TypeScript + Vite 8; three.js r187; Vitest; pytest.

**Spec:** `docs/superpowers/specs/2026-12-18-hero-classes-design.md`

## Global Constraints

- Class ids, everywhere: `knight`, `mage`, `archer`, `druid`, `necromancer`, in this order.
- Words, chapters, props and the matrix are copied from the spec's tables exactly (curly apostrophes: `’`). Never "You have the last word".
- `hero_class` has three readings: a known id; `null` = hasn't chosen; missing or unknown = an older or newer copy, shown as the knight and never opens the test.
- No database migration. Don't touch `MIGRATIONS`, `docs/data-model.html` or `.svg`.
- `knight` in the game's answers only gains fields. MCP tools only gain optional arguments, where `null` leaves the value alone.
- Only local assets. Only `campKit.ts`, `campScene.ts`, `campKnight.ts`, `knightWorld.ts` and the new scene files import `three`, and the page reaches them only through `import()`.
- Edit files with the editor tools, never PowerShell's `Set-Content` (it garbles `·` and `’`; `encoding.test.ts` checks).
- Prototypes: `C:\Project\Taskly\New_Animation\classes\` (untracked, so use this absolute path from a worktree). Read them; never commit them.
- Tests: `.venv\Scripts\python.exe -m pytest` and `npm --prefix frontend test`. Build: `npm --prefix frontend run build`.
- Commits: `feat:`, `fix:` or `docs:`. Don't push and don't deploy: the user decides both.

## Porting a scene (Tasks 4 to 7)

Each prototype's `buildScene` has three parts. The first, from `/* ---------- kit` to `/* ==========`, and the last, from
`/* ---------- state and loop`, are identical in all four: they are `stage.ts` (Task 3). Port only the middle.

1. Keep every number, colour, position and order of creation (the seeded randoms depend on it). Keep the section comments.
2. Rename poses: `quest` → `cheer`, `boss` → `victory`. `rest` and `stand` stay.
3. Every light's intensity is multiplied by `LIGHT` from `campKit.ts` (r149's lights were PI times stronger), **also where it is set later**, like `candleLight.intensity = lv >= 5 ? 0.75 : 0` in `dress`. `makeFire`'s `power` is multiplied inside `stage.ts`: pass it as it is.
4. `THREE.X` becomes a named import. `t.encoding = THREE.sRGBEncoding` becomes `colorSpace = SRGBColorSpace`.
5. `dress` and `onPose` go to `finish(stage, { dress, onPose })`; the file exports `build<Name>Scene: BuildScene`.

Then compare with the prototype: see each task's last steps.

## Review Focus

1. The class is chosen on another device while the test is open here: the test closes by itself and nothing is overwritten. (Task 9)
2. The connection drops at "Be an archer": the result stays, with the reason, and the button works again. (Task 9)
3. The app opens offline after the update with a copy of the game from before it: the knight, and no test. (Task 1, Task 9)
4. A class this page doesn't know (a newer server, or an old card): the knight, no crash. (Task 1, Task 8)
5. Switching class several times in one visit: one scene running, and today's celebrations don't play again. (Task 8)

---

### Task 1: The class in the rules, the server and the agents' tools

**Files:**
- Modify: `taskly/game_rules.py`, `taskly/game.py` (`GameSettings`, `_knight`), `taskly/mcp_server.py` (`update_game_settings`, `get_game`'s docstring), `frontend/src/gameRules.ts`, `frontend/src/game.cases.json`, `frontend/src/api.ts`
- Create: `frontend/src/heroClasses.ts`, `frontend/src/heroClasses.test.ts`
- Test: `tests/test_game_rules.py`, `tests/test_game.py`, `tests/test_game_api.py`, `tests/test_mcp.py`, `frontend/src/gameRules.test.ts`

**Interfaces:**
- Produces (Python): `game_rules.HERO_CLASSES: tuple[str, ...]`; `chapter(level, hero_class="knight")`; `props(level, hero_class="knight")`; `knight["class"]: str` in `state` and `card` (never null: `"knight"` until chosen); `settings["hero_class"]: str | None`.
- Produces (TS): `type HeroClass`; `HERO_CLASSES: readonly HeroClass[]`; `chapter(level, cls?: HeroClass)`; `props(level, cls?: HeroClass)` in `gameRules.ts`. `heroClass(game: Game): HeroClass` and `HERO: Record<HeroClass, { name: string; a: string; why: string; earns: string; place: string; still: string }>` in `heroClasses.ts` (`a` is "an archer"; `place` is the spec's Scene column; `still` is `/classes/archer.webp`).

- [ ] **Step 1: Write the failing shared cases**

In `game.cases.json` add groups `class_chapter` and `class_props`, each `{ "name", "in": { "level", "hero_class" }, "out" }`: for the four new classes, `class_chapter` at levels 1, 4, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50 and 99, `class_props` at 4, 5 and 50, from the spec's table. Run them from both languages:

```python
@named("class_chapter")
def test_class_chapter(case):
    assert game_rules.chapter(**case["in"]) == case["out"]

@named("class_props")
def test_class_props(case):
    assert game_rules.props(**case["in"]) == case["out"]
```
```ts
test.each(cases.class_chapter)("class chapter: $name", ({ in: { level, hero_class }, out }) => {
  expect(chapter(level, hero_class as HeroClass)).toBe(out);
});
test.each(cases.class_props)("class props: $name", ({ in: { level, hero_class }, out }) => {
  expect(props(level, hero_class as HeroClass)).toEqual(out);
});
```

- [ ] **Step 2: Write the failing server tests**

```python
# tests/test_game.py (and add "class": "knight" to the exact dict in the existing state test)
def test_a_class_changes_the_words_and_nothing_else(conn, uid):
    before = game.state(conn, uid, D)
    assert before["settings"]["hero_class"] is None and before["knight"]["class"] == "knight"
    game.update_profile(conn, uid, settings={"hero_class": "archer"})
    after = game.state(conn, uid, D)
    assert after["knight"]["class"] == "archer" and after["knight"]["chapter"] == "Wayfarer"
    for key in ("hero", "streak", "areas", "compound", "day", "rewards"):
        assert after[key] == before[key]
    assert after["knight"]["armor"] == before["knight"]["armor"]

def test_a_stored_class_this_server_doesnt_know_is_the_knight(conn, uid):
    game.profile(conn, uid)
    with conn:
        conn.execute("UPDATE game_profiles SET settings = ? WHERE user_id = ?", ('{"hero_class": "bard", "nudges": "off"}', uid))
    state = game.state(conn, uid, D)
    assert state["knight"]["class"] == "knight" and state["settings"]["nudges"] == "off"

# tests/test_game_api.py
def test_the_class_is_a_setting(client):
    body = client.patch("/api/game/settings", json={"settings": {"hero_class": "druid"}}).json()
    assert body["settings"]["hero_class"] == "druid"
    assert client.patch("/api/game/settings", json={"settings": {"nudges": "off"}}).json()["settings"]["hero_class"] == "druid"
    assert client.patch("/api/game/settings", json={"settings": {"hero_class": "bard"}}).status_code == 422

# tests/test_mcp.py (add "class": "knight" to the exact dict in the existing card test)
def test_an_agent_sets_the_class_and_null_leaves_it(client, token):
    assert call(client, token, "update_game_settings", hero_class="mage")["settings"]["hero_class"] == "mage"
    assert call(client, token, "update_game_settings", hero_class=None, nudges="off")["settings"]["hero_class"] == "mage"
    assert call(client, token, "get_game", today=DAY)["knight"]["chapter"] == "First Page"
```

- [ ] **Step 3: Write the failing page test** in `heroClasses.test.ts`: `heroClass` answers the stored class; `"knight"` for `null`, for a settings object without the field, and for `"bard"`; every class has a non-empty `name`, `a`, `why`, `earns` and `place`; `HERO.archer.a` is `"an archer"`.

- [ ] **Step 4: Run both suites; the new tests fail**

- [ ] **Step 5: Implement.** In both rules files turn the chapters and props into tables by class, the knight's lists unchanged. `GameSettings.hero_class: Literal["knight", "mage", "archer", "druid", "necromancer"] | None = None`. `_knight` takes the class from the profile's settings. `GameSettings` in `api.ts` gains `hero_class?: HeroClass | null`; `Game["knight"]` gains `class?: HeroClass; chapter?: string`. The tool's argument says: `The hero's class: the character and the scene the user sees. Level and XP stay. Leave out to keep.` In `get_game`'s docstring, "the knight" becomes "the hero (a knight, or the class they chose)".

- [ ] **Step 6: Run both suites and `npm --prefix frontend run typecheck`; all pass**

- [ ] **Step 7: Commit** `feat: hero classes in the game's rules and settings`

---

### Task 2: The test's questions and scoring

**Files:**
- Create: `frontend/src/classTest.ts`
- Test: `frontend/src/classTest.test.ts`

**Interfaces:**
- Consumes: `HeroClass`, `HERO_CLASSES` (Task 1).
- Produces: `QUESTIONS: { title: string; answers: { main: HeroClass; second: HeroClass; text: string }[] }[]`; `score(given: HeroClass[]): { total: Record<HeroClass, number>; winner: HeroClass }`, where `given` names each answer by its `main` class (each class is the main one of exactly one answer per question).

- [ ] **Step 1: Write the failing tests**

```ts
test("each question has one answer of 2 points and one of 1 point for every class", () => {
  expect(QUESTIONS).toHaveLength(6);
  for (const { answers } of QUESTIONS) {
    expect(answers.map((a) => a.main).sort()).toEqual([...HERO_CLASSES].sort());
    expect(answers.map((a) => a.second).sort()).toEqual([...HERO_CLASSES].sort());
    for (const a of answers) expect(a.main).not.toBe(a.second);
  }
});

test("a tie: the last question's points count half as much again", () => {
  const { total, winner } = score(["druid", "druid", "knight", "mage", "necromancer", "mage"]);
  expect(winner).toBe("mage");
  expect(total).toMatchObject({ knight: 5, mage: 6, druid: 4, necromancer: 3, archer: 1 });
});

test("every way to answer has one winner, and no class is favoured", () => {
  const wins: Record<string, number> = {};
  for (let code = 0; code < 5 ** 6; code++) {
    const given = QUESTIONS.map((q, i) => q.answers[Math.floor(code / 5 ** i) % 5].main);
    const { total, winner } = score(given);
    const best = Math.max(...Object.values(total));
    expect(Object.values(total).filter((n) => n === best)).toEqual([total[winner]]);
    wins[winner] = (wins[winner] ?? 0) + 1;
  }
  expect(wins).toEqual({ knight: 3124, mage: 3133, archer: 3132, druid: 3101, necromancer: 3135 });
});

test.each(HERO_CLASSES)("answering as a %s all the way gives that class", (cls) => {
  expect(score(Array(6).fill(cls)).winner).toBe(cls);
});
```

- [ ] **Step 2: Run them; they fail**

- [ ] **Step 3: Implement.** The questions are the spec's matrix, in its order. The rule, checked against the numbers above:

```ts
let tied = classes whose total is the highest;
for (let i = given.length - 1; i >= 0 && tied.length > 1; i--) {
  for (const cls of tied) total[cls] += points(i, given[i], cls) * 0.5; // only the tied ones
  const best = Math.max(...tied.map((cls) => total[cls]));
  tied = tied.filter((cls) => total[cls] === best);
}
```

- [ ] **Step 4: Run them; they pass**
- [ ] **Step 5: Commit** `feat: the class test's questions and scoring`

---

### Task 3: The world takes a scene; the shared stage

**Files:**
- Create: `frontend/src/classScene.ts` (types only, no `three` import at run time), `frontend/src/knightCamp.ts`, `frontend/src/stage.ts`
- Modify: `frontend/src/knightWorld.ts`, `frontend/src/KnightScene.tsx` and `frontend/src/card.ts` (pass the knight's scene)
- Test: `frontend/src/scenes.test.ts`

**Interfaces:**
- Produces, in `classScene.ts`:

```ts
export type Frame = { t: number; dt: number; since: number; fire: Fire; boost: number }; // since: seconds in this pose
export type ClassScene = { scene: Scene; setLevel(level: number): void; setPose(pose: Pose): void; animate(frame: Frame): void };
export type BuildScene = () => ClassScene;
```
- Produces: `createWorld(canvas, initial: WorldState, build: BuildScene): World` (`WorldState` and `World` unchanged); `buildKnightScene: BuildScene`.
- Produces, in `stage.ts`: `createStage()` with the prototypes' kit under its own names (`scene`, `mat`, `own`, `steel`, `unlit`, `glowing`, `put`, `solid`, `group`, `box`, `cyl`, `cone`, `ball`, `rock`, `torus`, `seg`, `path`, `noise`, `seeded`, `halo`, `many`, `sky`, `makeFire`, `makeSparks`, `makeRing`, `person`, `eyes`, `reg`, `anim`, `state: { pose: Pose; poseT: number }`), and `finish(stage, { dress(level), onPose(pose) }): ClassScene`.

- [ ] **Step 1: Write the failing test.** `scenes.test.ts` stubs `document.createElement` with a canvas whose `getContext` answers `null` (`glowTexture` allows it), and has a list `SCENES: [HeroClass, BuildScene][]` that Tasks 4 to 7 add to. Now it holds the knight only. For each:

```ts
test.each(SCENES)("%s: every fifth level shows something new", (_, build) => {
  const built = build();
  let before = "";
  for (const level of [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]) {
    built.setLevel(level);
    const shown = visibleIds(built.scene); // the ids of what traverseVisible draws, joined
    expect(shown).not.toBe(before);
    before = shown;
  }
});

test.each(SCENES)("%s: nothing is ever placed nowhere", (_, build) => {
  const built = build();
  built.setLevel(50);
  for (const pose of ["rest", "cheer", "stand", "victory"] as const) {
    built.setPose(pose);
    for (let i = 0; i < 90; i++) built.animate({ t: i / 20, dt: 0.05, since: i / 20, fire: "roaring", boost: 1.4 });
    built.scene.updateMatrixWorld(true);
    built.scene.traverse((o) => expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true));
  }
});
```

- [ ] **Step 2: Run it; it fails**

- [ ] **Step 3: Implement the knight behind the interface.** Move what `knightWorld.ts` does with `buildCamp`, `buildKnight`, `gear` and `laidDown` into `knightCamp.ts`, changing no numbers. `knightWorld.ts` keeps the renderer, camera, shadow timing, `BOOST`, the celebration's poses and `dispose`, and no longer imports the camp.

- [ ] **Step 4: Implement `stage.ts`** from the identical parts of any prototype, with the recipe's rules 2 to 4. What differs from the prototype:
  - No renderer, camera, observers or loop: the world has them. The stage's `animate(frame)` sets `state.pose` and `state.poseT = frame.since`, then runs every `anim`.
  - The fire's size is `{ embers: 0.55, steady: 1, roaring: 1.25 }[frame.fire] * frame.boost`; the world already sends 1.15 and 1.4 for `cheer` and `victory`.
  - `finish` keeps the prototype's order: show level 1, switch off small and far shadows, find out what moves, merge the rest by material. Keep its comments: they say why merged meshes need normals.
  - `disposeTree` in `knightWorld.ts` also calls `dispose()` on an `InstancedMesh`.

- [ ] **Step 5: Run the tests and the build; both pass.** In the output, `knightWorld`'s chunk no longer holds the camp, and `three` is still its own chunk.

- [ ] **Step 6: Look at the knight** in the running app (`uvicorn` plus `npm run dev`, test data) at levels 1, 20 and 50, with a day cleared and a boss defeated: the same as `main`. Put both next to each other.

- [ ] **Step 7: Commit** `feat: the knight's world can show other scenes`

---

### Task 4: The mage's library

**Files:**
- Create: `frontend/src/mageScene.ts`
- Modify: `frontend/src/scenes.test.ts` (add the mage), `frontend/src/stage.ts` only if the port shows a fault in it

**Interfaces:**
- Consumes: `createStage`, `finish`, `BuildScene` (Task 3). Follow "Porting a scene" above.
- Produces: `buildMageScene: BuildScene`.

- [ ] **Step 1: Add `["mage", buildMageScene]` to `SCENES`, and the test for the stage's scenes**

```ts
test.each(SCENES.filter(([cls]) => cls !== "knight"))("%s: what never moves is merged", (_, build) => {
  const built = build();
  built.setLevel(50);
  let drawn = 0;
  built.scene.traverseVisible((o) => { if ("geometry" in o || (o as Sprite).isSprite) drawn++; });
  expect(drawn).toBeLessThanOrEqual(260); // 164 to 246 in the prototypes; 413 to 1,063 before merging
});
```

- [ ] **Step 2: Run it; it fails**
- [ ] **Step 3: Port `Mage3D.dc.html`'s middle part (297 lines: lights, the room, the hearth, books, the staff, levels 5 to 50, the mage)**
- [ ] **Step 4: Run the tests; they pass**
- [ ] **Step 5: Compare with the prototype.** Show the scene in the running app by setting the class with `PATCH /api/game/settings`, and the prototype by opening the "Mage, 3D prototype" board of the user's canvas. Screenshots of both at levels 1, 20 and 50, and of both celebrations. The light must match: darker means a missed `LIGHT`.
- [ ] **Step 6: Measure.** Alone on the machine, in the production build at level 50: at least 50 frames per second on the laptop, and note how long the scene takes to open. If `finish` takes over 400 ms there, take fewer samples when finding out what moves, and check that nothing that moves gets frozen.
- [ ] **Step 7: Commit** `feat: the mage's library`

---

### Task 5: The archer's wood

**Files:** Create `frontend/src/archerScene.ts`; modify `frontend/src/scenes.test.ts`.

**Interfaces:** Consumes Task 3's stage; follow "Porting a scene". Produces `buildArcherScene: BuildScene`.

- [ ] **Step 1: Add `["archer", buildArcherScene]` to `SCENES`; run the tests; they fail**
- [ ] **Step 2: Port `Archer3D.dc.html`'s middle part (253 lines)**
- [ ] **Step 3: Run the tests; they pass**
- [ ] **Step 4: Compare with the canvas's "Archer, 3D prototype" board** at levels 1, 20 and 50 and in both celebrations (the finished arrow held up; arrows that burst into stars), and measure: at least 50 frames per second at level 50
- [ ] **Step 5: Commit** `feat: the archer's wood`

---

### Task 6: The druid's stone circle

**Files:** Create `frontend/src/druidScene.ts`; modify `frontend/src/scenes.test.ts`.

**Interfaces:** Consumes Task 3's stage; follow "Porting a scene". Produces `buildDruidScene: BuildScene`.

- [ ] **Step 1: Add `["druid", buildDruidScene]` to `SCENES`; run the tests; they fail**
- [ ] **Step 2: Port `Druid3D.dc.html`'s middle part (256 lines).** It's daybreak: the stars that `sky` adds are removed, as in the prototype.
- [ ] **Step 3: Run the tests; they pass**
- [ ] **Step 4: Compare with the canvas's "Druid, 3D prototype" board** at levels 1, 20 and 50 and in both celebrations (a flower opens; the druid turns into a bear and back), and measure: at least 50 frames per second at level 50
- [ ] **Step 5: Commit** `feat: the druid's stone circle`

---

### Task 7: The necromancer's chapel

**Files:** Create `frontend/src/necromancerScene.ts`; modify `frontend/src/scenes.test.ts`.

**Interfaces:** Consumes Task 3's stage; follow "Porting a scene". Produces `buildNecromancerScene: BuildScene`.

- [ ] **Step 1: Add `["necromancer", buildNecromancerScene]` to `SCENES`; run the tests; they fail**
- [ ] **Step 2: Port `Necromancer3D.dc.html`'s middle part (240 lines).** Two lights are set later (`candleLight`, `riftLight`): both need `LIGHT`.
- [ ] **Step 3: Run the tests; they pass**
- [ ] **Step 4: Compare with the canvas's "Necromancer, 3D prototype" board** at levels 1, 20 and 50 and in both celebrations, and measure: at least 50 frames per second at level 50
- [ ] **Step 5: Commit** `feat: the necromancer's chapel`

---

### Task 8: The chosen class on the Quest tab and on the card

**Files:**
- Create: `frontend/src/scenes.ts`, `frontend/public/classes/{knight,mage,archer,druid,necromancer}.webp`
- Modify: `frontend/src/KnightScene.tsx`, `frontend/src/QuestScreen.tsx`, `frontend/src/CharacterSheet.tsx`, `frontend/src/celebrations.ts`, `frontend/src/card.ts`, `taskly/knight_card.html`, `taskly/main.py`, `frontend/vite.config.ts`, `frontend/vite.card.config.ts`, `frontend/src/style.css`
- Test: `frontend/src/celebrations.test.ts`, `tests/test_mcp.py`, `tests/test_api.py`

**Interfaces:**
- Consumes: the five `BuildScene`s, `heroClass`, `HERO`, `chapter(level, cls)`.
- Produces: `loadScene(cls: HeroClass): Promise<BuildScene>` (one `import()` per class); `QuestScreen` and `KnightScene` props `joined?: HeroClass` and `onJoined?: () => void`; `Celebration["kind"]` gains `"joined"`; `joinedCelebration(cls: HeroClass): Celebration` with event `joined:<class>`, no `settles`, `xp: 0`; `CELEBRATION_MS.joined = 2500`.

- [ ] **Step 1: Write the failing tests**
  - `celebrations.test.ts`: `joinedCelebration("archer")` has the shape above, and `addSeen(seen, joinedCelebration("archer").settles)` equals `seen`; a day already seen stays seen when the class changes (`celebrationFor` reads no class).
  - `test_api.py`: with a `classes/mage.webp` in the static folder, `GET /classes/mage.webp` answers 200 with `image/webp`.
  - `test_mcp.py`: the card's HTML has no "Waiting for your knight", "Your knight at his camp" or "No knight to show".

- [ ] **Step 2: Run them; they fail**

- [ ] **Step 3: The stills.** From `New_Animation\classes\*.png` with `sharp` (already in `node_modules`), 960 × 540, WebP quality 82: 16 to 55 kB each. Add `webp` to Workbox's `globPatterns` and `mimetypes.add_type("image/webp", ".webp")` beside the others in `main.py`.

- [ ] **Step 4: The page.** `QuestScreen` renders `<KnightScene key={cls} …>`, so a new class is a new canvas and the old world is disposed. `KnightScene` loads `knightWorld` and `loadScene(cls)` together. Its label is `The archer in the elven wood. Level 5 · Hidden Camp` (the spec's Scene column). Without WebGL the knight keeps `CampDrawing`; the others show their still. With `joined`, the first thing played is the `day` act with the gold chip `You’re an archer` and no XP chip, then `onJoined()`; other celebrations wait for it. `CharacterSheet` shows `Class Archer` under the XP bar.

- [ ] **Step 5: The card.** `card.ts` hands over `createWorld` and the five scenes: `window.tasklyKnight?.(createWorld, SCENES)`. The view takes `SCENES[knight.class] || SCENES.knight`, and makes the world again when the class in a new answer differs. Words: "Waiting for your hero...", "Your archer in the elven wood. …", "No hero to show.". The simple 2D drawing keeps the fire, ground and seated figure for every class and takes its colours from a table; tent, banner, shield and helm are the knight's only:

| | sky, top to bottom | ground | clothes, dark and light | flames |
|---|---|---|---|---|
| mage | `#2a1712` `#3d2018` `#5a2c20` | `#2c1d2c` | `#4c4788` `#6660a8` | `#e8502a` `#ff9436` `#fff0b0` |
| archer | `#0f2a30` `#1c4248` `#3a6a68` | `#1c1f12` | `#2f5a2a` `#4c8a3c` | `#f0702a` `#ffa83c` `#fff4b8` |
| druid | `#8a86c2` `#cf8fae` `#ffcf96` | `#5f6a2c` | `#6a4f2c` `#a88a58` | `#f2812c` `#ffb740` `#fff6c0` |
| necromancer | `#171434` `#3d2c62` `#6a4a86` | `#1c2a30` | `#2e1f5c` `#5a3f9a` | `#1fae74` `#4fe89a` `#f0ffe0` |

- [ ] **Step 6: Run both suites and the build; all pass.** Set `chunkSizeWarningLimit` in `vite.card.config.ts` just above the new `card/knight.js` and write the size in its comment (it was 567 kB; expect about 700). The page's main chunk grows by less than 15 kB in this task.

- [ ] **Step 7: Check it running**
  - Switch class ten times on the Quest tab: one canvas, no "too many active WebGL contexts" warning, no celebration repeated.
  - WebGL off, then reduced motion on: the still, then one frame.
  - The card in a 100px sandboxed iframe, as CLAUDE.md describes, for each class, for a game without `knight.class`, and for `"class": "bard"`; and at 660px wide: the words stay within about 250px.

- [ ] **Step 8: Commit** `feat: each class's scene on the Quest tab and the card`

---

### Task 9: The test's screens, and changing class

**Files:**
- Create: `frontend/src/classFlow.ts`, `frontend/src/ClassFlowScreen.tsx`
- Modify: `frontend/src/ListsPage.tsx`, `frontend/src/Header.tsx`, `frontend/src/style.css`
- Test: `frontend/src/classFlow.test.ts`, `frontend/src/classFlowScreen.test.tsx`

**Interfaces:**
- Consumes: `QUESTIONS`, `score` (Task 2); `HERO`, `heroClass` (Task 1); `QuestScreen`'s `joined` and `onJoined` (Task 8); `useGameCall()`; `StoredGame`; `Connection`.
- Produces:

```ts
// classFlow.ts, pure
export const ASK_WITHIN_MS = 15_000;
export function asksForClass(stored: StoredGame | undefined, connection: Connection, openedAt: number): boolean;
export const hasPlayed = (game: Game): boolean => game.hero.xp > 0 || game.areas.length > 0;
export type Flow = { step: "intro" | "question" | "pick"; q: number; given: HeroClass[]; show: HeroClass };
export const intro: Flow;
export function begin(): Flow;                            // question 0, nothing given
export function answer(flow: Flow, main: HeroClass): Flow; // the next question, or pick with show = the winner
export function back(flow: Flow): Flow;                   // keeps the answers given
export function pick(show: HeroClass): Flow;              // the classes, with nothing given
// ClassFlowScreen.tsx (exports ClassFlow and FlowView)
type Props = { mode: "test" | "switch"; game: Game; username: string; onDone: (cls: HeroClass | null) => void }; // null: left as it was
export function FlowView(props): JSX.Element;             // draws one Flow: no state, no network, so tests can render it
```

- [ ] **Step 1: Write the failing logic tests** in `classFlow.test.ts`
  - `asksForClass` is true only for a stored game with `hero_class === null`, `"online"`, and `syncedAt` from 0 to 15 s after `openedAt`. False for `undefined` (an older copy), for `"knight"`, offline, for `"trouble"`, for a copy synced before the page opened, and 16 s after it.
  - Six answers of `"druid"` end on `pick` with `show: "druid"`; `back` from question 3 is question 2 with its answer still given; answering again replaces it; `back` from question 0 is the intro.
  - `hasPlayed` is false with 0 XP and no areas, and true with either.

- [ ] **Step 2: Write the failing screen tests** in `classFlowScreen.test.tsx` with `renderToStaticMarkup(<FlowView …/>)`: every row of the spec's "Words on the screens" from Start to Under the button, with `an archer` and `a druid`; on the result, the other four classes and not the winner; while previewing, "Your result" once; while changing, "Your class now" once; "last word" nowhere; an error is shown in a `role="alert"` next to the button, which isn't disabled.

- [ ] **Step 3: Run them; they fail**

- [ ] **Step 4: Implement the flow.** The layout is `ClassTest.dc.html`: desktop from `useWide`, one column on a phone; colours from the variables in `style.css`, not the prototype's own. Every class picture is `HERO[cls].still`. Answers are `<button aria-pressed>`, at least 44px high. Each step moves the focus to its `<h1 tabIndex={-1}>` and scrolls to the top. The fire's flicker stops with reduced motion. Choosing is `useGameCall().call("PATCH", "/api/game/settings", { settings: { hero_class: cls } })`, then `onDone(cls)` only if it succeeded. "Stay a knight" saves `knight` the same way. In `switch` mode, staying is `onDone(null)`, with nothing sent.

- [ ] **Step 5: Wire it into `ListsPage`**
  - `openedAt` is the time this component mounted. When `asksForClass` is true and nothing is open, the test opens. Once open it stays, whatever later syncs say, until it's done.
  - While the test is open, a synced game with a class closes it: it was chosen elsewhere.
  - While it's open it replaces the header, the screen and the tab bar; nothing else of the page is drawn.
  - After choosing: the Quest tab, with `joined` until `onJoined`.
  - `Header` gets `onChangeClass?: () => void`. The menu shows "Change class" above "Change password" when it's given, disabled with the title "Needs a connection" when offline. It isn't given while there's no game, or when the game has no `hero_class` field.

- [ ] **Step 6: Run the tests, the typecheck and the build; all pass**

- [ ] **Step 7: Check it running**, on a desktop width and at 390 × 844, light and dark, with the keyboard alone
  - An account with XP: the test on refresh; "Stay a knight", then refresh: no test.
  - A new account (`python -m taskly.admin add-user`): the test right after the first login; "Pick a class myself".
  - The server stopped at "Be an archer": the reason is shown; started again: the button works and the answers weren't lost.
  - Two windows, the test open in both, a class chosen in one: the other closes within 30 seconds, with that class.
  - The network off before opening: no test. The network back after a minute, while typing a task: no test, and the text is still there.
  - "Change class" from each tab.

- [ ] **Step 8: Commit** `feat: a test that suggests a class, and changing it from the menu`

---

### Task 10: Documentation and the last check

**Files:**
- Modify: `CLAUDE.md` (the knight's camp, the card, the Game and the Frontend paragraphs), `README.md` (the Quest section, the file list)

- [ ] **Step 1: Write it down.** In `CLAUDE.md`: `hero_class` and its three readings; `classScene.ts`, `stage.ts` and a file per scene; that a new class needs the rules in both languages, `HERO`, a scene in `scenes.ts` and `card.ts`, a still, and an answer in all six questions with the balance checked again; that a scene's lights need `LIGHT`. In `README.md`: the test, the five classes, "Change class".
- [ ] **Step 2: Run everything:** `pytest`, `npm --prefix frontend test`, `npm --prefix frontend run build`, then `docker compose up -d --build` and `http://localhost:8001` with a class chosen. All pass.
- [ ] **Step 3: Update the Enhancements list** ("[Large] Quest classes…") with the `tracking-enhancements` skill: built, not deployed; left to check: each scene on a real phone (smooth, and how long it takes to open), and the card in Duet.
- [ ] **Step 4: Commit** `docs: hero classes`
- [ ] **Step 5: Ask the user** whether to deploy. There is no database change, so an earlier version can be deployed again at any time: it ignores the class. The choice survives that unless someone changes the game's settings meanwhile, which drops it; they would then be asked again.
