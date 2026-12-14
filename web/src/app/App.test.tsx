// @vitest-environment jsdom
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { App } from "./App";

test("the shell identifies ATLAS and labels synthetic data", () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  flushSync(() => root.render(<App />));
  expect(container.querySelector("main h1")?.textContent).toBe("ATLAS");
  expect(container.querySelector("header")?.textContent).toBe("Synthetic data only");
  root.unmount();
});
