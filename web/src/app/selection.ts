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
  return row?.share_pct == null ? "—" : `${Number(row.share_pct).toFixed(1)}%`;
}
