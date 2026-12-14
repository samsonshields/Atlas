import { Button } from "@astryxdesign/core/Button";
import { Selector } from "@astryxdesign/core/Selector";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ApiError, useCatalog, useSeries } from "./data";
import {
  link,
  pairs,
  sample,
  selection,
  share,
  type Pair,
  type Row,
  type Selection,
} from "./selection";
import { Arrow, Search } from "./Search";
import "./atlas.css";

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
        <Atlas />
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
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
function money(value: string | null) {
  if (value === null) return "—";
  const [dollars, cents] = value.split(".");
  return usd.format(BigInt(dollars)) + (cents === "00" ? "" : `.${cents}`);
}
function change(row: Row) {
  if (row.delta_pp === null) return "—";
  const n = Number(row.delta_pp);
  return `${(n > 0 ? "+" : "") + n.toFixed(1)} pp`;
}
function detail(row: Row) {
  return row.reason?.replaceAll("_", " ") ?? "";
}
function Atlas() {
  const [location, setUrl] = useState(() => new URL(window.location.href));
  const [fallback, setFallback] = useState(false);
  const [menu, setMenu] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const home = location.pathname === "/";
  const explore = location.pathname === "/explore";
  const catalog = useCatalog(location.searchParams.get("release_id"));
  const data = catalog.data;
  const choices = data ? pairs(data) : [];
  const match = data ? selection(data, location.searchParams) : null;
  const s = match?.value;
  const pair = match?.pair;
  const series = useSeries(s);
  const suppliers = choices.filter((p) => p.reporter.code === s?.reporter);
  const ranked = useSeries(
    fallback && explore && s
      ? {
          ...s,
          partners: suppliers
            .map((p) => p.partner.code)
            .sort()
            .join(","),
        }
      : undefined,
  );

  const rows = series.data?.rows.filter((r) => r.partner === s?.selected) ?? [];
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
    if (canonical && !home && window.location.href === location.href)
      window.history.replaceState(null, "", canonical);
  }, [canonical, home, location]);
  function go(value: Selection) {
    window.history.pushState(null, "", link(value));
    setUrl(new URL(window.location.href));
    if (!explore) {
      window.scrollTo(0, 0);
      document.querySelector<HTMLElement>("main")?.focus();
    }
  }
  function pick(p: Pair) {
    if (data) go(sample(data.release.id, p));
  }
  const search = <Search choices={choices} onPick={pick} />;
  const header = (
    <header>
      <a className="brand" href="/">
        <span className="orbit" />
        Atlas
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
              href={s ? link(s, path) : path}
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
                <p>Import shares, partners and the records behind every number.</p>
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
        ) : !explore ? (
          <section className="notice">
            <h1>{location.pathname === "/brief" ? "Briefs" : "Compare"}</h1>
            <p>This view is coming in the next release.</p>
            <a href={s ? link(s) : "/explore"}>Open Explore</a>
          </section>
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
                      go({ ...s, partners: code, selected: code })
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
                        go({
                          ...s,
                          [field]: value,
                          year:
                            field === "start"
                              ? Math.max(value, s.year)
                              : Math.min(value, s.year),
                        });
                      }}
                    />
                  ))}
                </>
              )}
            </div>
            {issue ??
              (s && pair && row ? (
                <article>
                  <h1>
                    {pair.reporter.name}’s goods imports from{" "}
                    {pair.partner.name}
                  </h1>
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
                                  go({
                                    ...s,
                                    selected: r.partner,
                                    partners: r.partner,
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
                          onYear={(year) => go({ ...s, year })}
                        />
                      </Suspense>
                      <label className="cursor">
                        Year{" "}
                        <input
                          type="range"
                          min={s.start}
                          max={s.end}
                          value={s.year}
                          onChange={(e) =>
                            go({ ...s, year: Number(e.target.value) })
                          }
                        />
                        <output>{s.year}</output>
                      </label>
                      <p>
                        Import share alone cannot establish dependence, risk or
                        causation.
                      </p>
                    </section>
                  </div>
                  <section className="evidence">
                    <h2>Source records · {s.year}</h2>
                    <p>
                      {mode} · Release {s.release_id} · Retrieved{" "}
                      {data?.release.fetched_at.slice(0, 10)} UTC
                    </p>
                    <p>
                      {pair.partner.name} · {row.partner_ref ?? "No record"}
                      {" · "}
                      World · {row.world_ref ?? "No record"}
                    </p>
                    <Button
                      label="Sources and method"
                      size="sm"
                      onClick={() => dialog.current?.showModal()}
                    />
                  </section>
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
                                onClick={() => go({ ...s, year: r.year })}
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
