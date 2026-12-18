import { Button } from "@astryxdesign/core/Button";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
import {
  csvLink,
  detail,
  link,
  money,
  share,
  change,
  type Row,
  type Selection,
  type Pair,
} from "../../app/selection";

type Evidence = components["schemas"]["Evidence"];
type Release = components["schemas"]["Release"];
type Props = {
  s: Selection;
  pair: Pair;
  row: Row;
  base: Row;
  release: Release;
  mode: string;
};

export function matchesRow(data: Evidence, row: Row, release: Release) {
  return (
    data.release.id === release.id &&
    data.release.manifest_sha256 === release.manifest_sha256 &&
    data.reporter === row.reporter &&
    data.year === row.year &&
    data.partner.code === row.partner &&
    data.world.code === "WLD" &&
    data.partner.usd === row.partner_usd &&
    data.world.usd === row.world_usd &&
    data.partner.source_id === row.partner_ref &&
    data.world.source_id === row.world_ref &&
    [data.partner, data.world].every((item) =>
      item.source_id === null
        ? item.reason === "missing"
        : data.sources.some(
            (source) =>
              source.release_id === release.id && source.id === item.source_id,
          ),
    )
  );
}

function safeLink(url: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

function Records({
  release,
  row,
  name,
}: {
  release: Release;
  row: Row;
  name: string;
}) {
  const query = {
    release_id: release.id,
    reporter: row.reporter,
    partner: row.partner,
    year: row.year,
  };
  const result = useQuery({
    queryKey: ["evidence", query, release.manifest_sha256],
    queryFn: async ({ signal }) => {
      const { data } = await api.GET("/api/v1/evidence", {
        params: { query },
        signal,
      });
      if (!data || !matchesRow(data, row, release))
        throw new Error("Evidence unavailable");
      return data;
    },
    staleTime: Infinity,
  });
  if (result.isPending) return <p role="status">Loading {row.year} records…</p>;
  if (result.isError || !matchesRow(result.data, row, release))
    return (
      <p role="alert">
        Could not verify the {row.year} records.{" "}
        <Button size="sm" label="Retry" onClick={() => result.refetch()} />
      </p>
    );
  const data = result.data;
  return (
    <section className="records">
      <h3>
        {row.year} · {share(row)}
      </h3>
      {row.share_pct === null ? (
        <p>Share unavailable · {detail(row)}</p>
      ) : (
        <p>
          100 × {money(row.partner_usd)} ÷ {money(row.world_usd)} ={" "}
          <strong>{share(row)}</strong>
        </p>
      )}
      {[data.partner, data.world].map((item) => {
        const source = data.sources.find(
          (src) => src.id === item.source_id && src.release_id === release.id,
        );
        const url = safeLink(source?.public_url ?? null);
        return (
          <div key={item.code} className="record">
            <h4>
              {item.code === "WLD" ? "World total" : name} · {item.code}
            </h4>
            <strong>{item.usd === null ? "—" : `${item.usd} USD`}</strong>
            {item.reason && <p>Amount {item.reason}</p>}
            <p>
              Source ID · <code>{item.source_id ?? "No record"}</code>
            </p>
            <p>Flags · {item.flags.join(", ") || "None"}</p>
            {source && (
              <>
                <p>
                  Retrieved {source.retrieved_at.slice(0, 10)} UTC ·{" "}
                  {source.license_note}
                </p>
                {url ? (
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    Original source ↗
                  </a>
                ) : (
                  <p>No public source link</p>
                )}
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}

function Actions({ s }: { s: Selection }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const href = new URL(
    link(s, window.location.pathname),
    window.location.origin,
  ).href;
  return (
    <>
      <Button
        label="Copy link"
        variant="ghost"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(href);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      />
      <a className="csv-link" download="stelline.csv" href={csvLink(s)}>
        Download CSV
      </a>
      {copied === true && <span role="status">Link copied</span>}
      {copied === false && (
        <label>
          Copy this link{" "}
          <input readOnly value={href} onFocus={(e) => e.target.select()} />
        </label>
      )}
    </>
  );
}

export function EvidencePanel({ s, pair, row, base, release, mode }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const close = () => dialog.current?.close();
    window.addEventListener("popstate", close);
    return () => window.removeEventListener("popstate", close);
  }, []);
  return (
    <section className="evidence">
      <h2>Source records · {s.year}</h2>
      <p>
        {mode} · Release {release.id} · Retrieved{" "}
        {release.fetched_at.slice(0, 10)} UTC
      </p>
      <p>
        {pair.partner.name} · {row.partner_ref ?? "No record"}
        {" · "}World · {row.world_ref ?? "No record"}
      </p>
      <div className="record-actions">
        <Button
          ref={trigger}
          label="View evidence"
          size="sm"
          onClick={() => {
            setOpen(true);
            dialog.current?.showModal();
          }}
        />
        <Actions s={s} key={link(s)} />
      </div>
      <dialog
        className="source-dialog proof"
        aria-labelledby="proof-title"
        ref={dialog}
        onClose={() => {
          setOpen(false);
          trigger.current?.focus();
        }}
      >
        <form method="dialog">
          <Button type="submit" label="Close" variant="ghost" size="sm" />
        </form>
        <h2 id="proof-title">Evidence · {s.year}</h2>
        {open && (
          <>
            <p>
              {mode} · {release.provider} · Release {release.id}
            </p>
            <p>
              {pair.reporter.name} ({row.reporter}) imports from{" "}
              {pair.partner.name} ({row.partner}). Share is 100 × supplier USD ÷
              world USD.
            </p>
            {base.year !== row.year && (
              <p>
                Change · {base.year} to {row.year} ·{" "}
                <strong>{change(row)}</strong>
                <br />
                {row.delta_pp === null
                  ? "A change requires both shares."
                  : "Current share minus starting share, calculated before rounding."}
              </p>
            )}
            <Records release={release} row={row} name={pair.partner.name} />
            {base.year !== row.year && (
              <Records release={release} row={base} name={pair.partner.name} />
            )}
            <div className="record-actions">
              <Actions s={s} key={link(s)} />
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
