"use client";

import { useState } from "react";
import { money, percent } from "@/lib/format";
import type { TripPlan } from "@/lib/schema";
import { useWidth } from "./useWidth";

// Fixed color per category (validated palette slots 1-5, in this order), never by rank.
// Labels on the fills use dark ink: white fails 4.5:1 on every slot, near-black passes on all of them.
const PARTS = [
  { key: "lodging", name: "Lodging", color: "var(--series-1)" },
  { key: "food", name: "Food", color: "var(--series-2)" },
  { key: "activities", name: "Activities", color: "var(--series-3)" },
  { key: "local_transport", name: "Getting around", color: "var(--series-4)" },
  { key: "other", name: "Other", color: "var(--series-5)" },
] as const;

export function BudgetSummary({ budget, limit, currency, travelers }: {
  budget: TripPlan["budget"]; limit: number; currency: string; travelers: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const parts = PARTS.map((p) => ({ ...p, value: Math.max(0, budget[p.key]) })).filter((p) => p.value > 0);
  const total = parts.reduce((s, p) => s + p.value, 0);
  const over = total > limit;

  // Left edge of each block, for placing the tooltip (2px gaps between blocks).
  const usable = Math.max(0, width - 2 * (parts.length - 1));
  let x = 0;
  const blocks = parts.map((p) => {
    const w = total > 0 ? (p.value / total) * usable : 0;
    const block = { ...p, left: x, w, share: total > 0 ? p.value / total : 0 };
    x += w + 2;
    return block;
  });

  return (
    <section className="card">
      <h2>Estimated cost</h2>
      <div className="hero-figure">{money(total, currency)}</div>
      <div className="meter" role="meter" aria-label="Estimated cost compared with your budget"
           aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.round(total)}>
        <div className={`meter-fill${over ? " over" : ""}`} style={{ width: `${Math.min(1, total / limit) * 100}%` }} />
      </div>
      <div className="small">
        {over ? (
          <span className="status-error"><strong>⚠ Over budget</strong> by {money(total - limit, currency)} (budget {money(limit, currency)})</span>
        ) : (
          <span className="muted">{percent(total / limit)} of your {money(limit, currency)} budget</span>
        )}
        {travelers > 1 && <span className="muted"> · about {money(total / travelers, currency)} per person</span>}
      </div>

      {table ? (
        <table className="data-table">
          <thead><tr><th>Category</th><th className="num">Estimate</th><th className="num">Share</th></tr></thead>
          <tbody>
            {blocks.map((b) => (
              <tr key={b.key}><td>{b.name}</td><td className="num">{money(b.value, currency)}</td><td className="num">{percent(b.share)}</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          <div className="segbar" ref={ref} role="img"
               aria-label={`Estimated cost by category: ${blocks.map((b) => `${b.name} ${money(b.value, currency)} (${percent(b.share)})`).join(", ")}`}
               onMouseLeave={() => setHover(null)}>
            {width > 0 && blocks.map((b, i) => {
              const label = percent(b.share);
              const fits = b.w >= label.length * 7.5 + 16; // measured, never clipped
              return (
                <div key={b.key} className="seg" tabIndex={0}
                     style={{ flex: `0 0 ${b.w}px`, background: b.color, color: "var(--ink-on-series)" }}
                     aria-label={`${b.name}: ${money(b.value, currency)}, ${label}`}
                     onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
                  {fits && label}
                </div>
              );
            })}
            {hover !== null && blocks[hover] && (
              <div className="tooltip" style={{ top: 34, left: Math.min(Math.max(0, blocks[hover].left), Math.max(0, width - 180)) }}>
                <strong>{blocks[hover].name}</strong>
                <div className="tooltip-row"><span>Estimate</span><span className="num">{money(blocks[hover].value, currency)}</span></div>
                <div className="tooltip-row"><span>Share</span><span className="num">{percent(blocks[hover].share)}</span></div>
              </div>
            )}
          </div>
          <ul className="legend" aria-hidden>
            {blocks.map((b) => <li key={b.key}><span className="swatch" style={{ background: b.color }} />{b.name}</li>)}
          </ul>
        </>
      )}
      <p className="muted small" style={{ margin: "12px 0 8px" }}>{budget.notes}</p>
      <button className="table-toggle" onClick={() => setTable((t) => !t)}>{table ? "Show chart" : "Show as table"}</button>
    </section>
  );
}
