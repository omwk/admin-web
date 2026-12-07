export function parseCents(
  value: string,
  allowZero = false,
): number | undefined {
  const normalized = value.trim();
  const match = /^(?:\d+)(?:\.\d{1,2})?$/.exec(normalized);
  if (!match) return undefined;

  const [whole = '', fraction = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && (allowZero ? cents >= 0 : cents > 0)
    ? cents
    : undefined;
}

export function formatCents(cents: number): string {
  return (cents / 100).toFixed(2);
}
