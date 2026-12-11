// Pure helpers for the portfolio summary. No DOM, no network.

// Share of value as a label that never reads 0% or 100% when both sides hold something.
export function shareLabel(part, total) {
  if (!total || part <= 0) return '0%';
  if (part >= total) return '100%';
  const p = part / total * 100;
  if (p < 0.01) return '<0.01%';
  if (p > 99.99) return '>99.99%';
  if (p < 1 || p > 99) return `${+p.toFixed(2)}%`;
  return `${Math.round(p)}%`;
}

// Ring fill in percent: a visible sliver for any exposed value, a visible gap for any hidden value.
export function ringFill(exp, safe) {
  const total = exp + safe;
  if (!total) return 0;
  const p = exp / total * 100;
  return exp > 0 && safe > 0 ? Math.min(98, Math.max(2, p)) : p;
}
