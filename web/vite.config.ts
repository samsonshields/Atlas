import { mesh } from "./mesh.ts";
import { defineConfig } from "vite";

const port = process.env.ATLAS_API_PORT ?? "8000";

export default defineConfig({
  plugins: [
    {
      name: "stelline-mesh",
      resolveId(id) {
        if (id === "virtual:stelline-mesh") return "\0stelline-mesh";
      },
      load(id) {
        if (id === "\0stelline-mesh") return mesh();
      },
    },
  ],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/api": `http://127.0.0.1:${port}` },
  },
});
