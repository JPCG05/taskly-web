// The chat window, from the header's sparkles: Claude, Gemini or ChatGPT on the person's own API key,
// or a model on their computer, about their own lists and Quest.
// Beside the page when wide (the page stays usable), or large in the middle of it; over all of it on a phone. A change it wants to make shows
// as a card, in the server's words, and is made only after a yes. With no AI chosen it opens on its settings.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";
import { Check, ChevronDown, Maximize2, Minimize2, Send, Settings, SquarePen, X } from "lucide-react";
import { ApiError } from "./api";
import { chatLines, chatStatus, chooseChat, isLong, paragraphs, providerOf, PROVIDERS, removeKey, saveKey, saveLocal, spentText, type ChatStatus, type KeyProvider, type Pending, type Provider, type ProviderId } from "./chat";
import { checkLocalModel, LocalError, localModels } from "./localModel";
import { resize } from "./motion";
import { savedLargeChat, saveLargeChat } from "./screen";
import { tidy } from "./typing";
import type { Chat, Live } from "./useChat";
import { useWide } from "./useWide";

const STARTERS = ["Give me my morning brief", "Close my day with me", "Help me break a task into steps", "I'm stuck on something"];

export function ChatPanel({ chat, online, onClose }: { chat: Chat; online: boolean; onClose: () => void }) {
  const wide = useWide();
  const [status, setStatus] = useState<ChatStatus | null | "failed">(null);
  const [settings, setSettings] = useState(false);
  const [wantsLarge, setWantsLarge] = useState(savedLargeChat);
  const large = wide && wantsLarge;
  const box = useRef<HTMLElement>(null);

  function setLarge(on: boolean) {
    saveLargeChat(on);
    resize(box.current, () => setWantsLarge(on));
  }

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

  // Over the whole phone, or large: Tab goes round inside it, as in a dialog. Small, it goes on to the page.
  function keys(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "Escape" && !e.nativeEvent.isComposing) return large ? setLarge(false) : onClose();
    if (e.key !== "Tab" || (wide && !large)) return;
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
    <>
      {large && <div className="chat-veil" onClick={() => setLarge(false)} />}
      <section className={large ? "chat large" : "chat"} role="dialog" aria-modal={!wide || large} aria-label="Chat" tabIndex={-1} ref={box}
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
          {wide && (
            <button type="button" className="round" aria-label={large ? "Make the chat smaller" : "Make the chat larger"} title={large ? "Smaller" : "Larger"} onClick={() => setLarge(!large)}>
              {large ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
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
    </>
  );
}

export function Conversation({ chat, online }: { chat: Chat; online: boolean }) {
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true); // else they've scrolled up to read, and the words that come don't pull them down
  const lines = chatLines(chat.messages, chat.asked);

  function follow() {
    if (log.current && atEnd.current) log.current.scrollTop = log.current.scrollHeight;
  }
  useLayoutEffect(() => {
    if (chat.saying) atEnd.current = true;
    follow();
  }, [chat.messages, chat.saying, chat.pending, chat.error, chat.busy]);

  function submit(e?: FormEvent) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || chat.busy || !online) return;
    setDraft("");
    chat.say({ text });
  }

  return (
    <>
      <div className="chat-body chat-log" role="log" aria-busy={chat.busy} ref={log} onScroll={(e) => {
        const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
        atEnd.current = scrollHeight - scrollTop - clientHeight < 40;
      }}>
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
        {chat.busy && <Writing live={chat.live} onMore={follow} />}
        {!chat.busy && chat.pending.length > 0 && <Changes key={chat.pending[0].id} pending={chat.pending} online={online} onAnswer={(approvals) => chat.say({ approvals })} />}
        {chat.error && (
          <div className="chat-error">
            <p className="error" role="alert">{chat.error}</p>
            {chat.again && <button type="button" className="action" disabled={!online} onClick={() => chat.again && chat.say(chat.again)}>Try again</button>}
          </div>
        )}
        {isLong(chat.messages) && <p className="hint">This chat is getting long, and each message sends all of it. A new one costs less.</p>}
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

// The answer as it's written.
function Writing({ live, onMore }: { live: Live; onMore: () => void }) {
  const { bubbles, writing } = useSyncExternalStore(live.subscribe, live.get, live.get);
  useLayoutEffect(onMore, [bubbles, writing]);
  return (
    <>
      {bubbles.map((text, i) => <Bubble key={i} who="ai" text={i === bubbles.length - 1 ? tidy(text) : text} />)}
      {!writing && <p className="chat-thinking hint" role="status">Thinking…</p>}
    </>
  );
}

function Bubble({ who, text }: { who: "me" | "ai"; text: string }) {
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

// What the AI wants to change: one yes or no, or with several a box for each.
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
  const [picked, setPicked] = useState<ProviderId | null>(status.provider); // the one shown: chosen, or being set up
  const [replacing, setReplacing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const about = picked && providerOf(picked);
  const chosen = picked !== null && picked === status.provider;

  async function act(request: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      await request();
      await onChanged();
      return true;
    } catch (e) {
      setError(e instanceof ApiError || e instanceof LocalError ? e.message : "That needs a connection.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  // One set up before is chosen at once; the others ask for a key, or for a model, first. Another AI can't go on
  // with this one's conversation, nor another account of the same one.
  async function pick(id: ProviderId) {
    const before = picked;
    setPicked(id);
    setReplacing(false);
    setConfirming(false);
    setError("");
    if (id === status.provider || status.saved[id] === undefined) return;
    if (await act(() => chooseChat({ provider: id }))) onForget();
    else setPicked(before);
  }

  async function setUp(request: () => Promise<unknown>) {
    if (!(await act(request))) return;
    setReplacing(false);
    onForget();
    onDone();
  }

  return (
    <div className="chat-body chat-settings">
      <fieldset className="chat-providers" disabled={busy}>
        <legend>Chat with</legend>
        {PROVIDERS.map(({ id, name, about }) => (
          <label key={id}>
            <input type="radio" name="chat-provider" checked={picked === id} onChange={() => void pick(id)} />
            <span>{name}{status.saved[id] !== undefined && <Check size={14} aria-label="(set up)" />}<small>{about}</small></span>
          </label>
        ))}
      </fieldset>
      {about && !(busy && !chosen && status.saved[about.id] !== undefined) && (!chosen || replacing ? (
        about.key
          ? <KeyForm key={about.id} provider={about} busy={busy} onSave={(key) => void setUp(() => saveKey(about.id as KeyProvider, key))} onCancel={replacing ? () => setReplacing(false) : undefined} />
          : <LocalForm busy={busy} act={act} onSave={(model) => void setUp(() => checkLocalModel(model).then(() => saveLocal(model)))} onCancel={replacing ? () => setReplacing(false) : undefined} />
      ) : confirming ? (
        <div className="row confirm">
          <span>{about.key ? `Remove your ${about.key.label}?` : "Stop using this model?"} The chat stops until you choose an AI.</span>
          <button type="button" className="primary" disabled={busy} onClick={() => void act(() => removeKey(about.id)).then((gone) => {
            if (!gone) return;
            onForget();
            setPicked(null);
            setConfirming(false);
          })}>Remove</button>
          <button type="button" className="text" onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      ) : (
        <div className="row">
          {about.key ? <span>Your key ends in <b>{status.hint}</b></span> : <span>Your model is <b>{status.model}</b></span>}
          <button type="button" className="text" onClick={() => setReplacing(true)}>{about.key ? "Replace" : "Change"}</button>
          <button type="button" className="text" onClick={() => setConfirming(true)}>Remove</button>
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      {chosen && about && (
        <>
          <p className="hint">{spentText(status.usage, about.id)}</p>
          {about.models.length > 0 && (
            <label className="stack">
              Model
              <span className="select">
                <select value={status.model} disabled={busy} onChange={(e) => void act(() => chooseChat({ provider: about.id, model: e.target.value })).then((ok) => ok && onForget())}>
                  {about.models.map(({ model, label }) => <option key={model} value={model}>{label}</option>)}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </span>
            </label>
          )}
          <fieldset disabled={busy}>
            <legend>Notes it may read</legend>
            {status.my_lists.map((list) => {
              const on = status.note_lists.includes(list.id);
              const next = on ? status.note_lists.filter((id) => id !== list.id) : [...status.note_lists, list.id];
              return (
                <label key={list.id}>
                  <input type="checkbox" checked={on} onChange={() => void act(() => chooseChat({ provider: about.id, note_lists: next })).then((ok) => ok && on && onForget())} />
                  {list.name}
                </label>
              );
            })}
          </fieldset>
        </>
      )}
      {about && (
        <p className="hint">
          {about.company ? `Sent to ${about.company} when you chat` : "Your model gets, through Taskly's server and this page"}: your messages, the tasks of the lists you own (titles, dates, steps), your Quest, and
          the notes of the lists ticked{chosen ? "" : " in these settings (none at first)"}. Never lists other people share with you.{" "}
          {about.company ? "" : "No AI company gets any of it. "}Taskly doesn't keep the conversation.
        </p>
      )}
    </div>
  );
}

function KeyForm({ provider, busy, onSave, onCancel }: { provider: Provider; busy: boolean; onSave: (key: string) => void; onCancel?: () => void }) {
  const [key, setKey] = useState("");
  const about = provider.key!;
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      onSave(key);
    }}>
      <label>
        {about.label}
        <input type="password" value={key} autoComplete="off" spellCheck={false} placeholder={about.placeholder} onChange={(e) => setKey(e.target.value)} />
      </label>
      <p className="hint">Make one at <a href={about.url} target="_blank" rel="noreferrer">{about.site}</a>. {about.hint} Taskly stores the key encrypted and never shows it again.</p>
      <div className="row">
        <button type="submit" className="primary" disabled={busy || !key.trim()}>{busy ? "Checking…" : "Save key"}</button>
        {onCancel && <button type="button" className="text" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

// Finds the models in this computer's Ollama. Looking is a press, since the browser then asks to reach the computer.
function LocalForm({ busy, act, onSave, onCancel }: { busy: boolean; act: (request: () => Promise<unknown>) => Promise<boolean>; onSave: (model: string) => void; onCancel?: () => void }) {
  const [models, setModels] = useState<string[] | null>(null);
  const [model, setModel] = useState("");
  const origin = window.location.origin;
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      onSave(model);
    }}>
      <ol className="hint chat-steps">
        <li>Install <a href="https://ollama.com/download" target="_blank" rel="noreferrer">Ollama</a> on this computer.</li>
        <li>Get a model that can use tools. In a terminal: <code>ollama pull qwen3:8b</code> (about 5 GB; best with 12 GB of graphics memory or more).</li>
        <li>
          Let this site use it, then quit Ollama and start it again.
          <br />Windows: <code>setx OLLAMA_ORIGINS {origin}</code>
          <br />Mac: <code>launchctl setenv OLLAMA_ORIGINS {origin}</code>
        </li>
        <li>Find it here, and say yes if your browser asks about your local network or this device.</li>
      </ol>
      {models !== null && models.length === 0 && <p className="error" role="alert">Ollama is running but has no models yet. Do step 2, then look again.</p>}
      {models !== null && models.length > 0 && (
        <label>
          Model
          <span className="select">
            <select value={model} disabled={busy} onChange={(e) => setModel(e.target.value)}>
              {models.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </span>
        </label>
      )}
      <p className="hint">It works in Chrome, Edge or Firefox on this computer only. On your phone, choose another AI.</p>
      <div className="row">
        {model && <button type="submit" className="primary" disabled={busy}>Use this model</button>}
        <button type="button" className={model ? "text" : "primary"} disabled={busy} onClick={() => void act(async () => {
          const found = await localModels();
          setModels(found);
          setModel(found[0] ?? "");
        })}>{busy ? "Looking…" : model ? "Look again" : "Find my models"}</button>
        {onCancel && <button type="button" className="text" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
