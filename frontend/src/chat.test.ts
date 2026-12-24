import { expect, test } from "vitest";
import { chatBody, chatLines, paragraphs, spentText, type Message } from "./chat";

const talk: Message[] = [
  { role: "user", content: [{ type: "text", text: "<now>Wed</now>" }, { type: "text", text: "Add eggs" }] },
  { role: "assistant", content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "tool_use", id: "r", name: "list_lists", input: {} }] },
  { role: "user", content: [{ type: "tool_result", tool_use_id: "r", content: "{}", is_error: false }] },
  { role: "assistant", content: [{ type: "text", text: "Sure." }, { type: "tool_use", id: "a", name: "add_tasks", input: {} }, { type: "tool_use", id: "b", name: "delete_task", input: {} }] },
  { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: "{}", is_error: false }, { type: "tool_result", tool_use_id: "b", content: "no", is_error: true }] },
];

test("the window shows what was said and what was changed, nothing else", () => {
  const lines = chatLines(talk, { a: "Add 1 task", b: "Delete Milk" }).map(({ key: _, ...line }) => line);
  expect(lines).toEqual([
    { who: "me", text: "Add eggs" },
    { who: "ai", text: "Sure." },
    { who: "change", text: "Add 1 task", done: true },
    { who: "change", text: "Delete Milk", done: false },
  ]);
});

test("the conversation is sent as it came, with this device's date and time", () => {
  const body = chatBody(talk, "gemini", { text: "Hi" }, new Date(2026, 0, 5, 7, 3), "Europe/Madrid");
  expect(body.messages).toBe(talk);
  expect(chatBody([], null, { text: "Hi" }, new Date(), "UTC")).not.toHaveProperty("provider");
  expect(body).toMatchObject({ provider: "gemini", text: "Hi", today: "2026-01-05", time: "07:03", zone: "Europe/Madrid" });
});

test("lists and bold are drawn, the rest stays text", () => {
  expect(paragraphs("## Today\n\n- **Eggs** first\n2. Then <b>milk</b> [x](https://a.b)")).toEqual([
    { kind: "text", mark: "•", pieces: [{ text: "Today", bold: true }] },
    { kind: "item", mark: "•", pieces: [{ text: "Eggs", bold: true }, { text: " first", bold: false }] },
    { kind: "item", mark: "2.", pieces: [{ text: "Then <b>milk</b> [x](https://a.b)", bold: false }] },
  ]);
  expect(paragraphs("a ** b")[0].pieces).toEqual([{ text: "a ** b", bold: false }]);
});

test("what it cost, in words", () => {
  const usage = { today: 3, limit: 100 };
  expect(spentText({ ...usage, month_dollars: 0 }, "claude")).toBe("Nothing spent this month. 3 of 100 messages today.");
  expect(spentText({ ...usage, month_dollars: 0.004 }, "claude")).toMatch(/^Less than \$0.01/);
  expect(spentText({ ...usage, month_dollars: 1.239 }, "claude")).toMatch(/^About \$1.24/);
  expect(spentText({ ...usage, month_dollars: 0.02 }, "gemini")).toMatch(/free Gemini key/);
  expect(spentText({ ...usage, month_dollars: 0.02 }, "local")).not.toMatch(/\$/);
});

test("Gemini's parts of one text are one bubble", () => {
  const part = (text: string) => ({ type: "text", text, gemini: { text } });
  expect(chatLines([{ role: "assistant", content: [part("Hel"), part("lo")] }], {})).toEqual([{ key: "0.0", who: "ai", text: "Hello" }]);
  expect(chatLines([{ role: "assistant", content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] }], {})).toHaveLength(2);
});
