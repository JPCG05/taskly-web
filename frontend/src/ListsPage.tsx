// Everything after logging in. On a phone: the header, the Today, List, Quest and Board screens and the tab bar. Wide
// (useWide.ts): the header with the lists as tabs, the Quest bar, which opens into the camp, and under it the tasks of
// Today or of a list (WorkScreen.tsx). On both, search takes the screen's place while it's open and the Focus
// window opens over the page, as does the chat (ChatPanel.tsx), beside it when wide, and on Sundays the week's recap
// (RecapWindow.tsx), which borrows the hero's scene. The lists come from the device's
// copy (works offline); task changes queue up and sync, list and member changes go straight to the
// server and need a connection. The Quest draws the device's copy of the game with the queue on top.
// The class test (ClassFlowScreen) takes the place of all of it: it opens by itself, once, as the page opens for
// an account without a class, and from the menu's "Change class".
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Game } from "./api";
import { BoardScreen } from "./BoardScreen";
import { Empty } from "./Chrome";
import { ChatPanel } from "./ChatPanel";
import { asksForClass } from "./classFlow";
import { ClassFlow } from "./ClassFlowScreen";
import { focusEntry } from "./focusPick";
import { FocusWindow } from "./FocusWindow";
import type { HeroClass } from "./gameRules";
import { heroClass } from "./heroClasses";
import { useSceneHost } from "./HeroScene";
import { KnightScene, type Told } from "./KnightScene";
import { applyGameQueue } from "./gameView";
import { Header, TabBar } from "./Header";
import { ListScreen } from "./ListScreen";
import { ListTabs } from "./ListTabs";
import { NewList } from "./NewList";
import { morphQuest, turn, welcome } from "./motion";
import { pickList, savedList, saveList } from "./pickList";
import { QuestBar } from "./QuestBar";
import { questMarks } from "./questMarks";
import { QuestScreen } from "./QuestScreen";
import { recapReady } from "./recapBeats";
import { RecapStrip, RecapWindow } from "./RecapWindow";
import { SCREENS, savedCamp, savedRecap, savedScreen, savedView, saveCamp, saveRecap, saveScreen, saveView, type Screen, type View } from "./screen";
import { SearchScreen } from "./SearchScreen";
import { StatusLine } from "./StatusLine";
import { TodayScreen } from "./TodayScreen";
import { useLocal } from "./useLocal";
import { useChat } from "./useChat";
import { useChange } from "./useChange";
import { focusOn, keepCounts, pick, toggle } from "./timer";
import { useTimer } from "./useTimer";
import { within } from "./useGameCall";
import { useWide } from "./useWide";
import { WorkScreen } from "./WorkScreen";
import { applyQueue } from "./view";
import { renew as renewPush } from "./push";

type Props = { username: string; notes: ReactNode; onLogout: () => void; onSessionLost: () => void };

