// @vitest-environment jsdom
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { App } from "./App";
import { matches } from "./selection";

test("the shell identifies Stelline and labels synthetic data", () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  flushSync(() => root.render(<App />));
  expect(container.querySelector(".brand")?.textContent).toBe("Stelline");
  expect(container.querySelector("main h1")?.textContent).toBe(
    "Explore how countries trade.",
  );
  expect(container.querySelector(".mode")?.textContent).toBe(
    "Sample data · Synthetic",
  );
  root.unmount();
});

test("search preserves the reported direction of imports", () => {
  const pairs = [
    {
      reporter: { name: "Germany", code: "DEU", lat: 51, lon: 10 },
      partner: { name: "China", code: "CHN", lat: 36, lon: 104 },
      years: [2023],
    },
  ];
  for (const q of [
    "china",
    "CHN",
    "Germany imports from China",
    "deu from chn",
  ])
    expect(matches(pairs, q)).toEqual(pairs);
  for (const q of ["China imports from Germany", "CHN DEU", "China from"])
    expect(matches(pairs, q)).toEqual([]);
});
