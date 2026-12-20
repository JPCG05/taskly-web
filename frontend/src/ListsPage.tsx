// Everything after logging in: the header, the Today, List, Board, Focus and Quest screens (the tabs),
// search (over the screen while open), and on a phone the tab bar. The lists come from the device's
// copy (works offline); task changes queue up and sync, list and member changes go straight to the
// server and need a connection. The Quest draws the device's copy of the game with the queue on top.
// The class test (ClassFlowScreen) takes the place of all of it: it opens by itself, once, as the page opens for
// an account without a class, and from the menu's "Change class".
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Game } from "./api";
import { BoardScreen } from "./BoardScreen";
import { Empty } from "./Chrome";
import { asksForClass } from "./classFlow";
import { ClassFlow } from "./ClassFlowScreen";
import { FocusScreen } from "./FocusScreen";
import type { HeroClass } from "./gameRules";
import { applyGameQueue } from "./gameView";
import { Header, TabBar } from "./Header";
import { ListScreen } from "./ListScreen";
import { pickList, savedList, saveList } from "./pickList";
import { questMarks } from "./questMarks";
import { QuestScreen } from "./QuestScreen";
import { savedScreen, saveScreen, type Screen } from "./screen";
import { SearchScreen } from "./SearchScreen";
import { StatusLine } from "./StatusLine";
import { TodayScreen } from "./TodayScreen";
import { useLocal } from "./useLocal";
import { keepCounts, pick } from "./timer";
import { useTimer } from "./useTimer";
import { within } from "./useGameCall";
import { useWide } from "./useWide";
import { applyQueue } from "./view";
import { renew as renewPush } from "./push";

type Props = { username: string; notes: ReactNode; onLogout: () => void; onSessionLost: () => void };

