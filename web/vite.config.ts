import { mesh } from "./mesh.ts";
import { defineConfig } from "vite";

const port = process.env.ATLAS_API_PORT ?? "8000";

export default defineConfig({
  plugins: [
    {
      name: "atlas-mesh",
      resolveId(id) {
        if (id === "virtual:atlas-mesh") return "\0atlas-mesh";
      },
      load(id) {
        if (id === "\0atlas-mesh") return mesh();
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
