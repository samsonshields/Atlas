import { expect, test } from "vitest";
import {
  change,
  csvLink,
  link,
  money,
  reduceSelection,
  share,
  type Selection,
  type Row,
} from "./selection";

const selected: Selection = {
  release_id: "pinned v1",
  reporter: "DEU",
  partners: "CHN,FRA",
  selected: "FRA",
  start: 2010,
  end: 2023,
  year: 2018,
};
test("switching reporter clears previous suppliers and uses the supported years", () => {
  const next = reduceSelection(selected, {
    type: "pair",
    pair: {
      reporter: { code: "FRA", name: "France", lat: 46, lon: 2 },
      partner: { code: "DEU", name: "Germany", lat: 51, lon: 10 },
      years: [2021, 2022],
    },
  });
  expect(next).toEqual({
    release_id: selected.release_id,
    reporter: "FRA",
    partners: "DEU",
    selected: "DEU",
    start: 2021,
    end: 2022,
    year: 2022,
  });
});
test("toggling a selected supplier preserves a valid selection and at most five partners", () => {
  const next = reduceSelection(selected, { type: "toggle", partner: "FRA" });
  expect(next.selected).toBe("CHN");
  expect(reduceSelection(next, { type: "toggle", partner: "CHN" })).toBe(next);
  const full = { ...selected, partners: "CHN,FRA,NLD,POL,USA" };
  expect(reduceSelection(full, { type: "toggle", partner: "ITA" })).toBe(full);
  expect(
    reduceSelection(next, { type: "cell", partner: "FRA", year: 2014 }),
  ).toBe(next);
});
test("changing the range clamps the cursor and pins identical CSV filters", () => {
  const next = reduceSelection(selected, {
    type: "range",
    field: "end",
    year: 2014,
  });
  expect(next.year).toBe(2014);
  expect(link(next, "/brief")).toBe(
    "/brief?release_id=pinned+v1&reporter=DEU&partners=CHN%2CFRA&selected=FRA&start=2010&end=2014&year=2014",
  );
  expect(csvLink(next)).toBe(
    "/api/v1/export.csv?release_id=pinned+v1&reporter=DEU&partners=CHN%2CFRA&start=2010&end=2014",
  );
});
test("exact money, gaps and half-up display", () => {
  const row: Row = {
    year: 2014,
    reporter: "DEU",
    partner: "CHN",
    partner_usd: "0.00",
    world_usd: "100.00",
    share_pct: "0.000000",
    delta_pp: "-1.150000",
    reason: null,
    partner_ref: "a",
    world_ref: "b",
  };
  expect(share(row)).toBe("0.0%");
  expect(change(row)).toBe("-1.2 pp");
  expect(share({ ...row, share_pct: null })).toBe("—");
  expect(money(null)).toBe("—");
  expect(money("9007199254740993.25")).toBe("$9,007,199,254,740,993.25");
});
