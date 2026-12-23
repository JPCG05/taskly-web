import { defineConfig } from "vite";

// The second half of `npm run build`: the hero for the card in Claude and Duet, as one classic script with
// three and every class's scene inside, since a card can't load files. After the page's build, which empties the
// folder and lists the page's files for the service worker: this one isn't the page's, so it stays out of that list.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "../taskly/static/card",
    emptyOutDir: true,
    chunkSizeWarningLimit: 740, // 722 kB (200 kB gzipped): three, the six scenes and the lanterns
    lib: { entry: "src/card.ts", formats: ["iife"], name: "tasklyCard", fileName: () => "knight.js" },
  },
});
