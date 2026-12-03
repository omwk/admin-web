import type { IntegrationParameter } from '#/api/model/integration';

const pathParameter = /(?<=\/):([A-Za-z0-9_]+)(?=\/|$)/g;

export interface TryQueryRow {
  description?: string;
  id: number;
  name: string;
  required?: boolean;
  value: string;
}

export function tryPathParameters(path: string) {
  return [
    ...new Set(
      [...path.matchAll(pathParameter)].map(([segment]) => segment.slice(1)),
    ),
  ];
}

export function resolveTryPath(path: string, values: Record<string, string>) {
  return path.replaceAll(pathParameter, (_segment, name: string) => {
    const value = values[name]?.trim();
    if (!value) throw new Error(`请填写路径参数：${name}`);
    if (value === '.' || value === '..')
      throw new Error(`路径参数 ${name} 不能是 . 或 ..`);
    return encodeURIComponent(value);
  });
}

export function buildTryQuery(rows: TryQueryRow[], proxy: boolean) {
  const query = new Map<string, string>();
  for (const [index, row] of rows.entries()) {
    const name = row.name.trim();
    const value = row.value.trim();
    if (row.required && !value)
      throw new Error(`请填写必填 Query 参数：${name}`);
    if ((!name && !value) || (proxy && !value)) continue;
    if (!name) throw new Error(`请填写第 ${index + 1} 行 Query 参数名`);
    if (query.has(name)) throw new Error(`Query 参数名重复：${name}`);
    query.set(name, value);
  }
  return Object.fromEntries(query);
}

function bodyExampleValue(example: string, type: IntegrationParameter['type']) {
  if (type === 'boolean' && /^(?:false|true)$/i.test(example.trim()))
    return example.trim().toLowerCase() === 'true';
  if ((type === 'integer' || type === 'number') && example.trim()) {
    const number = Number(example);
    if (
      type === 'integer'
        ? Number.isSafeInteger(number)
        : Number.isFinite(number)
    )
      return number;
  }
  return example;
}

export function tryBodyExample(parameters: IntegrationParameter[]) {
  const entries = parameters.flatMap(({ example, in: location, name, type }) =>
    location === 'body' && example !== undefined
      ? [[name, bodyExampleValue(example, type)] as const]
      : [],
  );
  return entries.length > 0
    ? JSON.stringify(Object.fromEntries(entries), null, 2)
    : '';
}

export function parseTryBody(
  text: string,
): { error: string; value?: never } | { error?: never; value: unknown } {
  if (!text.trim()) return { value: undefined };
  try {
    const value: unknown = JSON.parse(text);
    return { value };
  } catch (error) {
    const reason = error instanceof SyntaxError ? error.message : '语法错误';
    const line = /\bline\s+(\d+)/i.exec(reason)?.[1];
    const position = /\bposition\s+(\d+)/i.exec(reason)?.[1];
    const lineNumber =
      line ??
      (position === undefined
        ? undefined
        : text.slice(0, Number(position)).split(/\r\n|[\n\r]/).length);
    const location = lineNumber === undefined ? '' : `第 ${lineNumber} 行，`;
    return { error: `Body 必须是有效 JSON（${location}${reason}）` };
  }
}
