import { useEffect, useRef } from "react";
import {
  detail,
  share,
  type Pair,
  type Row,
  type Selection,
  type Action,
} from "../../app/selection";

type Props = {
  s: Selection;
  suppliers: Pair[];
  dispatch: (action: Action) => void;
};

export function SupplierChoices({ s, suppliers, dispatch }: Props) {
  const codes = s.partners.split(",");
  return (
    <fieldset className="supplier-list">
      <legend>Compare up to five suppliers</legend>
      {suppliers.map(({ partner: p }) => {
        const included = codes.includes(p.code);
        return (
          <button
            key={p.code}
            type="button"
            aria-pressed={included}
            disabled={included ? codes.length === 1 : codes.length === 5}
            onClick={() => dispatch({ type: "toggle", partner: p.code })}
          >
            <span aria-hidden="true">{included ? "✓" : "+"}</span> {p.name}
          </button>
        );
      })}
    </fieldset>
  );
}

export function Matrix({
  s,
  suppliers,
  dispatch,
  rows,
}: Props & { rows: Row[] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const years = Array.from(
    { length: s.end - s.start + 1 },
    (_, i) => s.start + i,
  );
  const cells = new Map(rows.map((r) => [`${r.partner}-${r.year}`, r]));
  const active = `${s.selected}-${s.year}`;
  useEffect(() => {
    const box = viewport.current,
      button = selected.current;
    if (!box || !button || button.dataset.cell !== active) return;
    const rect = button.getBoundingClientRect(),
      bounds = box.getBoundingClientRect();
    const left = bounds.left + (box.querySelector("th")?.clientWidth ?? 0);
    if (rect.right > bounds.right)
      box.scrollLeft += rect.right - bounds.right + 4;
    else if (rect.left < left) box.scrollLeft -= left - rect.left + 4;
  }, [active]);
  return (
    <section className="table matrix">
      <h3 id="matrix-heading">Share of goods imports by supplier</h3>
      <div className="matrix-scroll" ref={viewport}>
        <table aria-labelledby="matrix-heading">
          <thead>
            <tr>
              <th scope="col">Supplier</th>
              {years.map((y) => (
                <th key={y} scope="col">
                  {y}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {suppliers
              .filter((p) => s.partners.split(",").includes(p.partner.code))
              .map(({ partner: p }) => (
                <tr key={p.code}>
                  <th scope="row">{p.name}</th>
                  {years.map((year) => {
                    const key = `${p.code}-${year}`,
                      row = cells.get(key),
                      current = key === active;
                    return (
                      <td key={year}>
                        <button
                          type="button"
                          data-cell={key}
                          ref={current ? selected : null}
                          aria-pressed={current}
                          aria-label={`${p.name}, ${year}, ${share(row)} ${row ? detail(row) : "missing"}`.trim()}
                          onClick={() =>
                            dispatch({ type: "cell", partner: p.code, year })
                          }
                        >
                          {share(row)}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
