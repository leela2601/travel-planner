const formatters = new Map<string, Intl.NumberFormat>();

/** Currency amount. Whole units by default; `exact` keeps the currency's usual decimals. */
export function money(amount: number, currency: string, exact = false): string {
  const key = `${currency}:${exact}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      ...(exact ? {} : { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
    });
    formatters.set(key, f);
  }
  return f.format(amount);
}

export const percent = (n: number) => `${Math.round(n * 100)}%`;
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function utc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

/** The date of day `index` (0-based) of a trip, e.g. "Mon, Mar 9". */
export function dayDate(start: string | null, index: number): string | null {
  if (!start) return null;
  const d = new Date(utc(start).getTime() + index * 86_400_000);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** "Mar 9 – 12, 2026", or "4 days" when the dates are flexible. */
export function tripDates(start: string | null, days: number): string {
  if (!start) return plural(days, "day");
  const a = utc(start);
  const b = new Date(a.getTime() + (days - 1) * 86_400_000);
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", timeZone: "UTC" };
  const year = b.getUTCFullYear();
  if (days === 1) return `${a.toLocaleDateString("en-US", opts)}, ${year}`;
  const sameMonth = a.getUTCMonth() === b.getUTCMonth();
  const end = sameMonth ? String(b.getUTCDate()) : b.toLocaleDateString("en-US", opts);
  return `${a.toLocaleDateString("en-US", opts)} – ${end}, ${year}`;
}

export function timeAgo(when: Date | string): string {
  const s = Math.round((Date.now() - new Date(when).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`;
  return new Date(when).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** A Google Maps link: the verified place when we have one, otherwise a search. Never a model-supplied URL. */
export function mapsLink(name: string, area: string, google: { mapsUrl: string | null; placeId: string } | null): string {
  if (google?.mapsUrl?.startsWith("https://")) return google.mapsUrl;
  const params = new URLSearchParams({ api: "1", query: `${name}, ${area}` });
  if (google?.placeId) params.set("query_place_id", google.placeId);
  return `https://www.google.com/maps/search/?${params}`;
}
