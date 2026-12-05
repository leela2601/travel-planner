"use client";

import { useEffect, useId, useRef, useState } from "react";

type Suggestion = { placeId: string; main: string; secondary: string | null };

/** Destination field with Google Places suggestions (cities, regions, countries). Free text works too. */
export function DestinationInput({ value, sessionToken, onChange }: {
  value: string;
  sessionToken: string;
  onChange: (text: string, placeId: string | null) => void;
}) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = useRef(false); // only fetch for what the user types, not for a picked suggestion

  useEffect(() => {
    if (!typed.current || value.trim().length < 2) { setSuggestions([]); return; }
    const controller = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/places/autocomplete?q=${encodeURIComponent(value.trim())}&session=${sessionToken}`,
          { signal: controller.signal },
        );
        const data = await res.json();
        setSuggestions(data.suggestions ?? []);
        setActive(-1);
        setOpen(true);
      } catch { /* aborted or offline: keep free text */ }
    }, 200);
    return () => { clearTimeout(t); controller.abort(); };
  }, [value, sessionToken]);

  function pick(s: Suggestion) {
    typed.current = false;
    onChange(s.secondary ? `${s.main}, ${s.secondary}` : s.main, s.placeId);
    setOpen(false);
    setSuggestions([]);
  }

  const showList = open && suggestions.length > 0;
  return (
    <div className="combo">
      <input
        id="destination"
        className="input"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="City, region or country — e.g. Lisbon"
        value={value}
        required
        onChange={(e) => { typed.current = true; onChange(e.target.value, null); }}
        onFocus={() => suggestions.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!showList) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % suggestions.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1)); }
          else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(suggestions[active]); }
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      {showList && (
        <ul className="combo-list" role="listbox" id={listId}>
          {suggestions.map((s, i) => (
            <li key={s.placeId} id={`${listId}-${i}`} role="option" aria-selected={i === active} className="combo-option"
                onMouseDown={(e) => { e.preventDefault(); pick(s); }} onMouseEnter={() => setActive(i)}>
              <strong>{s.main}</strong>{s.secondary && <span className="secondary">{s.secondary}</span>}
            </li>
          ))}
          <li className="combo-footer" aria-hidden>Suggestions from Google Maps</li>
        </ul>
      )}
    </div>
  );
}
