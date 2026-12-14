import type { components } from "../api/schema";
type Schema = components["schemas"];
export type Catalog = Schema["Catalog"];
export type Country = Schema["Country"];
export type Row = Schema["SeriesRow"];
export type Pair = { reporter: Country; partner: Country; years: number[] };
export type Selection = {
  release_id: string;
  reporter: string;
  partners: string;
  selected: string;
  start: number;
  end: number;
  year: number;
};

export function pairs(catalog: Catalog) {
  return catalog.coverage.flatMap(({ reporter, partners, years }) =>
    years.length
      ? partners.map((partner) => ({ reporter, partner, years }))
      : [],
  );
}
export function sample(id: string, p: Pair): Selection {
  const end = p.years[p.years.length - 1];
  return {
    release_id: id,
    reporter: p.reporter.code,
    partners: p.partner.code,
    selected: p.partner.code,
    start: p.years[0],
    end,
    year: end,
  };
}
export function selection(catalog: Catalog, params: URLSearchParams) {
  const all = pairs(catalog);
  const first =
    all.find((p) => p.reporter.code === "DEU" && p.partner.code === "CHN") ??
    all[0];
  if (!first) return null;
  const defaults = sample(catalog.release.id, first);
  const reporter = params.get("reporter") ?? defaults.reporter;
  const selected =
    params.get("selected") ??
    params.get("partners")?.split(",")[0] ??
    defaults.selected;
  const partnerCodes = (params.get("partners") ?? selected).split(",").sort();
  const choices = all.filter((p) => p.reporter.code === reporter);
  const pair = choices.find((p) => p.partner.code === selected);
  if (
    !pair ||
    partnerCodes.length > 5 ||
    new Set(partnerCodes).size !== partnerCodes.length ||
    !partnerCodes.includes(selected) ||
    partnerCodes.some((c) => !choices.some((p) => p.partner.code === c))
  )
    return null;
  const start = Number(params.get("start") ?? pair.years[0]);
  const end = Number(params.get("end") ?? pair.years[pair.years.length - 1]);
  const year = Number(params.get("year") ?? end);
  if (
    start > end ||
    year < start ||
    year > end ||
    ![start, end, year].every((y) => pair.years.includes(y))
  )
    return null;
  return {
    pair,
    value: {
      release_id: catalog.release.id,
      reporter,
      partners: partnerCodes.join(","),
      selected,
      start,
      end,
      year,
    },
  };
}
export function link(s: Selection, path = "/explore") {
  const { release_id, reporter, partners, selected, start, end, year } = s;
  return `${path}?${new URLSearchParams({ release_id, reporter, partners, selected, start: String(start), end: String(end), year: String(year) })}`;
}
export function matches(list: Pair[], term: string) {
  const query = term.toLowerCase().trim();
  const direction = query.split(/\s+(?:imports?\s+)?from(?:\s+|$)/);
  const includes = (country: Country, part: string) =>
    `${country.name} ${country.code}`.toLowerCase().includes(part);
  return list.filter(({ reporter, partner }) => {
    if (direction.length > 1)
      return (
        direction.length === 2 &&
        includes(reporter, direction[0]) &&
        includes(partner, direction[1])
      );
    const label =
      `${reporter.name} ${reporter.code} imports from ${partner.name} ${partner.code}`.toLowerCase();
    let cursor = 0;
    return query.split(/\s+/).every((word) => {
      const pos = label.indexOf(word, cursor);
      cursor = pos + word.length;
      return pos >= 0;
    });
  });
}
export function share(row?: Row) {
  return row?.share_pct == null
    ? "—"
    : `${decimal.format(Number(row.share_pct))}%`;
}

const decimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
export function money(value: string | null) {
  if (value === null) return "—";
  const [dollars, cents] = value.split(".");
  return usd.format(BigInt(dollars)) + (cents === "00" ? "" : `.${cents}`);
}
export function change(row: Row) {
  if (row.delta_pp === null) return "—";
  const n = Number(row.delta_pp);
  return `${(n > 0 ? "+" : "") + decimal.format(n)} pp`;
}
export function detail(row: Row) {
  return row.reason?.replaceAll("_", " ") ?? "";
}
export type Action =
  | { type: "cell"; partner: string; year: number }
  | { type: "toggle"; partner: string }
  | { type: "supplier"; partner: string }
  | { type: "range"; field: "start" | "end"; year: number }
  | { type: "pair"; pair: Pair };

export function reduceSelection(s: Selection, a: Action): Selection {
  const codes = s.partners.split(",");
  switch (a.type) {
    case "cell":
      return codes.includes(a.partner) && a.year >= s.start && a.year <= s.end
        ? { ...s, selected: a.partner, year: a.year }
        : s;
    case "toggle": {
      const next = codes.includes(a.partner)
        ? codes.filter((c) => c !== a.partner)
        : [...codes, a.partner].sort();
      if (!next.length || next.length > 5) return s;
      return {
        ...s,
        partners: next.join(","),
        selected: next.includes(s.selected) ? s.selected : next[0],
      };
    }
    case "supplier":
      return {
        ...s,
        selected: a.partner,
        partners: codes.includes(a.partner) ? s.partners : a.partner,
      };
    case "range": {
      const start = a.field === "start" ? a.year : s.start;
      const end = a.field === "end" ? a.year : s.end;
      return start > end
        ? s
        : { ...s, start, end, year: Math.max(start, Math.min(end, s.year)) };
    }
    case "pair":
      if (a.pair.reporter.code !== s.reporter)
        return sample(s.release_id, a.pair);
      return reduceSelection(s, {
        type: "supplier",
        partner: a.pair.partner.code,
      });
  }
}
export function csvLink({
  release_id,
  reporter,
  partners,
  start,
  end,
}: Selection) {
  return `/api/v1/export.csv?${new URLSearchParams({ release_id, reporter, partners, start: String(start), end: String(end) })}`;
}
