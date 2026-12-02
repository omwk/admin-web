import type { IntegrationDebugResult } from '#/api/model/integration';

const sampleLimit = 32 * 1024;
const encoder = new TextEncoder();

function sampleBytes(value: unknown): number {
  return encoder.encode(JSON.stringify(value, null, 2)).length;
}

function trimSample(
  value: unknown,
  fits: (candidate: unknown) => boolean,
): unknown {
  if (value === null || typeof value !== 'object') return undefined;

  const entries = Object.entries(value);
  const makeValue = (prefix: [string, unknown][]) =>
    Array.isArray(value)
      ? prefix.map(([, item]) => item)
      : Object.fromEntries(prefix);

  let low = 0;
  let high = entries.length;
  while (low < high) {
    const count = Math.ceil((low + high) / 2);
    if (fits(makeValue(entries.slice(0, count)))) low = count;
    else high = count - 1;
  }

  const prefix = entries.slice(0, low);
  const next = entries[low];
  if (next && !Array.isArray(value)) {
    const [key, child] = next;
    const withChild = (candidate: unknown) =>
      makeValue([...prefix, [key, candidate]]);
    // Descend through object fields, keeping array items intact.
    if (
      child !== null &&
      typeof child === 'object' &&
      fits(withChild(Array.isArray(child) ? [] : {}))
    ) {
      const partial = trimSample(child, (candidate) =>
        fits(withChild(candidate)),
      );
      if (partial !== undefined) return withChild(partial);
    }
  }
  return prefix.length === 0 ? undefined : makeValue(prefix);
}

type ResponseSample =
  | { bytes: number; kind: 'ready'; truncated: boolean; value: unknown }
  | { kind: 'too-large' };

export function prepareResponseSample(
  result: IntegrationDebugResult,
): ResponseSample | undefined {
  if (result.status_code < 200 || result.status_code >= 300) return undefined;

  let value = result.response;
  if (value === undefined) {
    const text = result.response_text;
    if (text === undefined) return undefined;
    try {
      value = JSON.parse(text);
    } catch {
      if (result.truncated || encoder.encode(text).length > sampleLimit)
        return { kind: 'too-large' };
      return undefined;
    }
  }

  const bytes = sampleBytes(value);
  if (bytes <= sampleLimit)
    return { bytes, kind: 'ready', truncated: false, value };

  const prefix = trimSample(
    value,
    (candidate) => sampleBytes(candidate) <= sampleLimit,
  );
  if (prefix === undefined) return { kind: 'too-large' };
  return {
    bytes: sampleBytes(prefix),
    kind: 'ready',
    truncated: true,
    value: prefix,
  };
}
