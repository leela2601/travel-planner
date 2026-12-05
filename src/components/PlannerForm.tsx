"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CURRENCIES, INTERESTS, PACES } from "@/lib/schema";
import { DestinationInput } from "./DestinationInput";

export type PlannerValues = {
  destination: string;
  destinationPlaceId: string | null;
  days: number;
  startDate: string;
  travelers: number;
  budget: string;
  currency: (typeof CURRENCIES)[number];
  interests: (typeof INTERESTS)[number][];
  pace: (typeof PACES)[number];
  notes: string;
};

const DEFAULTS: PlannerValues = {
  destination: "", destinationPlaceId: null, days: 4, startDate: "", travelers: 2, budget: "",
  currency: "USD", interests: [], pace: "balanced", notes: "",
};

type Stage = "starting" | "thinking" | "writing" | "places" | "restaurants" | "days" | "tips" | "verifying" | "saving";
type Run = {
  stage: Stage;
  day: number;
  latest: string | null;
  verifySkipped: string | null;
  startedAt: number;
};

function Stepper({ id, value, min, max, onChange, unit }: {
  id: string; value: number; min: number; max: number; onChange: (n: number) => void; unit: [string, string];
}) {
  return (
    <div className="stepper" role="group" aria-labelledby={`${id}-label`}>
      <button type="button" aria-label={`Fewer ${unit[1]}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output id={id} aria-live="polite">{value} {value === 1 ? unit[0] : unit[1]}</output>
      <button type="button" aria-label={`More ${unit[1]}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

export function PlannerForm({ initial, openaiReady }: { initial?: Partial<PlannerValues>; openaiReady: boolean }) {
  const router = useRouter();
  const [v, setV] = useState<PlannerValues>({ ...DEFAULTS, ...initial });
  const [sessionToken, setSessionToken] = useState("");
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const done = useRef(false);

  useEffect(() => setSessionToken(crypto.randomUUID()), []);
  useEffect(() => {
    if (!run) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [run]);

  const set = <K extends keyof PlannerValues>(key: K, value: PlannerValues[K]) => setV((s) => ({ ...s, [key]: value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const budget = Number(v.budget);
    if (!(budget > 0)) { setError("Enter a budget."); return; }
    setError(null);
    done.current = false;
    setRun({ stage: "starting", day: 0, latest: null, verifySkipped: null, startedAt: Date.now() });

    try {
      const res = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...v, budget, startDate: v.startDate || null, sessionToken,
        }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? `Request failed (${res.status}).`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done: finished } = await reader.read();
        if (finished) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (line) handle(JSON.parse(line));
        }
      }
      if (!done.current) throw new Error("The connection dropped. Your trip may still be saving — check My trips in a minute.");
    } catch (err) {
      setRun(null);
      setError(err instanceof Error ? err.message : String(err));
      setSessionToken(crypto.randomUUID());
    }
  }

  function handle(event: { type: string; [k: string]: unknown }) {
    if (event.type === "stage") {
      setRun((r) => r && { ...r, stage: event.stage as Stage, verifySkipped: event.skipped ? String(event.skipped) : null });
    } else if (event.type === "progress") {
      setRun((r) => r && { ...r, stage: event.stage as Stage, day: Number(event.day) || 0, latest: (event.latest as string) ?? null });
    } else if (event.type === "done") {
      done.current = true;
      router.push(`/trips/${event.id}`);
    } else if (event.type === "error") {
      done.current = true;
      throw new Error(String(event.message));
    }
  }

  if (run) return <Progress run={run} now={now} destination={v.destination} days={v.days} />;

  return (
    <div className="planner">
      <form className="card" onSubmit={submit}>
        <div className="field">
          <label htmlFor="destination">Where do you want to go?</label>
          <DestinationInput value={v.destination} sessionToken={sessionToken}
            onChange={(text, placeId) => setV((s) => ({ ...s, destination: text, destinationPlaceId: placeId }))} />
        </div>

        <div className="row">
          <div className="field">
            <label htmlFor="budget">Budget</label>
            <div className="budget-input">
              <input id="budget" className="input" type="number" inputMode="decimal" min="1" step="any" required
                     placeholder="2,000" value={v.budget} onChange={(e) => set("budget", e.target.value)} />
              <select className="select" aria-label="Currency" value={v.currency}
                      onChange={(e) => set("currency", e.target.value as PlannerValues["currency"])}>
                {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <span className="field-hint">Total for everyone: lodging, food, activities and getting around. Not flights.</span>
          </div>
          <div className="field">
            <span className="label" id="days-label">Trip length</span>
            <Stepper id="days" value={v.days} min={1} max={14} unit={["day", "days"]} onChange={(n) => set("days", n)} />
          </div>
          <div className="field">
            <span className="label" id="travelers-label">Travelers</span>
            <Stepper id="travelers" value={v.travelers} min={1} max={12} unit={["person", "people"]} onChange={(n) => set("travelers", n)} />
          </div>
          <div className="field">
            <label htmlFor="start">Start date <span className="muted">(optional)</span></label>
            <input id="start" className="input" type="date" value={v.startDate} onChange={(e) => set("startDate", e.target.value)} />
          </div>
        </div>

        <div className="field">
          <span className="label">What are you into?</span>
          <div className="chips">
            {INTERESTS.map((i) => {
              const on = v.interests.includes(i);
              return (
                <button key={i} type="button" className="chip" aria-pressed={on}
                  onClick={() => set("interests", on ? v.interests.filter((x) => x !== i) : [...v.interests, i])}>
                  {i}
                </button>
              );
            })}
          </div>
        </div>

        <div className="field">
          <span className="label" id="pace-label">Pace</span>
          <div className="chips" role="radiogroup" aria-labelledby="pace-label">
            {PACES.map((p) => (
              <button key={p} type="button" role="radio" className="chip" aria-checked={v.pace === p} onClick={() => set("pace", p)}>
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="notes">Anything else? <span className="muted">(optional)</span></label>
          <textarea id="notes" className="textarea" maxLength={500} value={v.notes} onChange={(e) => set("notes", e.target.value)}
                    placeholder="Vegetarian, traveling with a toddler, must see a football match…" />
        </div>

        {error && <p className="status-error" role="alert" style={{ margin: 0 }}>⚠ {error}</p>}

        <div className="planner-actions">
          <span className="muted small">Takes a minute or two. Trips are saved automatically.</span>
          <button className="btn btn-primary btn-lg" disabled={!openaiReady}>Plan my trip</button>
        </div>
      </form>
    </div>
  );
}

const STEPS: { key: string; label: string; stages: Stage[] }[] = [
  { key: "brief", label: "Understanding your trip", stages: ["starting", "thinking", "writing"] },
  { key: "places", label: "Choosing places to visit", stages: ["places"] },
  { key: "restaurants", label: "Picking restaurants", stages: ["restaurants"] },
  { key: "days", label: "Planning day by day", stages: ["days", "tips"] },
  { key: "verify", label: "Checking places on Google Maps", stages: ["verifying"] },
  { key: "save", label: "Saving your trip", stages: ["saving"] },
];

function Progress({ run, now, destination, days }: { run: Run; now: number; destination: string; days: number }) {
  const current = STEPS.findIndex((s) => s.stages.includes(run.stage));
  const seconds = Math.max(0, Math.floor((now - run.startedAt) / 1000));
  const detail = (key: string): string | null => {
    if (key === "places" && run.stage === "places" && run.latest) return `Added ${run.latest}`;
    if (key === "restaurants" && run.stage === "restaurants" && run.latest) return `Added ${run.latest}`;
    if (key === "days" && run.stage === "days" && run.day > 0) {
      return `Day ${Math.min(run.day, days)} of ${days}${run.latest ? ` — ${run.latest}` : ""}`;
    }
    if (key === "days" && run.stage === "tips") return "Adding local tips";
    if (key === "verify" && run.stage === "verifying" && run.verifySkipped) return run.verifySkipped;
    return null;
  };
  return (
    <div className="card progress-card" role="status" aria-live="polite">
      <h2>Planning {destination}…</h2>
      <p className="muted" style={{ margin: 0 }}>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} elapsed. You can leave this page; the trip will
        appear in My trips when it's ready.
      </p>
      <ol className="steps">
        {STEPS.map((s, i) => {
          const state = i < current ? "done" : i === current ? "active" : "pending";
          const d = detail(s.key);
          return (
            <li key={s.key} className={`step ${state}`}>
              <span className="step-dot" aria-hidden>{state === "done" ? "✓" : ""}</span>
              <span>
                {s.label}
                {d && <div className="step-detail">{d}</div>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
