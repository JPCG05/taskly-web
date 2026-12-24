// The chat (ChatPanel.tsx): what the server answers, and what the page shows of a conversation. The page holds the
// conversation, in memory only, and sends it whole and unedited each time (taskly/ai_chat.py says why); it's gone
// with the page, a new chat or logging out. The person's Claude API key goes to the server once and never comes back.
import { api } from "./api";

export type ChatModel = "claude-haiku-5-5" | "claude-sonnet-5-6";
export const MODELS: { model: ChatModel; label: string }[] = [
  { model: "claude-haiku-5-5", label: "Haiku: quick, costs very little" },
  { model: "claude-sonnet-5-6", label: "Sonnet: smarter, about 20 times the price" },
];

export type ChatStatus = {
  available: boolean; // false: the server isn't set up for the chat
  hint: string | null; // the saved key's last characters; null: no key yet
  model: ChatModel;
  note_lists: string[]; // the lists whose notes may be sent
  my_lists: { id: string; name: string }[]; // the ones the person owns, all the chat sees
  usage: { today: number; limit: number; month_dollars: number };
};

type Block = { type: string; text?: string; id?: string; tool_use_id?: string; is_error?: boolean; [more: string]: unknown };
export type Message = { role: "user" | "assistant"; content: Block[] };
export type Pending = { id: string; title: string; details: string[] };
export type Reply = { messages: Message[]; pending: Pending[]; error: string | null };
export type Say = { text?: string; approvals?: Record<string, boolean> };

export const chatStatus = () => api<ChatStatus>("GET", "/api/ai");
export const saveKey = (key: string) => api("PUT", "/api/ai/key", { key });
export const removeKey = () => api("DELETE", "/api/ai/key");
export const chooseChat = (choice: { model?: ChatModel; note_lists?: string[] }) => api("PATCH", "/api/ai", choice);

const two = (n: number) => String(n).padStart(2, "0");

// What POST /api/ai/chat takes: the conversation, what is new, and when and where the person is.
export function chatBody(messages: Message[], say: Say, now: Date, zone: string) {
  return {
    messages, ...say, zone,
    today: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`,
    time: `${two(now.getHours())}:${two(now.getMinutes())}`,
  };
}

export type Line = { key: string; who: "me" | "claude"; text: string } | { key: string; who: "change"; text: string; done: boolean };

// The conversation as the window shows it: what each side said, and each change the person was asked about with
// whether it was made. The rest (Claude reading the lists, the date sent along) stays out. asked: the changes' titles.
export function chatLines(messages: Message[], asked: Record<string, string>): Line[] {
  const lines: Line[] = [];
  messages.forEach((message, m) => message.content.forEach((block, b) => {
    const key = `${m}.${b}`;
    if (block.type === "text" && block.text && !block.text.startsWith("<now>")) {
      lines.push({ key, who: message.role === "user" ? "me" : "claude", text: block.text });
    } else if (block.type === "tool_result" && block.tool_use_id && asked[block.tool_use_id]) {
      lines.push({ key, who: "change", text: asked[block.tool_use_id], done: !block.is_error });
    }
  }));
  return lines;
}

export type Piece = { text: string; bold: boolean };
export type Paragraph = { kind: "text" | "item"; mark: string; pieces: Piece[] };

// Claude's text, line by line: "- " and "1. " as list items and **bold**, the little of Markdown it's asked to use.
// Everything else stays as text: no links (one could carry what Claude read to another site) and no pictures.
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

export function spentText({ today, limit, month_dollars }: ChatStatus["usage"]): string {
  const dollars = month_dollars === 0 ? "Nothing" : month_dollars < 0.01 ? "Less than $0.01" : `About $${month_dollars.toFixed(2)}`;
  return `${dollars} spent this month. ${today} of ${limit} messages today.`;
}
