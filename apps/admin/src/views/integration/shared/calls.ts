const maximumCallRangeMs = 30 * 24 * 60 * 60 * 1000;

export function isIntegrationCallRangeAllowed(from: number, to: number) {
  return to >= from && to - from <= maximumCallRangeMs;
}
