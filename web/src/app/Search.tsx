import { Button } from "@astryxdesign/core/Button";
import { useRef, useState } from "react";
import { matches, type Pair } from "./selection";

export function Arrow() {
  return (
    <svg
      aria-hidden="true"
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <path d="M2 12h19m-8-8 8 8-8 8" />
    </svg>
  );
}

export function Search({
  choices,
  onPick,
}: {
  choices: Pair[];
  onPick: (p: Pair) => void;
}) {
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const options = matches(choices, term);
  const close = () => {
    setOpen(false);
    setIndex(-1);
  };
  function choose(pair: Pair) {
    close();
    setTerm("");
    input.current?.blur();
    onPick(pair);
  }
  return (
    <form
      className="search"
      aria-label="Country search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const pick =
          options[index] ?? (options.length === 1 ? options[0] : undefined);
        if (pick) choose(pick);
        else {
          input.current?.focus();
          setOpen(true);
        }
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width="24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
      >
        <circle cx="10" cy="10" r="8" />
        <path d="m16 16 6 6" />
      </svg>
      <input
        ref={input}
        role="combobox"
        aria-label="Search countries or trade partners"
        aria-expanded={open}
        aria-controls="pairs"
        aria-autocomplete="list"
        aria-activedescendant={index >= 0 ? `pair-${index}` : undefined}
        disabled={!choices.length}
        placeholder={
          window.innerWidth <= 540
            ? "Search countries"
            : "Search countries or trade partners"
        }
        value={term}
        onChange={(e) => {
          setTerm(e.target.value);
          setIndex(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            close();
          }
          if (["ArrowDown", "ArrowUp"].includes(e.key) && options.length) {
            e.preventDefault();
            setOpen(true);
            const next =
              e.key === "ArrowDown"
                ? (index + 1) % options.length
                : (index <= 0 ? options.length : index) - 1;
            setIndex(next);
            requestAnimationFrame(() =>
              document
                .getElementById(`pair-${next}`)
                ?.scrollIntoView({ block: "nearest" }),
            );
          }
        }}
      />
      <Button
        type="submit"
        variant="primary"
        label="Search"
        isDisabled={!choices.length}
      />
      <div className="results" hidden={!open}>
        <div id="pairs" role="listbox" aria-label="Trade pairs">
          {options.map((p, i) => (
            <button
              type="button"
              role="option"
              id={`pair-${i}`}
              tabIndex={-1}
              key={p.reporter.code + p.partner.code}
              aria-selected={i === index}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
            >
              {p.reporter.name} imports from {p.partner.name}
            </button>
          ))}
        </div>
        {!options.length && (
          <div role="status">
            No matching countries.{" "}
            <button
              type="button"
              onClick={() => {
                setTerm("");
                input.current?.focus();
              }}
            >
              Reset search
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
