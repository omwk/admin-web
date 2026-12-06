export function formatPortalMoney(cents: number) {
  return `¥${(cents / 100).toFixed(2)}`;
}

export function yuanToCents(yuan: number | string | undefined) {
  const value = Number(yuan ?? 0);
  if (!Number.isFinite(value) || value < 0) return undefined;
  return Math.round(value * 100);
}

export function formatPortalDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('zh-CN', {
        dateStyle: 'medium',
        timeStyle: 'medium',
      }).format(date);
}

export function formatPortalRate(value: number) {
  return `${(value <= 1 ? value * 100 : value).toFixed(2)}%`;
}
