// The chat (ChatPanel.tsx): what the server answers, and what the page shows of a conversation. The page holds the
// conversation, in memory only, and sends it whole and unedited each time (taskly/ai_chat.py says why); it's gone
// with the page, a new chat or logging out. A person's API key goes to the server once and never comes back.
import { api } from "./api";

export type KeyProvider = "claude" | "gemini" | "openai";
export type ProviderId = KeyProvider | "local"; // local: a model on this computer, in Ollama (localModel.ts)
export type Provider = {
  id: ProviderId;
  name: string;
  about: string; // under its name, where one is picked
  company: string; // who gets what is sent
  key?: { label: string; placeholder: string; url: string; site: string; hint: string };
  models: { model: string; label: string }[]; // the cheapest first, as in taskly/ai.py
};
export const PROVIDERS: Provider[] = [
  {
    id: "claude", name: "Claude", about: "Well under a cent a message with Haiku", company: "Anthropic",
    key: {
      label: "Claude API key", placeholder: "sk-ant-…", url: "https://platform.claude.com/settings/keys", site: "platform.claude.com",
      hint: "Add a little credit there. Claude's Max, Ultra and Team plans include API credit you can claim; Free and Pro don't.",
    },
    models: [
      { model: "claude-haiku-5-5", label: "Haiku: quick, costs very little" },
      { model: "claude-sonnet-5-6", label: "Sonnet: smarter, about 20 times the price" },
    ],
  },
  {
    id: "gemini", name: "Gemini", about: "Free up to a daily limit", company: "Google",
    key: {
      label: "Gemini API key", placeholder: "AIza…", url: "https://aistudio.google.com/apikey", site: "aistudio.google.com",
      hint: "It's free with no card, up to Google's limits. With a free key Google may use what you send, your tasks included, to improve its products, and people there may read it. With billing turned on it doesn't.",
    },
    models: [
      { model: "gemini-3.1-flash-lite", label: "Flash-Lite: the cheapest" },
      { model: "gemini-3.8-flash", label: "Flash: smarter, about 5 times the price" },
    ],
  },
  {
    id: "openai", name: "ChatGPT", about: "Well under a cent a message with Luna", company: "OpenAI",
    key: {
      label: "OpenAI API key", placeholder: "sk-…", url: "https://platform.openai.com/api-keys", site: "platform.openai.com",
      hint: "Add a little credit there. ChatGPT's Pro and Business plans include API credit you can claim; Free and Plus don't.",
    },
    models: [
      { model: "gpt-6-luna", label: "Luna: quick, costs very little" },
      { model: "gpt-6.1-terra", label: "Terra: smarter, about 10 times the price" },
    ],
  },
  { id: "local", name: "On this computer", about: "Your own model in Ollama: free and private, needs a strong computer", company: "", models: [] },
];
export const providerOf = (id: ProviderId) => PROVIDERS.find((p) => p.id === id)!;

export type ChatStatus = {
  available: boolean; // false: the server isn't set up for the chat
  provider: ProviderId | null; // the one chosen
  hint: string | null; // its key's last characters, "" for a model of your own; null: none chosen
  model: string;
  note_lists: string[]; // the lists whose notes may be sent to it
  saved: Partial<Record<ProviderId, string>>; // every AI set up, with its key's last characters
  my_lists: { id: string; name: string }[]; // the ones the person owns, all the chat sees
  usage: { today: number; limit: number; month_dollars: number };
};

type Block = { type: string; text?: string; id?: string; tool_use_id?: string; is_error?: boolean; [more: string]: unknown };
export type Message = { role: "user" | "assistant"; content: Block[] };
export type Pending = { id: string; title: string; details: string[] };
export type Reply = {
  messages: Message[];
  provider: ProviderId; // whose conversation it is: goes back with it
  pending: Pending[];
  error: string | null;
  ask: object | null; // what to ask the model on this computer; its answer goes back as Say's answer
};
export type Say = { text?: string; approvals?: Record<string, boolean>; answer?: object };

