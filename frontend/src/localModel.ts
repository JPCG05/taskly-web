// A model on the person's own computer, in Ollama (ollama.com). Taskly's server can't reach it, so the page does: the
// server writes the request (ai_providers.local_request), this sends it, and the answer goes back to the server. Only
// this computer's own address is ever asked, never another machine. Ollama answers a web page only once its
// OLLAMA_ORIGINS names the site, and Chrome asks the person first (Local Network Access).
export const OLLAMA = "http://127.0.0.1:11434"; // not "localhost": it can mean ::1, where Ollama doesn't listen
const LOOK_MS = 60_000; // long enough to answer the browser's question
const ANSWER_MS = 600_000; // a slow computer thinks for minutes

export class LocalError extends Error {}

async function ollama(path: string, body: object | undefined, limit: AbortSignal): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(OLLAMA + path, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), headers: body && { "Content-Type": "application/json" }, signal: limit });
  } catch (e) {
    if (e instanceof DOMException && e.name === "TimeoutError") throw new LocalError("Your model took too long. Try again, or use a smaller one.");
    if (limit.aborted) throw e;
    throw new LocalError("Can't reach Ollama on this computer. Check that it's running, that it allows this site, and that your browser may reach your local network.");
  }
  if (response.status === 403) throw new LocalError("Ollama is running but doesn't allow this site yet. Set OLLAMA_ORIGINS and start it again.");
  const answer = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (response.ok && answer && typeof answer === "object") return answer;
  if (response.status === 404) throw new LocalError("Ollama doesn't have that model any more. Pick another in the chat's settings.");
  const why = String(answer?.error ?? "");
  if (why.includes("does not support tools")) throw new LocalError(NO_TOOLS);
  throw new LocalError(why.includes("memory") ? "This computer hasn't enough free memory for that model. Try a smaller one." : "Ollama couldn't answer that. Try again.");
}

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

// The parts of the answer the server reads.
export async function askLocal(request: object, stop: AbortSignal): Promise<object> {
  const { message, done_reason, prompt_eval_count, eval_count } = await ollama("/api/chat", request, AbortSignal.any([stop, AbortSignal.timeout(ANSWER_MS)]));
  return { message, done_reason, prompt_eval_count, eval_count };
}