export function ListsPage({ username, notes, onLogout, onSessionLost }: Props) {
  const wide = useWide();
  const { local, enqueue, reload } = useLocal();
  const [selected, setSelected] = useState<string | null>(savedList);
  const [screen, setScreen] = useState<Screen>(savedScreen);
  const [timer, act] = useTimer();
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<string | null>(null); // a task opened from search, highlighted for a moment
  const [openedAt] = useState(() => Date.now());
  const [choosing, setChoosing] = useState<"test" | "switch" | null>(null); // the class test, or changing class
  const asked = useRef(false); // the test opens once per page load, even if the copy of the game stays behind
  const typed = useRef(false);
  const [leftAt, setLeftAt] = useState<number | null>(null); // where the page was scrolled when the class test took its place
  const [joined, setJoined] = useState<HeroClass>(); // the class just chosen, until the Quest has celebrated it

  useEffect(() => {
    if (!found) return;
    const done = window.setTimeout(() => setFound(null), 2500);
    return () => window.clearTimeout(done);
  }, [found]);

  useEffect(() => {
    if (local?.sync.loggedOut) onSessionLost();
  }, [local, onSessionLost]);

  // Typing in the login form is before this page, and doesn't count.
  useEffect(() => {
    const note = () => {
      typed.current = true;
    };
    document.addEventListener("input", note);
    return () => document.removeEventListener("input", note);
  }, []);

  // Once per page load: this device's reminders subscription, told to the server again (push.ts).
  useEffect(() => {
    void renewPush();
  }, []);

  // A tab shows from the device's copy until the game arrives; the test then opens instead of drawing it once more.
  useLayoutEffect(() => {
    const held = { asked: asked.current, typed: typed.current, open: searching || choosing !== null };
    if (!local || !asksForClass(local.game, local.sync.connection, openedAt, held)) return;
    asked.current = true;
    setLeftAt(window.scrollY);
    setChoosing("test");
  }, [local]);

  // Back from it with no class chosen: to where the page was.
  useLayoutEffect(() => {
    if (choosing || leftAt === null) return;
    window.scrollTo(0, leftAt);
    setLeftAt(null);
  }, [choosing, leftAt]);

  // The timer forgets the tasks that are gone, each time the device's copy changes.
  useEffect(() => {
    if (!local?.stored) return;
    const ids = new Set(applyQueue(local.stored.data, local.queue).lists.flatMap((list) => list.tasks.map((task) => task.id)));
    act((t) => keepCounts(t, ids));
  }, [local, act]);

  function show(next: Screen) {
    setSearching(false);
    setScreen(next);
    saveScreen(next);
    window.scrollTo(0, 0);
  }

  function choose(id: string) {
    setSelected(id);
    saveList(id);
  }

  // From Today the task can be in any list: that list becomes the chosen one, as the Focus screen
  // shows the chosen list's tasks (and the List tab then shows it too).
  function focusOn(taskId: string, listId?: string) {
    if (listId) choose(listId);
    act((t) => pick(t, taskId));
    show("focus");
  }

  function openFound(listId: string, taskId: string) {
    choose(listId);
    show("list");
    setFound(taskId);
  }

  function changeClass() {
    setLeftAt(window.scrollY);
    setChoosing("switch");
  }

  async function chosen(cls: HeroClass | null) {
    asked.current = true; // from the menu too: no test after it, whatever the copy of the game says
    if (cls) {
      // Or the Quest would open on the old class's scene for a moment. If the copy can't be read, it does.
      await within(reload(), AbortSignal.timeout(2000)).catch(() => {});
      setLeftAt(null);
      setJoined(cls);
      show("quest"); // from its top, where the new character celebrates
    }
    setChoosing(null);
  }

  let content: ReactNode = null;
  let game: Game | undefined;
  if (local && !local.stored) {
    // The first download hasn't arrived yet: the status line says why.
    content = (
      <div className="screen list-screen">
        <StatusLine local={local} />
      </div>
    );
  } else if (local?.stored) {
    const view = applyQueue(local.stored.data, local.queue);
    game = local.game && applyGameQueue(local.game.data, local.queue, view);
    const marks = questMarks(game, new Date()); // today's quests and the bosses, marked on every screen
    const current = view.lists.find((list) => list.id === pickList(view.lists, selected));
    if (searching) {
      content = <SearchScreen lists={view.lists} onOpen={openFound} onClose={() => setSearching(false)} />;
    } else if (screen === "today") {
      content = <TodayScreen lists={view.lists} marks={marks} local={local} enqueue={enqueue} onFocus={focusOn} />;
    } else if (screen === "list") {
      content = (
        <ListScreen
          lists={view.lists}
          current={current}
          me={view.me}
          marks={marks}
          local={local}
          enqueue={enqueue}
          found={found}
          onChoose={choose}
          onFocus={focusOn}
          onSessionLost={onSessionLost}
        />
      );
    } else if (screen === "quest") {
      // The game needs no list, so this comes before the "No lists yet" guard.
      content = <QuestScreen game={game} lists={view.lists} local={local} enqueue={enqueue} joined={joined} onJoined={() => setJoined(undefined)} />;
    } else if (!current) {
      content = (
        <div className="screen list-screen">
          <Empty>No lists yet. Make one on the List screen.</Empty>
        </div>
      );
    } else if (screen === "board") {
      content = <BoardScreen key={current.id} list={current} marks={marks} enqueue={enqueue} onFocus={focusOn} />;
    } else {
      content = <FocusScreen tasks={current.tasks} timer={timer} act={act} />;
    }
  }

  if (choosing && game) return <ClassFlow mode={choosing} game={game} username={username} onDone={(cls) => void chosen(cls)} />;
  return (
    <>
      <Header
        username={username}
        screen={screen}
        searching={searching}
        online={local?.sync.connection !== "offline"}
        onScreen={show}
        onSearch={() => setSearching(!searching)}
        onChangeClass={game?.settings?.hero_class !== undefined ? changeClass : undefined}
        onLogout={onLogout}
        focusMenu={leftAt !== null}
      />
      {notes}
      <main className="content">{content}</main>
      {!wide && <TabBar screen={screen} onScreen={show} />}
    </>
  );
}
