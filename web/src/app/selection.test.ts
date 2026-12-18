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
test("metric labels preserve the server's display strings and gaps", () => {
  const row: Row = {
    year: 2014,
    reporter: "DEU",
    partner: "CHN",
    partner_usd: "0.00",
    world_usd: "100.00",
    share_pct: "0.000000",
    delta_pp: "-1.150000",
    share_pct_display: "0.0",
    delta_pp_display: "-1.2",
    reason: null,
    partner_ref: "a",
    world_ref: "b",
  };
  expect(share(row)).toBe("0.0%");
  expect(change(row)).toBe("-1.2 pp");
  expect(share({ ...row, share_pct: null, share_pct_display: null })).toBe("—");
  const nearTie = {
    ...row,
    share_pct: "8.250000",
    share_pct_display: "8.2",
    delta_pp: "4.250000",
    delta_pp_display: "4.2",
  };
  expect(share(nearTie)).toBe("8.2%");
  expect(change(nearTie)).toBe("+4.2 pp");
  expect(change({ ...row, delta_pp_display: "1.0" })).toBe("+1.0 pp");
  expect(change({ ...row, delta_pp_display: "0.0" })).toBe("0.0 pp");
});

test("money groups digits without changing the supplied cents", () => {
  expect(money(null)).toBe("—");
  expect(money("0.01")).toBe("$0.01");
  expect(money("1000.00")).toBe("$1,000");
  expect(money("1234567890123456789012.10")).toBe(
    "$1,234,567,890,123,456,789,012.10",
  );
  expect(money("9007199254740993.25")).toBe("$9,007,199,254,740,993.25");
});
