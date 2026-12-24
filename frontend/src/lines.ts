// The JSON on each line of an answer, as it comes: the server's events ("data: {…}") and Ollama's (bare). Only a
// newline ends a line. A line that isn't JSON is a SyntaxError.
export async function readLines(body: ReadableStream<Uint8Array>, on: (value: Record<string, unknown>) => void): Promise<void> {
  const reader = body.getReader(); // Safari can't go through a stream with for await
  const decoder = new TextDecoder();
  const take = (line: string) => {
    const json = line.replace(/^data:/, "").trim();
    if (json) on(JSON.parse(json));
  };
  let rest = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const lines = (rest + (done ? decoder.decode() : decoder.decode(value, { stream: true }))).split("\n");
      rest = lines.pop()!;
      lines.forEach(take);
      if (done) return take(rest);
    }
  } finally {
    void reader.cancel().catch(() => {}); // what's left when something above failed
  }
}