export const chatStatus = () => api<ChatStatus>("GET", "/api/ai");
export const saveKey = (provider: KeyProvider, key: string) => api("PUT", "/api/ai/key", { provider, key });
export const saveLocal = (model: string) => api("PUT", "/api/ai/local", { model });
export const removeKey = (provider: ProviderId) => api("DELETE", `/api/ai/key?provider=${provider}`);
export const chooseChat = (choice: { provider?: ProviderId; model?: string; note_lists?: string[] }) => api("PATCH", "/api/ai", choice);

const two = (n: number) => String(n).padStart(2, "0");

// What POST /api/ai/chat takes: the conversation, what is new, and when and where the person is.
export function chatBody(messages: Message[], provider: ProviderId | null, say: Say, now: Date, zone: string) {
  return {
    messages, ...(provider && { provider }), ...say, stream: true, zone,
    today: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`,
    time: `${two(now.getHours())}:${two(now.getMinutes())}`,
  };
}

export type Line = { key: string; who: "me" | "ai"; text: string } | { key: string; who: "change"; text: string; done: boolean };

// The conversation as the window shows it: what each side said, and each change the person was asked about with
// whether it was made. The rest (the AI reading the lists, the date sent along) stays out. asked: the changes' titles.
export function chatLines(messages: Message[], asked: Record<string, string>): Line[] {
  const lines: Line[] = [];
  messages.forEach((message, m) => message.content.forEach((block, b) => {
    const key = `${m}.${b}`;
    if (block.type === "text" && block.text && !block.text.startsWith("<now>")) {
      const before = lines.at(-1);
      // Gemini's text can come in parts that must go back apart (ai_providers.py): one bubble here.
      if (block.gemini && before?.who === "ai" && before.key.startsWith(`${m}.`)) before.text += block.text;
      else lines.push({ key, who: message.role === "user" ? "me" : "ai", text: block.text });
    } else if (block.type === "tool_result" && block.tool_use_id && asked[block.tool_use_id]) {
      lines.push({ key, who: "change", text: asked[block.tool_use_id], done: !block.is_error });
    }
  }));
  return lines;
}

export type Piece = { text: string; bold: boolean };
export type Paragraph = { kind: "text" | "item"; mark: string; pieces: Piece[] };

// The AI's text, line by line: "- " and "1. " as list items and **bold**, the little of Markdown it's asked to use.
// Everything else stays as text: no links (one could carry what it read to another site) and no pictures.
export function paragraphs(text: string): Paragraph[] {
  return text.split("\n").map((line) => line.trim()).filter((line) => line !== "" && line !== "---").map((line) => {
    const item = /^(?:([-*•])|(\d+[.)]))\s+(.*)$/.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    const words = item ? item[3] : heading ? `**${heading[1].replaceAll("**", "")}**` : line.replace(/^>\s*/, "");
    return { kind: item ? "item" : "text", mark: item?.[2] ?? "•", pieces: pieces(words) };
  });
}

function pieces(text: string): Piece[] {
  const parts = text.split("**");
  if (parts.length % 2 === 0) return [{ text, bold: false }]; // one is never closed
  return parts.map((part, i) => ({ text: part, bold: i % 2 === 1 })).filter((part) => part.text !== "");
}

// Each message sends the whole conversation, so a long one costs more every time; the server stops at 400,000.
export const isLong = (messages: Message[]) => JSON.stringify(messages).length > 200_000;

export function spentText({ today, limit, month_dollars }: ChatStatus["usage"], provider: ProviderId): string {
  if (provider === "local") return "A model on your own computer costs nothing and has no daily limit.";
  const dollars = month_dollars === 0 ? "Nothing" : month_dollars < 0.01 ? "Less than $0.01" : `About $${month_dollars.toFixed(2)}`;
  const free = provider === "gemini" && month_dollars > 0 ? " With a free Gemini key its part costs nothing." : "";
  return `${dollars} spent this month. ${today} of ${limit} messages today.${free}`;
}
