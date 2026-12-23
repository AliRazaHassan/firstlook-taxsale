export function money(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

export function pct(n: number | null | undefined, digits = 1): string {
  if (n == null || Number.isNaN(n)) return "—";
  return `${(n * 100).toFixed(digits)}%`;
}

/** "3", "3%", " 2.5 % " → 0.03 / 0.025; empty → null; anything else → NaN (caller shows an error). */
export function parsePercentInput(text: string): number | null {
  const cleaned = text.replace(/[%\s]/g, "");
  if (!cleaned) return null;
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return Number.NaN;
  return Number(cleaned) / 100;
}

/** 0.03 with 12-month periods → "3% a year"; 0.015 with 6 → "1.5% per 6 months". */
export function rateText(ratePct: number, periodMonths: number): string {
  const value = `${+(ratePct * 100).toFixed(3)}%`;
  return periodMonths === 12 ? `${value} a year` : `${value} per ${periodMonths} months`;
}
