import { spawn } from "node:child_process";

const port = process.env.ATLAS_API_PORT ?? "8000";
console.log("Stelline web app  http://127.0.0.1:5173/");
console.log(`Stelline API docs http://127.0.0.1:${port}/docs`);
const options = { stdio: "inherit" };
const api = spawn(".venv/bin/uvicorn", [
  "atlas.main:app", "--app-dir", "api", "--host", "127.0.0.1", "--port", port,
], options);
const web = spawn("node_modules/.bin/vite", ["--clearScreen", "false"], {
  ...options,
  cwd: "web",
  env: { ...process.env, ATLAS_API_PORT: port },
});

function stop(code) {
  if (process.exitCode !== undefined) return;
  process.exitCode = code;
  api.kill();
  web.kill();
}

for (const child of [api, web]) {
  child.once("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.once("exit", (code) => stop(code ?? 1));
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
