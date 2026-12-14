import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

// npm run icons: makes the PNG icons and favicon in public/ from icon.svg. Run it when the icon changes.
// The maskable and Apple icons pad the tile and fill the padding: in the tile's own blue, so the
// launcher's circle or squircle crops to one blue shape instead of a tile in a white ring.
const tileBlue = "#398fc9";
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { fit: "contain", background: tileBlue } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { fit: "contain", background: tileBlue } },
  },
  images: ["public/icon.svg"],
});
