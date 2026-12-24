// The chat window, from the header's sparkles: Claude on the person's own API key, about their own lists and Quest.
// Beside the page when wide (the page stays usable), over all of it on a phone. A change Claude wants to make shows
// as a card, in the server's words, and is made only after a yes. Without a key it opens on its settings.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Check, ChevronDown, Send, Settings, SquarePen, X } from "lucide-react";
import { ApiError } from "./api";
import { chatLines, chatStatus, chooseChat, isLong, MODELS, paragraphs, removeKey, saveKey, spentText, type ChatModel, type ChatStatus, type Pending } from "./chat";
import type { Chat } from "./useChat";
import { useWide } from "./useWide";

const STARTERS = ["Give me my morning brief", "Close my day with me", "Help me break a task into steps", "I'm stuck on something"];

export function ChatPanel({ chat, online, onClose }: { chat: Chat; online: boolean; onClose: () => void }) {
  const wide = useWide();
  const [status, setStatus] = useState<ChatStatus | null | "failed">(null);
  const [settings, setSettings] = useState(false);
  const box = useRef<HTMLElement>(null);

  async function load() {
    try {
      setStatus(await chatStatus());
    } catch {
      setStatus("failed");
    }
  }
  useEffect(() => void load(), [online]);

  // The focus comes in with the window and goes back to where it was.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);

  // Over the whole phone: Tab goes round inside it, as in a dialog. Wide, it goes on to the page.
  function keys(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "Escape" && !e.nativeEvent.isComposing) return onClose();
    if (e.key !== "Tab" || wide) return;
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea")]
      .filter((el) => !el.matches(":disabled"));
    const at = document.activeElement;
    const leaving = e.shiftKey ? at === stops[0] || at === e.currentTarget : at === stops.at(-1);
    if (!leaving) return;
    e.preventDefault();
    stops.at(e.shiftKey ? -1 : 0)?.focus();
  }

  const ready = status !== null && status !== "failed" && status.available;
  const setting = ready && (settings || status.hint === null);
  return (
    <section className="chat" role="dialog" aria-modal={!wide} aria-label="Chat" tabIndex={-1} ref={box}
             onKeyDown={keys}>
      <div className="chat-head">
        <h2>{setting ? "Chat settings" : "Game Master"}</h2>
        {ready && !setting && (
          <button type="button" className="round" aria-label="New chat" title="New chat" disabled={chat.messages.length === 0 && !chat.busy && !chat.error} onClick={chat.reset}>
            <SquarePen size={18} aria-hidden="true" />
          </button>
        )}
        {ready && status.hint !== null && (
          <button type="button" className="round" aria-label="Chat settings" title="Chat settings" aria-pressed={settings} onClick={() => {
            setSettings(!settings);
            void load(); // what it has cost by now
          }}>
            <Settings size={18} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="round" aria-label="Close the chat" onClick={onClose}><X size={20} aria-hidden="true" /></button>
      </div>
      {status === null && <p className="hint chat-body">Loading…</p>}
      {status === "failed" && <p className="error chat-body" role="alert">The chat needs a connection.</p>}
      {status !== null && status !== "failed" && !status.available && <p className="hint chat-body">The chat isn't set up on this server yet.</p>}
      {setting && <ChatSettings status={status} onChanged={load} onForget={chat.reset} onDone={() => setSettings(false)} />}
      {ready && !setting && <Conversation chat={chat} online={online} />}
    </section>
  );
}

export function Conversation({ chat, online }: { chat: Chat; online: boolean }) {
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const lines = chatLines(chat.messages, chat.asked);

  useEffect(() => {
    void end.current?.scrollIntoView({ block: "end" }); // newer browsers answer a promise, which isn't a cleanup
  }, [chat.messages, chat.saying, chat.pending, chat.error]);

  function submit(e?: FormEvent) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || chat.busy || !online) return;
    setDraft("");
    chat.say({ text });
  }

  return (
    <>
      <div className="chat-body chat-log" role="log" aria-busy={chat.busy}>
        {lines.length === 0 && !chat.saying && (
          <div className="chat-start">
            <p className="hint">I can see your own lists and your Quest. I ask before I change anything.</p>
            {STARTERS.map((text) => (
              <button key={text} type="button" className="action" disabled={chat.busy || !online} onClick={() => chat.say({ text })}>{text}</button>
            ))}
          </div>
        )}
        {lines.map((line) => line.who === "change" ? (
          <p key={line.key} className="chat-change">
            {line.done ? <Check size={14} aria-label="Done:" /> : <X size={14} aria-label="Not done:" />} {line.text}
          </p>
        ) : <Bubble key={line.key} who={line.who} text={line.text} />)}
        {chat.saying && <Bubble who="me" text={chat.saying} />}
        {chat.busy && <p className="chat-thinking hint" role="status">Thinking…</p>}
        {!chat.busy && chat.pending.length > 0 && <Changes key={chat.pending[0].id} pending={chat.pending} online={online} onAnswer={(approvals) => chat.say({ approvals })} />}
        {chat.error && (
          <div className="chat-error">
            <p className="error" role="alert">{chat.error}</p>
            {chat.again && <button type="button" className="action" disabled={!online} onClick={() => chat.again && chat.say(chat.again)}>Try again</button>}
          </div>
        )}
        {isLong(chat.messages) && <p className="hint">This chat is getting long, and each message sends all of it. A new one costs less.</p>}
        <div ref={end} />
      </div>
      <form className="chat-form" onSubmit={submit}>
        <textarea value={draft} rows={1} maxLength={4000} aria-label="Message" placeholder={online ? "Ask about your tasks" : "Needs a connection"} disabled={!online}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            submit();
          }} />
        <button type="submit" className="primary add" aria-label="Send" disabled={!online || chat.busy || !draft.trim()}><Send size={18} aria-hidden="true" /></button>
      </form>
    </>
  );
}

