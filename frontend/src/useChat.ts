// The chat's conversation (chat.ts), kept by ListsPage so closing the window doesn't end it. One request at a time. It
// goes through useGameCall's send, so changes waiting on this device reach the server before the AI reads the lists,
// and what the chat changed shows on the page at once. With a model on this computer the server answers with what to
// ask it, and the page goes back and forth between the two until there's nothing more to ask. The AI's words show as
// they come (live, typing.ts), and then the conversation they became takes their place.
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, apiStream } from "./api";
import { chatBody, type Message, type Pending, type ProviderId, type Reply, type Say } from "./chat";
import { sync } from "./device";
import { askLocal, LocalError } from "./localModel";
import { typist } from "./typing";
import { inStep } from "./useGameCall";

const LIMIT_MS = 240_000; // several of the AI's answers, one after another

type State = {
  messages: Message[];
  provider: ProviderId | null; // whose conversation it is
  pending: Pending[];
  asked: Record<string, string>; // the titles of every change asked about, by id
  saying: string | null; // the person's text on its way
  busy: boolean;
  error: string;
  again: Say | null; // what "Try again" sends
};
const EMPTY: State = { messages: [], provider: null, pending: [], asked: {}, saying: null, busy: false, error: "", again: null };

// What is being written now. Not in State: it changes many times a second, and only its bubbles are to be drawn again.
export type Written = { bubbles: string[]; writing: boolean }; // writing: false while it thinks or looks something up
const NOTHING: Written = { bubbles: [], writing: false };
export type Live = { get: () => Written; subscribe: (changed: () => void) => () => void };

function makeLive(): Live & { set: (now: Written) => void } {
  let now = NOTHING;
  const all = new Set<() => void>();
  return {
    get: () => now,
    set(next) {
      now = next;
      all.forEach((changed) => changed());
    },
    subscribe(changed) {
      all.add(changed);
      return () => all.delete(changed);
    },
  };
}

export type Chat = State & { live: Live; say: (what: Say) => void; reset: () => void };

export function useChat(): Chat {
  const [state, setState] = useState(EMPTY);
  const round = useRef(0); // a new chat: an answer to the one before is dropped
  const busy = useRef(false);
  const [live] = useState(makeLive);
  const stop = useRef(new AbortController()); // a new chat also stops this computer's model

  async function say(what: Say) {
    if (busy.current) return;
    busy.current = true;
    const mine = round.current;
    setState((s) => ({ ...s, saying: what.text ?? null, busy: true, error: "", again: null }));
    let next: Partial<State>;
    let got: Partial<State> = {}; // what the server has answered already, while this computer's model is asked
    const signal = stop.current.signal;
    let writing = false;
    let looking = false;
    const newTypist = () => typist((bubbles) => mine === round.current && live.set({ bubbles, writing }));
    let words = newTypist();
    const hear = (text: string, fresh: boolean) => {
      writing = true;
      looking = false;
      words.add(text, fresh);
    };
    const on = (event: Record<string, unknown>) => {
      if (typeof event.text === "string") hear(event.text, event.new === true);
      else if (event.reading) {
        looking = true;
        void words.done().then(() => {
          if (!looking || mine !== round.current) return;
          writing = false;
          live.set({ ...live.get(), writing });
        });
      } else if (Array.isArray(event.messages) && mine === round.current) {
        // The changes said yes to are made, and what was said is in the conversation: a retry goes on from here.
        got = { messages: event.messages as Message[], pending: [] };
        what = {};
        setState((s) => ({ ...s, ...got, saying: null }));
      }
    };
    // Changes the conversation and takes away the words it now holds in one go, so nothing flickers.
    const settle = (change: (s: State) => State) => {
      words.stop();
      flushSync(() => {
        setState(change);
        live.set(NOTHING);
      });
    };
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const body = (messages: Message[], provider: ProviderId | null) => chatBody(messages, provider, what, new Date(), zone);
      let reply = await inStep((limit) => apiStream<Reply>("/api/ai/chat", body(state.messages, state.provider), on, limit), LIMIT_MS);
      while (reply.ask && mine === round.current) {
        got = { messages: reply.messages, provider: reply.provider, pending: [] };
        const { ask } = reply;
        settle((s) => ({ ...s, ...got, saying: null }));
        words = newTypist();
        writing = false;
        let fresh = true;
        what = { answer: await askLocal(ask, signal, (text) => {
          hear(text, fresh);
          fresh = false;
        }) };
        await words.done();
        // Nothing changes on this leg (a change waits for a yes), so there's nothing to sync.
        reply = await apiStream<Reply>("/api/ai/chat", body(reply.messages, reply.provider), on, AbortSignal.timeout(LIMIT_MS));
      }
      if (!reply.error) await words.done();
      const asked = Object.fromEntries(reply.pending.map((p) => [p.id, p.title]));
      next = { messages: reply.messages, provider: reply.provider, pending: reply.pending, asked, error: reply.error ?? "", again: reply.error ? {} : null };
    } catch (e) {
      // Not answered: the conversation stays as it was. An approved change that did run isn't run again (ai_chat.py).
      const local = e instanceof LocalError;
      next = { ...got, error: local || e instanceof ApiError ? (e as Error).message : "Couldn't reach the server. Try again when you're online.", again: local ? {} : what };
      void sync.request(); // a 401 logs out
    }
    if (mine !== round.current) return;
    busy.current = false;
    settle((s) => ({ ...s, ...next, asked: { ...s.asked, ...next.asked }, busy: false, saying: next.messages ? null : s.saying }));
  }

  function reset() {
    round.current += 1;
    stop.current.abort();
    stop.current = new AbortController();
    busy.current = false;
    live.set(NOTHING);
    setState(EMPTY);
  }

  return { ...state, live, say: (what) => void say(what), reset };
}
