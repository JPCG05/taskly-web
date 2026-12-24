// The chat's conversation (chat.ts), kept by ListsPage so closing the window doesn't end it. One request at a time. It
// goes through useGameCall's send, so changes waiting on this device reach the server before the AI reads the lists,
// and what the chat changed shows on the page at once. With a model on this computer the server answers with what to
// ask it, and the page goes back and forth between the two until there's nothing more to ask.
import { useRef, useState } from "react";
import { api, ApiError } from "./api";
import { chatBody, type Message, type Pending, type ProviderId, type Reply, type Say } from "./chat";
import { sync } from "./device";
import { askLocal, LocalError } from "./localModel";
import { send } from "./useGameCall";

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

export type Chat = State & { say: (what: Say) => void; reset: () => void };

export function useChat(): Chat {
  const [state, setState] = useState(EMPTY);
  const round = useRef(0); // a new chat: an answer to the one before is dropped
  const busy = useRef(false);
  const stop = useRef(new AbortController()); // a new chat also stops this computer's model

  async function say(what: Say) {
    if (busy.current) return;
    busy.current = true;
    const mine = round.current;
    setState((s) => ({ ...s, saying: what.text ?? null, busy: true, error: "", again: null }));
    let next: Partial<State>;
    let got: Partial<State> = {}; // what the server has answered already, while this computer's model is asked
    const signal = stop.current.signal;
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const body = (messages: Message[], provider: ProviderId | null) => chatBody(messages, provider, what, new Date(), zone);
      let reply = await send<Reply>("POST", "/api/ai/chat", body(state.messages, state.provider), LIMIT_MS);
      while (reply.ask && mine === round.current) {
        got = { messages: reply.messages, provider: reply.provider, pending: [] };
        setState((s) => (mine === round.current ? { ...s, ...got, saying: null } : s));
        what = { answer: await askLocal(reply.ask, signal) };
        // Nothing changes on this leg (a change waits for a yes), so there's nothing to sync.
        reply = await api<Reply>("POST", "/api/ai/chat", body(reply.messages, reply.provider), AbortSignal.timeout(LIMIT_MS));
      }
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
    setState((s) => ({ ...s, ...next, asked: { ...s.asked, ...next.asked }, busy: false, saying: next.messages ? null : s.saying }));
  }

  function reset() {
    round.current += 1;
    stop.current.abort();
    stop.current = new AbortController();
    busy.current = false;
    setState(EMPTY);
  }

  return { ...state, say: (what) => void say(what), reset };
}
