// A model on the person's own computer, in Ollama (ollama.com). Taskly's server can't reach it, so the page does: the
// server writes the request (ai_providers.local_request), this sends it, and the answer goes back to the server. Only
// this computer's own address is ever asked, never another machine. Ollama answers a web page only once its
// OLLAMA_ORIGINS names the site, and Chrome asks the person first (Local Network Access).
import { readLines } from "./lines";

export const OLLAMA = "http://127.0.0.1:11434"; // not "localhost": it can mean ::1, where Ollama doesn't listen
const LOOK_MS = 60_000; // long enough to answer the browser's question
const ANSWER_MS = 600_000; // a slow computer thinks for minutes

export class LocalError extends Error {}

async function ollama(path: string, body: object | undefined, limit: AbortSignal): Promise<Record<string, unknown>> {
  const answer = await ask(path, body, limit).then((response) => response.json()).catch((e) => {
    if (e instanceof SyntaxError) return null;
    throw e;
  });
  if (answer && typeof answer === "object") return answer;
  throw new LocalError(FAILED);
}

// The answer, once it's known to be a good one.
async function ask(path: string, body: object | undefined, limit: AbortSignal): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(OLLAMA + path, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), headers: body && { "Content-Type": "application/json" }, signal: limit });
  } catch (e) {
    if (tooLong(e)) throw new LocalError(TOO_LONG);
    if (limit.aborted) throw e;
    throw new LocalError("Can't reach Ollama on this computer. Check that it's running, that it allows this site, and that your browser may reach your local network.");
  }
  if (response.status === 403) throw new LocalError("Ollama is running but doesn't allow this site yet. Set OLLAMA_ORIGINS and start it again.");
  if (response.ok) return response;
  if (response.status === 404) throw new LocalError("Ollama doesn't have that model any more. Pick another in the chat's settings.");
  throw wrong(await response.json().then((answer) => answer?.error, () => ""));
}

function wrong(error: unknown): LocalError {
  const why = String(error);
  if (why.includes("does not support tools")) return new LocalError(NO_TOOLS);
  return new LocalError(why.includes("memory") ? "This computer hasn't enough free memory for that model. Try a smaller one." : FAILED);
}

const tooLong = (e: unknown) => e instanceof DOMException && e.name === "TimeoutError";
const TOO_LONG = "Your model took too long. Try again, or use a smaller one.";
const FAILED = "Ollama couldn't answer that. Try again.";

const NO_TOOLS = "That model can't use tools, so it couldn't see your tasks. Pick one marked \"tools\" on ollama.com.";

// The names of the models there.
export async function localModels(): Promise<string[]> {
  const { models } = await ollama("/api/tags", undefined, AbortSignal.timeout(LOOK_MS));
  return (Array.isArray(models) ? models : []).map((m) => m?.name).filter((name) => typeof name === "string").sort();
}

// Refuses a model that can't use tools, when Ollama says what it can do.
export async function checkLocalModel(model: string): Promise<void> {
  const { capabilities } = await ollama("/api/show", { model }, AbortSignal.timeout(LOOK_MS));
  if (Array.isArray(capabilities) && !capabilities.includes("tools")) throw new LocalError(NO_TOOLS);
}

// Asks for the answer as it's written: hear gets each piece of its text. What comes back is the whole of it, in the
// parts the server reads.
export async function askLocal(request: object, stop: AbortSignal, hear: (text: string) => void = () => {}): Promise<object> {
  const response = await ask("/api/chat", { ...request, stream: true }, AbortSignal.any([stop, AbortSignal.timeout(ANSWER_MS)]));
  const message = { content: "", thinking: "", tool_calls: [] as unknown[] };
  let end: Record<string, unknown> | undefined;
  try {
    await readLines(response.body!, (piece) => {
      if (piece.error) throw wrong(piece.error);
      const { content, thinking, tool_calls } = (piece.message ?? {}) as Record<string, unknown>;
      if (typeof thinking === "string") message.thinking += thinking;
      if (Array.isArray(tool_calls)) message.tool_calls.push(...tool_calls);
      if (typeof content === "string" && content) {
        message.content += content;
        hear(content);
      }
      if (piece.done) end = piece;
    });
  } catch (e) {
    if (e instanceof LocalError || stop.aborted) throw e;
    throw new LocalError(tooLong(e) ? TOO_LONG : FAILED);
  }
  if (!end) throw new LocalError(FAILED); // Ollama was stopped, say
  return { message, done_reason: end.done_reason, prompt_eval_count: end.prompt_eval_count, eval_count: end.eval_count };
}
