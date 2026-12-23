// The chat's conversation (chat.ts), kept by ListsPage so closing the window doesn't end it. One request at a time. It
// goes through useGameCall's send, so changes waiting on this device reach the server before Claude reads the lists,
// and what the chat changed shows on the page at once.
import { useRef, useState } from "react";
import { ApiError } from "./api";
import { chatBody, type Message, type Pending, type Reply, type Say } from "./chat";
import { sync } from "./device";
import { send } from "./useGameCall";

const LIMIT_MS = 240_000; // several of Claude's answers, one after another

type State = {
  messages: Message[];
  pending: Pending[];
  asked: Record<string, string>; // the titles of every change asked about, by id
  saying: string | null; // the person's text on its way
  busy: boolean;
  error: string;
  again: Say | null; // what "Try again" sends
};
const EMPTY: State = { messages: [], pending: [], asked: {}, saying: null, busy: false, error: "", again: null };

export type Chat = State & { say: (what: Say) => void; reset: () => void };

export function useChat(): Chat {
  const [state, setState] = useState(EMPTY);
  const round = useRef(0); // a new chat: an answer to the one before is dropped
  const busy = useRef(false);

  async function say(what: Say) {
    if (busy.current) return;
    busy.current = true;
    const mine = round.current;
    setState((s) => ({ ...s, saying: what.text ?? null, busy: true, error: "", again: null }));
    let next: Partial<State>;
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const reply = await send<Reply>("POST", "/api/ai/chat", chatBody(state.messages, what, new Date(), zone), LIMIT_MS);
      const asked = Object.fromEntries(reply.pending.map((p) => [p.id, p.title]));
      next = { messages: reply.messages, pending: reply.pending, asked, error: reply.error ?? "", again: reply.error ? {} : null };
    } catch (e) {
      // Not answered: the conversation stays as it was. An approved change that did run isn't run again (ai_chat.py).
      next = { error: e instanceof ApiError ? e.message : "Couldn't reach the server. Try again when you're online.", again: what };
      void sync.request(); // a 401 logs out
    }
    if (mine !== round.current) return;
    busy.current = false;
    setState((s) => ({ ...s, ...next, asked: { ...s.asked, ...next.asked }, busy: false, saying: next.messages ? null : s.saying }));
  }

  function reset() {
    round.current += 1;
    busy.current = false;
    setState(EMPTY);
  }

  return { ...state, say: (what) => void say(what), reset };
}