export function ListsPage({ username, notes, onLogout, onSessionLost }: Props) {
  const wide = useWide();
  const { local, enqueue, reload } = useLocal();
  const [selected, setSelected] = useState<string | null>(savedList);
  const [screen, setScreen] = useState<Screen>(() => savedScreen(wide));
  const [view, setView] = useState<View>(savedView); // wide: how Today and the lists show
  const [camp, setCamp] = useState<{ open: boolean; boss?: string }>(() => ({ open: savedCamp() })); // wide: the Quest, and the boss it opened at
  const [making, setMaking] = useState(false); // wide: the new list's form
  const { change, error } = useChange(onSessionLost);
  const [timer, act] = useTimer();
  const [focusing, setFocusing] = useState(false); // the Focus window
  const chat = useChat(); // here, so closing its window doesn't end the conversation
  const [chatting, setChatting] = useState(false);
  const [dialog, setDialog] = useState(false); // a card's, on the board
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<string | null>(null); // a task opened from search, highlighted for a moment
  const [openedAt] = useState(() => Date.now());
  const [choosing, setChoosing] = useState<"test" | "switch" | null>(null); // the class test, or changing class
  const asked = useRef(false); // the test opens once per page load, even if the copy of the game stays behind
  const typed = useRef(false);
  const [leftAt, setLeftAt] = useState<number | null>(null); // where the page was scrolled when the class test took its place
  const [joined, setJoined] = useState<HeroClass>(); // the class just chosen, until the Quest has celebrated it

  const [watched, setWatched] = useState(savedRecap); // the last week whose recap was watched here, or put away
  const [recap, setRecap] = useState<string | null>(null); // the week whose recap is open
  const [told, setTold] = useState<Told | null>(null); // how it wants the scene

  const host = useSceneHost(); // the hero's scene, one for the bar, the camp and the phone's tab
  const [met, setMet] = useState(false); // it has been on the page: from then on it's kept
  const hud = useRef<HTMLElement>(null);

  const loaded = local !== null;
  useLayoutEffect(() => {
    if (loaded) welcome();
  }, [loaded]);

  const onQuest = wide || screen === "quest";
  useEffect(() => {
    if (onQuest) setMet(true);
  }, [onQuest]);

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
    const held = { asked: asked.current, typed: typed.current, open: searching || focusing || chatting || recap !== null || choosing !== null };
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

  // From a tab: the page's part that changes slides the way the tabs go.
  const place = (of: Screen) => SCREENS.findIndex((s) => s.screen === of);
  const goTo = (next: Screen) => next !== screen && turn(place(next) - place(screen), () => show(next));

  function choose(id: string) {
    setSelected(id);
    saveList(id);
  }

  // A task's timer button: it starts, and the window opens.
  function focus(taskId: string) {
    act((t, now) => focusOn(t, taskId, now));
    setFocusing(true);
  }

  function changeView(next: View) {
    turn(0, () => setView(next));
    saveView(next);
  }

  function openCamp(open: boolean, boss?: string) {
    morphQuest(hud.current, () => setCamp({ open, boss }));
    saveCamp(open);
  }

  function chooseList(id: string) {
    choose(id);
    show(screen === "board" ? "board" : "list");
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

  function watchedRecap(week: string) {
    setWatched(week);
    saveRecap(week);
  }

  async function chosen(cls: HeroClass | null) {
    asked.current = true; // from the menu too: no test after it, whatever the copy of the game says
    if (cls) {
      // Or the Quest would open on the old class's scene for a moment. If the copy can't be read, it does.
      await within(reload(), AbortSignal.timeout(2000)).catch(() => {});
      setLeftAt(null);
      setJoined(cls);
      openCamp(true);
      show("quest"); // from its top, where the new character celebrates
    }
    setChoosing(null);
  }

  let content: ReactNode = null;
  let game: Game | undefined;
  let tabs: ReactNode = null;
  let focusTitle: string | undefined;
  let focusWindow: ReactNode = null;
  let scene: ReactNode = null;
  let recapWindow: ReactNode = null;
  let play = () => setFocusing(true);
  if (local && !local.stored) {
    // The first download hasn't arrived yet: the status line says why.
    content = (
      <div className="screen list-screen">
        <StatusLine local={local} />
      </div>
    );
  } else if (local?.stored) {
    const data = applyQueue(local.stored.data, local.queue);
    const { lists } = data;
    game = local.game && applyGameQueue(local.game.data, local.queue, data);
    const marks = questMarks(game, new Date()); // today's quests and the bosses, marked on every screen
    const current = lists.find((list) => list.id === pickList(lists, selected));
    const entry = focusEntry(lists, timer.taskId, current?.id ?? null);
    focusTitle = entry?.task.title;
    play = () => {
      if (!timer.running) setFocusing(true);
      act((t, now) => toggle(t.running ? t : pick(t, entry?.task.id ?? null), now));
    };
    focusWindow = focusing && (
      <FocusWindow lists={lists} chosen={current?.id ?? null} game={game} marks={marks} timer={timer} act={act} enqueue={enqueue} onClose={() => setFocusing(false)} />
    );
    const covered = focusing || dialog || (chatting && !wide);
    const ready = recapReady(game, watched, new Date());
    const strip = ready && recap === null && (
      <RecapStrip week={ready} online={local.sync.connection !== "offline"} onWatch={() => setRecap(ready)} onHide={() => watchedRecap(ready)} />
    );
    recapWindow = recap !== null && (
      <RecapWindow week={recap} host={host} onTell={setTold} onWatched={() => watchedRecap(recap)} onClose={() => setRecap(null)} />
    );
    const quest = {
      game, lists, local, enqueue, host, joined, onFocus: focus,
    };
    if (game && (met || onQuest)) {
      const cls = heroClass(game);
      scene = createPortal(
        <KnightScene key={cls} game={game} cls={cls} covered={covered} calm={wide && !camp.open} joined={joined} onJoined={() => setJoined(undefined)}
          told={told ?? undefined} />, host);
    }
    // The phone's Quest tab has no list: wide, it's Today with the camp over it.
    const list = screen === "list" || screen === "board" ? current : undefined;

    if (wide) {
      tabs = (
        <ListTabs lists={lists} chosen={searching ? "" : list?.id ?? null} online={local.sync.connection === "online"}
          onToday={() => list && turn(-1, () => show("today"))} onList={(id) => {
            const at = (of: string | undefined) => lists.findIndex((l) => l.id === of);
            if (id !== list?.id) turn(at(id) - at(list?.id), () => chooseList(id));
          }} onNew={() => {
            setMaking(true);
            window.scrollTo(0, 0);
          }} />
      );
    }
    if (searching) {
      content = <SearchScreen lists={lists} onOpen={openFound} onClose={() => setSearching(false)} />;
    } else if (wide) {
      content = (
        <>
          {making && <NewList change={change} onCreated={(id) => {
            setMaking(false);
            chooseList(id);
          }} onCancel={() => setMaking(false)} />}
          {error && <p className="error" role="alert">{error}</p>}
          <section className="hud" aria-label="Quest" ref={hud}>
            {strip}
            {camp.open && game
              ? <QuestScreen {...quest} boss={camp.boss} onFold={() => openCamp(false)} />
              : <QuestBar game={game} lists={lists} host={host} enqueue={enqueue} onOpen={(boss) => openCamp(true, boss)} />}
          </section>
          <WorkScreen key={list?.id ?? "today"} lists={lists} list={list} view={view} me={data.me} marks={marks} local={local} enqueue={enqueue}
            found={found} onView={changeView} onFocus={focus} onDialog={setDialog} onSessionLost={onSessionLost} />
        </>
      );
    } else if (screen === "today") {
      content = <TodayScreen lists={lists} marks={marks} local={local} enqueue={enqueue} onFocus={focus} />;
    } else if (screen === "list") {
      content = (
        <ListScreen
          lists={lists}
          current={current}
          me={data.me}
          marks={marks}
          local={local}
          enqueue={enqueue}
          found={found}
          onChoose={choose}
          onFocus={focus}
          onSessionLost={onSessionLost}
        />
      );
    } else if (screen === "quest") {
      // The game needs no list, so this comes before the "No lists yet" guard.
      content = <QuestScreen {...quest} notice={strip} />;
    } else if (!current) {
      content = (
        <div className="screen list-screen">
          <Empty>No lists yet. Make one on the List screen.</Empty>
        </div>
      );
    } else {
      content = <BoardScreen key={current.id} list={current} marks={marks} enqueue={enqueue} onFocus={focus} />;
    }
  }

  if (choosing && game) return <ClassFlow mode={choosing} game={game} username={username} onDone={(cls) => void chosen(cls)} />;
  return (
    <>
      <Header
        username={username}
        lists={tabs}
        timer={timer}
        focusTitle={focusTitle}
        searching={searching}
        chatting={chatting}
        online={local?.sync.connection !== "offline"}
        onPlay={play}
        onFocus={() => setFocusing(true)}
        onSearch={() => setSearching(!searching)}
        onChat={() => setChatting(!chatting)}
        onChangeClass={game?.settings?.hero_class !== undefined ? changeClass : undefined}
        onLogout={onLogout}
        focusMenu={leftAt !== null}
      />
      {notes}
      <main className="content">{content}</main>
      {!wide && <TabBar screen={screen} timer={timer} onScreen={goTo} onFocus={() => setFocusing(true)} />}
      {chatting && <ChatPanel chat={chat} online={local?.sync.connection !== "offline"} onClose={() => setChatting(false)} />}
      {focusWindow}
      {recapWindow}
      {scene}
    </>
  );
}
