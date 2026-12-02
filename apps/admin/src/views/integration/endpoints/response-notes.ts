export interface ResponseNoteRow {
  description: string;
  path: string;
}

export function responseNoteRows(
  notes?: Record<string, string>,
): ResponseNoteRow[] {
  if (!notes) return [];
  return Object.entries(notes)
    .toSorted(([left], [right]) => {
      if (left < right) return -1;
      if (left > right) return 1;
      return 0;
    })
    .map(([path, description]) => ({ description, path }));
}

export function extractResponseNoteRows(
  sample: unknown,
  rows: ResponseNoteRow[],
): ResponseNoteRow[] {
  const example: unknown = Array.isArray(sample) ? sample[0] : sample;
  if (
    example === null ||
    typeof example !== 'object' ||
    Array.isArray(example)
  ) {
    return [];
  }
  const existing = new Set(rows.map(({ path }) => path));
  return Object.keys(example)
    .filter((path) => !existing.has(path))
    .map((path) => ({ description: '', path }));
}
