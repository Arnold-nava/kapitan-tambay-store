import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const root = import.meta.dirname;

// Policy pages are separate HTML files, so each one must be a build input.
const policies = readdirSync(resolve(root, "policies"))
  .filter((file) => file.endsWith(".html"))
  .map((file) => resolve(root, "policies", file));

export default defineConfig({
  build: {
    rollupOptions: {
      input: [resolve(root, "index.html"), ...policies],
    },
  },
});
