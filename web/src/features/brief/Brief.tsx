import { share, money, detail, type Row, type Pair } from "../../app/selection";

export function Brief({
  pair,
  base,
  row,
}: {
  pair: Pair;
  base: Row;
  row: Row;
}) {
  const { name: supplier } = pair.partner;
  const { name: reporter } = pair.reporter;
  const delta = row.delta_pp === null ? null : Number(row.delta_pp);
  const amount =
    delta === null
      ? null
      : Math.abs(delta).toLocaleString("en-US", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        });
  return (
    <section className="brief-text">
      {row.share_pct === null ? (
        <p>
          There is no share estimate for {row.year} ({detail(row)}). The missing
          value is not treated as zero.
        </p>
      ) : (
        <p>
          In {row.year}, {reporter} imported{" "}
          <strong>{money(row.partner_usd)}</strong> in goods from {supplier}.
          That was <strong>{share(row)}</strong> of its {money(row.world_usd)}{" "}
          in goods imports from all suppliers.
        </p>
      )}
      {row.year !== base.year &&
        (delta === null ? (
          <p>
            The change from {base.year} to {row.year} cannot be calculated
            because the share for{" "}
            {base.share_pct === null ? base.year : row.year} is unavailable.
          </p>
        ) : (
          <p>
            {delta === 0
              ? `The supplier’s share was ${share(row)} in both ${base.year} and ${row.year}.`
              : `The supplier’s share ${delta > 0 ? "rose" : "fell"} from ${share(base)} in ${base.year} to ${share(row)} in ${row.year}, a change of ${amount} percentage ${amount === "1.0" ? "point" : "points"}.`}
          </p>
        ))}
      <p>Import share alone cannot establish dependence, risk or causation.</p>
    </section>
  );
}
