import { Button } from "@astryxdesign/core/Button";
import { Selector } from "@astryxdesign/core/Selector";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Brief } from "../features/brief/Brief";
import { Matrix, SupplierChoices } from "../features/compare/Compare";
import { EvidencePanel } from "../features/evidence/Evidence";
import { Timeline } from "./Timeline";
import { ApiError, useCatalog, useSeries } from "./data";
import {
  link,
  change,
  money,
  detail,
  reduceSelection,
  type Action,
  pairs,
  sample,
  selection,
  share,
  type Pair,
  type Row,
  type Selection,
} from "./selection";
import { Arrow, Search } from "./Search";
import "./stelline.css";

const Globe = lazy(() => import("../ui/Globe"));
const Trend = lazy(() => import("../features/trend/Trend"));
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 60000 },
  },
});
export function App() {
  return (
    <Theme theme={neutralTheme} mode="light">
      <QueryClientProvider client={client}>
        <Stelline />
      </QueryClientProvider>
    </Theme>
  );
}

function Spark({ rows }: { rows: Row[] }) {
  const values = rows.flatMap((r) =>
    r.share_pct === null ? [] : [Number(r.share_pct)],
  );
  if (!values.length) return null;
  const lo = Math.min(...values),
    span = Math.max(...values) - lo || 1;
  const points = rows.map((r, i) =>
    r.share_pct === null
      ? null
      : [
          5 + (i * 286) / Math.max(1, rows.length - 1),
          62 - (54 * (Number(r.share_pct) - lo)) / span,
        ],
  );
  return (
    <svg
      className="spark"
      viewBox="0 0 296 70"
      role="img"
      aria-label={`Share trend from ${rows[0].year} to ${rows[rows.length - 1].year}`}
    >
      <path
        stroke="currentColor"
        strokeWidth="2"
        fill="none"
        d={points
          .map((p, i) => (p ? (points[i - 1] ? "L" : "M") + p.join(" ") : ""))
          .join(" ")}
      />
      {points.map((p, i) =>
        p && (!points[i + 1] || !points[i - 1]) ? (
          <circle
            key={rows[i].year}
            cx={p[0]}
            cy={p[1]}
            fill="currentColor"
            r="3"
          />
        ) : null,
      )}
    </svg>
  );
}
function Stelline() {
  const [location, setUrl] = useState(() => new URL(window.location.href));
  const [fallback, setFallback] = useState(false);
  const [menu, setMenu] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const home = location.pathname === "/";
  const [announcement, announce] = useState("");
  const compare = location.pathname === "/compare";
  const brief = location.pathname === "/brief";
  const explore = location.pathname === "/explore";
  const catalog = useCatalog(location.searchParams.get("release_id"));
  const data = catalog.data;
  const choices = data ? pairs(data) : [];
  const match = data ? selection(data, location.searchParams) : null;
  const pair = match?.pair;
  const suppliers = choices.filter(
    (p) => p.reporter.code === pair?.reporter.code,
  );
  const initial = match?.value;
  const comparison = initial && {
    ...initial,
    partners: [
      initial.selected,
      ...suppliers
        .map((p) => p.partner.code)
        .filter((c) => c !== initial.selected),
    ]
      .slice(0, 5)
      .sort()
      .join(","),
  };
  const s =
    compare && !location.searchParams.has("partners") ? comparison : initial;
  const series = useSeries(s);
  const ranked = useSeries(fallback && explore ? comparison : undefined);
  // Keep the array stable across unrelated renders: Trend rebuilds its chart when it changes.
  const selected = s?.selected;
  const rows = useMemo(
    () => series.data?.rows.filter((r) => r.partner === selected) ?? [],
    [series.data, selected],
  );
  const row = rows.find((r) => r.year === s?.year);
  const mode =
    data?.release.mode === "observed"
      ? "Observed data"
      : "Sample data · Synthetic";
  const canonical = s && link(s, location.pathname);
  useEffect(() => {
    const pop = () => {
      setUrl(new URL(window.location.href));
      setMenu(false);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  useEffect(() => {
    if (data && !location.searchParams.has("release_id")) {
      client.setQueryData(["catalog", data.release.id], data);
    }
    if (
      canonical &&
      !home &&
      window.location.href === location.href &&
      canonical !== location.pathname + location.search
    ) {
      window.history.replaceState(null, "", canonical);
      setUrl(new URL(window.location.href));
    }
  }, [canonical, home, location, data]);
  function go(value: Selection, replace = false) {
    const target = link(value, home ? "/explore" : location.pathname);
    if (target === window.location.pathname + window.location.search) return;
    if (replace) window.history.replaceState(null, "", target);
    else window.history.pushState(null, "", target);
    setUrl(new URL(window.location.href));
    if (home) {
      window.scrollTo(0, 0);
      document.querySelector<HTMLElement>("main")?.focus();
    }
  }
  function pick(p: Pair) {
    if (!data) return;
    if (home || !s) {
      go(sample(data.release.id, p));
      return;
    }
    if (s.reporter !== p.reporter.code)
      announce(
        `Reporter changed to ${p.reporter.name}. The previous supplier selection was cleared.`,
      );
    dispatch({ type: "pair", pair: p });
  }
  function dispatch(action: Action, replace = false) {
    if (s) go(reduceSelection(s, action), replace);
  }
  const timeline = s && (
    <Timeline
      s={s}
      move={(year, replace) =>
        dispatch({ type: "cell", partner: s.selected, year }, replace)
      }
    />
  );
  const search = <Search choices={choices} onPick={pick} />;
  const header = (
    <header>
      <a className="brand" href="/">
        <svg className="orbit" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18" />
        </svg>
        Stelline
      </a>
      <span className="mode">{mode}</span>
      <button
        className="menu"
        type="button"
        aria-expanded={menu}
        aria-controls="nav"
        onClick={() => setMenu(!menu)}
      >
        {menu ? "Close" : "Menu"}
      </button>
      <nav id="nav" className={menu ? "expanded" : ""}>
        {["Explore", "Compare", "Briefs"].map((label, i) => {
          const path = ["/explore", "/compare", "/brief"][i];
          return (
            <a
              key={path}
              aria-current={location.pathname === path ? "page" : undefined}
              href={
                path === "/compare" && home && comparison
                  ? link(comparison, path)
                  : s
                    ? link(s, path)
                    : path
              }
            >
              {label}
            </a>
          );
        })}
        <button
          className="sources"
          type="button"
          onClick={() => {
            setMenu(false);
            dialog.current?.showModal();
          }}
        >
          Sources
        </button>
      </nav>
    </header>
  );
  const error = catalog.error ?? series.error;
  const issue =
    error instanceof ApiError && [404, 410].includes(error.status) ? (
      <p role="alert">
        {error.status === 410
          ? "This release has been retired."
          : "Release unavailable."}{" "}
        <a href="/explore">Load latest release</a>
      </p>
    ) : error ? (
      <p role="alert">
        {catalog.error
          ? "Country search is unavailable."
          : "Could not load trade figures."}{" "}
        <Button
          label="Retry"
          size="sm"
          onClick={() => (catalog.error ? catalog.refetch() : series.refetch())}
        />
      </p>
    ) : data && !match ? (
      <p role="alert">
        No data for this selection. <a href="/">Clear filters</a>
      </p>
    ) : null;
  const loading = <p role="status">Loading trade data…</p>;
  const summary = s && row && (
    <>
      <div className="numbers">
        <div>
          <small>Import share · {row.year}</small>
          <strong>{share(row)}</strong>
        </div>
        <div>
          <small>
            Change · {s.start} to {row.year}
          </small>
          <strong>{change(row)}</strong>
        </div>
      </div>
      {row.reason && (
        <p role="status">
          {detail(row)} · {row.year}
        </p>
      )}
    </>
  );
  const globe = (
    <Suspense fallback={<div className="globe" />}>
      <Globe
        onFailure={setFallback}
        pair={explore ? pair : undefined}
        share={row?.share_pct}
      />
    </Suspense>
  );
  return (
    <div className={home ? "landing" : "workspace"}>
      {header}
      <main tabIndex={-1}>
        {home ? (
          <>
            <section className="hero">
              <div className="intro">
                <h1>Explore how countries trade.</h1>
                <p>
                  Import shares, partners and the records behind every number.
                </p>
                {search}
              </div>
              {globe}
            </section>
            <section className="feature">
              {issue ??
                (pair && row && s ? (
                  <a href={link(s)}>
                    <div>
                      <small>
                        {mode}　·　{row.year}
                      </small>
                      <strong>
                        {pair.reporter.name}’s imports from {pair.partner.name}
                      </strong>
                    </div>
                    <div>
                      <strong>{share(row)}</strong>
                      <small>Share of goods imports</small>
                    </div>
                    <Spark rows={rows} />
                    <Arrow />
                  </a>
                ) : (
                  loading
                ))}
            </section>
          </>
        ) : (
          <>
            <div className="toolbar">
              {search}
              {s && pair && (
                <>
                  <Selector
                    label="Supplier"
                    presentation="adaptive"
                    placement="below"
                    controlClassName="control"
                    containerClassName="field supplier"
                    width="100%"
                    value={s.selected}
                    options={suppliers.map((p) => ({
                      value: p.partner.code,
                      label: p.partner.name,
                    }))}
                    onChange={(code) =>
                      code &&
                      code !== s.selected &&
                      dispatch({ type: "supplier", partner: code })
                    }
                  />
                  {(["start", "end"] as const).map((field) => (
                    <Selector
                      key={field}
                      label={field === "start" ? "From" : "To"}
                      presentation="adaptive"
                      placement="below"
                      controlClassName="control"
                      containerClassName="field"
                      width="100%"
                      value={String(s[field])}
                      options={pair.years.map((y) => ({
                        value: String(y),
                        label: String(y),
                        disabled: field === "start" ? y > s.end : y < s.start,
                      }))}
                      onChange={(text) => {
                        const value = Number(text);
                        if (!text || value === s[field]) return;
                        dispatch({ type: "range", field, year: value });
                      }}
                    />
                  ))}
                </>
              )}
            </div>
            <span className="announcement" role="status">
              {announcement}
            </span>
            {compare && s && (
              <SupplierChoices
                s={s}
                suppliers={suppliers}
                dispatch={dispatch}
              />
            )}
            {issue ??
              (s && pair && row && rows[0] && series.data ? (
                <article
                  className={
                    brief ? "brief" : compare ? "comparison" : "exploration"
                  }
                >
                  <h1>
                    {compare
                      ? `Compare ${pair.reporter.name}’s suppliers`
                      : `${pair.reporter.name}’s goods imports from ${pair.partner.name}`}
                  </h1>
                  {compare ? (
                    <section>
                      <h2>
                        {pair.partner.name} · {s.year}
                      </h2>
                      {summary}
                      {timeline}
                      <Matrix
                        s={s}
                        suppliers={suppliers}
                        dispatch={dispatch}
                        rows={series.data.rows}
                      />
                      <p className="matrix-note">
                        Select a share to change the supplier and year. An em
                        dash marks an unavailable share.
                      </p>
                    </section>
                  ) : brief ? (
                    <>
                      <Brief pair={pair} base={rows[0]} row={row} />
                      {timeline}
                    </>
                  ) : (
                    <div className="analysis">
                      <figure>
                        {globe}
                        {fallback && (
                          <section className="ranking">
                            <h2>Supplier shares · {s.year}</h2>
                            {ranked.data?.rows
                              .filter((r) => r.year === s.year)
                              .sort(
                                (a, b) =>
                                  Number(b.share_pct ?? -1) -
                                  Number(a.share_pct ?? -1),
                              )
                              .map((r) => (
                                <button
                                  type="button"
                                  key={r.partner}
                                  onClick={() =>
                                    dispatch({
                                      type: "supplier",
                                      partner: r.partner,
                                    })
                                  }
                                >
                                  {
                                    suppliers.find(
                                      (p) => p.partner.code === r.partner,
                                    )?.partner.name
                                  }{" "}
                                  · {share(r)}
                                </button>
                              ))}
                            {ranked.error && (
                              <Button
                                label="Retry supplier list"
                                size="sm"
                                onClick={() => ranked.refetch()}
                              />
                            )}
                          </section>
                        )}
                        <figcaption>
                          {pair.partner.name} → {pair.reporter.name} · {s.year}
                          <br />
                          Illustrative link between country centers, not a
                          shipping path.
                        </figcaption>
                      </figure>
                      <section className="metrics">
                        {summary}
                        <dl>
                          <dt>From {pair.partner.name}</dt>
                          <dd>{money(row.partner_usd)}</dd>
                          <dt>World total</dt>
                          <dd>{money(row.world_usd)}</dd>
                        </dl>
                        <Suspense fallback={<div className="trend" />}>
                          <Trend
                            rows={rows}
                            year={s.year}
                            onYear={(year) =>
                              dispatch({
                                type: "cell",
                                partner: s.selected,
                                year,
                              })
                            }
                          />
                        </Suspense>
                        {timeline}
                        <p>
                          Import share alone cannot establish dependence, risk
                          or causation.
                        </p>
                      </section>
                    </div>
                  )}
                  <EvidencePanel
                    s={s}
                    row={row}
                    pair={pair}
                    base={rows[0]}
                    mode={mode}
                    release={series.data.release}
                  />
                  {explore && (
                    <section className="table" aria-label="Annual values">
                      <table>
                        <caption>Annual goods imports · current USD</caption>
                        <thead>
                          <tr>
                            {[
                              "Year",
                              "Supplier USD",
                              "World USD",
                              "Share",
                              "Change (pp)",
                              "Notes",
                            ].map((h) => (
                              <th key={h} scope="col">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((r) => (
                            <tr
                              key={r.year}
                              aria-current={
                                r.year === s.year ? "true" : undefined
                              }
                            >
                              <th scope="row">
                                <button
                                  type="button"
                                  onClick={() =>
                                    dispatch({
                                      type: "cell",
                                      partner: s.selected,
                                      year: r.year,
                                    })
                                  }
                                >
                                  {r.year}
                                </button>
                              </th>
                              <td>{money(r.partner_usd)}</td>
                              <td>{money(r.world_usd)}</td>
                              <td>{share(r)}</td>
                              <td>{change(r)}</td>
                              <td>{detail(r)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  )}
                </article>
              ) : (
                loading
              ))}
          </>
        )}
      </main>
      <dialog
        ref={dialog}
        className="source-dialog"
        aria-labelledby="source-title"
      >
        <form method="dialog">
          <Button type="submit" label="Close" variant="ghost" size="sm" />
        </form>
        <h2 id="source-title">Sources and method</h2>
        {data ? (
          <>
            <p>
              {mode} · {data.release.provider}
            </p>
            <p>
              Release {data.release.id}
              <br />
              Retrieved {data.release.fetched_at.slice(0, 10)} UTC
            </p>
            {data.release.mode === "synthetic" && (
              <p>All amounts are invented for this demonstration.</p>
            )}
            <p>
              Import share is the value imported from the supplier divided by
              total goods imports from the world, multiplied by 100. Amounts are
              nominal US dollars. Changes are in percentage points from the
              first year. Missing amounts stay blank.
            </p>
            {row && (
              <p>
                {row.year} · Supplier {row.partner_ref ?? "—"} · World{" "}
                {row.world_ref ?? "—"}
              </p>
            )}
          </>
        ) : (
          <p>Release details unavailable.</p>
        )}
        <p>
          Generalized Natural Earth coastlines omit some islands. The globe
          shows land shapes only and encodes no trade values.
        </p>
      </dialog>
    </div>
  );
}