function Bubble({ who, text }: { who: "me" | "claude"; text: string }) {
  if (who === "me") return <p className="bubble mine">{text}</p>;
  return (
    <div className="bubble">
      {paragraphs(text).map((line, i) => (
        <p key={i} className={line.kind === "item" ? "bubble-item" : undefined}>
          {line.kind === "item" && <span aria-hidden={line.mark === "•"}>{line.mark}</span>}
          <span>{line.pieces.map((piece, j) => piece.bold ? <b key={j}>{piece.text}</b> : piece.text)}</span>
        </p>
      ))}
    </div>
  );
}

// What Claude wants to change: one yes or no, or with several a box for each.
export function Changes({ pending, online, onAnswer }: { pending: Pending[]; online: boolean; onAnswer: (approvals: Record<string, boolean>) => void }) {
  const [off, setOff] = useState<string[]>([]);
  const several = pending.length > 1;
  const answer = (yes: boolean) => onAnswer(Object.fromEntries(pending.map((p) => [p.id, yes && !off.includes(p.id)])));
  return (
    <div className="chat-changes" role="group" aria-label="Changes to approve">
      {pending.map((change) => {
        const words = (
          <span>
            <b>{change.title}</b>
            {change.details.map((detail, i) => <small key={i}>{detail}</small>)}
          </span>
        );
        return several ? (
          <label key={change.id}>
            <input type="checkbox" checked={!off.includes(change.id)}
                   onChange={(e) => setOff(e.target.checked ? off.filter((id) => id !== change.id) : [...off, change.id])} />
            {words}
          </label>
        ) : <div key={change.id}>{words}</div>;
      })}
      <div className="row">
        <button type="button" className="primary" disabled={!online || off.length === pending.length} onClick={() => answer(true)}>{several ? "Do these" : "Yes, do it"}</button>
        <button type="button" className="text" disabled={!online} onClick={() => answer(false)}>No</button>
      </div>
    </div>
  );
}

type SettingsProps = { status: ChatStatus; onChanged: () => Promise<void>; onForget: () => void; onDone: () => void };

export function ChatSettings({ status, onChanged, onForget, onDone }: SettingsProps) {
  const [key, setKey] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const asking = status.hint === null || replacing;

  async function act(request: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      await request();
      await onChanged();
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That needs a connection.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!(await act(() => saveKey(key)))) return;
    setKey("");
    setReplacing(false);
    onForget(); // another account can't go on with this one's conversation
    onDone();
  }

  return (
    <div className="chat-body chat-settings">
      {status.hint === null && <p>Chat with Claude about your tasks, using your own Claude API key.</p>}
      {asking ? (
        <form className="stack" onSubmit={(e) => void submit(e)}>
          <label>
            Claude API key
            <input type="password" value={key} autoComplete="off" spellCheck={false} placeholder="sk-ant-…" onChange={(e) => setKey(e.target.value)} />
          </label>
          <p className="hint">
            Make one at <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">platform.claude.com</a> and add a
            little credit there. Claude's Max, Ultra and Team plans include API credit you can claim; Free and Pro don't. The key is stored encrypted and never shown again.
          </p>
          <div className="row">
            <button type="submit" className="primary" disabled={busy || !key.trim()}>{busy ? "Checking…" : "Save key"}</button>
            {replacing && <button type="button" className="text" onClick={() => setReplacing(false)}>Cancel</button>}
          </div>
        </form>
      ) : confirming ? (
        <div className="row confirm">
          <span>Remove your key? The chat stops until you add one.</span>
          <button type="button" className="primary" disabled={busy} onClick={() => void act(removeKey).then((gone) => gone && onForget())}>Remove</button>
          <button type="button" className="text" onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      ) : (
        <div className="row">
          <span>Your key ends in <b>{status.hint}</b></span>
          <button type="button" className="text" onClick={() => setReplacing(true)}>Replace</button>
          <button type="button" className="text" onClick={() => setConfirming(true)}>Remove</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {status.hint !== null && (
        <>
          <p className="hint">{spentText(status.usage)}</p>
          <label className="stack">
            Model
            <span className="select">
              <select value={status.model} disabled={busy} onChange={(e) => void act(() => chooseChat({ model: e.target.value as ChatModel })).then((ok) => ok && onForget())}>
                {MODELS.map(({ model, label }) => <option key={model} value={model}>{label}</option>)}
              </select>
              <ChevronDown size={16} aria-hidden="true" />
            </span>
          </label>
          <fieldset disabled={busy}>
            <legend>Notes it may read</legend>
            {status.my_lists.map((list) => {
              const on = status.note_lists.includes(list.id);
              const next = on ? status.note_lists.filter((id) => id !== list.id) : [...status.note_lists, list.id];
              return (
                <label key={list.id}>
                  <input type="checkbox" checked={on} onChange={() => void act(() => chooseChat({ note_lists: next })).then((ok) => ok && on && onForget())} />
                  {list.name}
                </label>
              );
            })}
          </fieldset>
        </>
      )}
      <p className="hint">
        Sent to Anthropic when you chat: your messages, the tasks of the lists you own (titles, dates, steps), your Quest, and
        the notes of the lists ticked{status.hint === null ? " in these settings (none at first)" : ""}. Never lists other people share with you. Taskly doesn't keep the conversation.
      </p>
    </div>
  );
}
