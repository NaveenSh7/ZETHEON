"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CloseIcon } from "./icons";

export type PickerOption = { slug: string; name: string; detail?: string };

const MAX_RESULTS = 40;
const NONE: PickerOption[] = [];

/**
 * Looks names up on the server as someone types, because every species in India
 * is too long a list to send. Returns null until the first answer arrives.
 */
function useRemoteOptions(query: string | null, enabled: boolean) {
  const [options, setOptions] = useState<PickerOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled || query === null) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/species?q=${encodeURIComponent(query.trim())}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        setOptions(await response.json());
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, enabled]);
  return { options, failed };
}

/**
 * Text box for choosing a species. Searches `options`, or every species recorded
 * in India when they're left out. Submits the chosen slug as `name`.
 */
export function SpeciesPicker({
  label,
  hint,
  name,
  options,
  value,
  onChange,
  error,
  placeholder = "Start typing a name",
}: {
  label: string;
  hint?: string;
  name?: string;
  options?: PickerOption[];
  value: PickerOption | null;
  onChange: (option: PickerOption | null) => void;
  error?: string;
  placeholder?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const open = query !== null;

  const remote = useRemoteOptions(query, !options);

  const results = useMemo(() => {
    if (!options) return remote.options ?? NONE;
    const words = (query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    return options
      .filter((option) => {
        const haystack = `${option.name} ${option.detail ?? ""}`.toLowerCase();
        return words.every((word) => haystack.includes(word));
      })
      .slice(0, MAX_RESULTS);
  }, [options, remote.options, query]);

  const choose = (option: PickerOption) => {
    onChange(option);
    setQuery(null);
  };
  const move = (index: number) => {
    setActive(index);
    document.getElementById(`${id}-${index}`)?.scrollIntoView({ block: "nearest" });
  };
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="-mt-0.5 mb-2 text-[0.95rem] text-soft">
          {hint}
        </p>
      )}
      <div className="relative">
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && results[active] ? `${id}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          className="field pr-10"
          value={query ?? value?.name ?? ""}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onBlur={() => setQuery(null)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (!open) {
                setQuery("");
                setActive(0);
              } else if (results.length > 0) {
                const step = event.key === "ArrowDown" ? 1 : -1;
                move((active + step + results.length) % results.length);
              }
            } else if (event.key === "Enter" && open) {
              event.preventDefault();
              if (results[active]) choose(results[active]);
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              setQuery(null);
            }
          }}
        />
        {value !== null && (
          <button
            type="button"
            aria-label={`Clear ${label.toLowerCase()}`}
            className="absolute inset-y-0 right-0 grid w-10 place-items-center text-soft hover:text-ink"
            onClick={() => {
              onChange(null);
              setQuery(null);
              input.current?.focus();
            }}
          >
            <CloseIcon className="size-4.5" />
          </button>
        )}
      </div>
      {name && <input type="hidden" name={name} value={value?.slug ?? ""} />}
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label={label}
        hidden={!open}
        className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-control border border-line bg-raised p-1 shadow-[0_12px_32px_-8px_rgb(13_20_70/0.35)]"
      >
        {results.map((option, index) => (
          <li
            key={option.slug}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            className="cursor-pointer rounded-[5px] px-2.5 py-1.5 aria-selected:bg-tint"
            // Keep focus in the text box so the click lands before blur closes the list.
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(option)}
          >
            {option.name}
            {option.detail && <span className="binomial block text-soft">{option.detail}</span>}
          </li>
        ))}
        {results.length === 0 && (
          <li
            role="option"
            aria-disabled="true"
            aria-selected="false"
            className="px-2.5 py-2 text-soft"
          >
            {remote.failed
              ? "The list couldn’t load. Check your connection and type again."
              : !options && remote.options === null
                ? "Searching"
                : `No species match “${query}”. Try part of the name, or the scientific one.`}
          </li>
        )}
      </ul>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-[0.95rem] font-medium text-alert">
          {error}
        </p>
      )}
    </div>
  );
}
