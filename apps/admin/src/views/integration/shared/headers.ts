import type { IntegrationHeaders } from '#/api/model/integration';

export interface HeaderRow {
  name: string;
  value: string;
}

export const MAX_HEADER_ROWS = 20;

export const reservedHeaders = new Set([
  'authorization',
  'connection',
  'content-length',
  'cookie',
  'host',
  'set-cookie',
  'transfer-encoding',
]);

export function isCredentialHeader(name: string) {
  return /(?:^|[-_])(?:api[-_]?key|token|secret|password)(?:$|[-_])|^proxy-authorization$/i.test(
    name,
  );
}

export function headerRows(headers?: IntegrationHeaders): HeaderRow[] {
  return Object.entries(headers ?? {}).map(([name, value]) => ({
    name,
    value,
  }));
}

export function invalidHeader(name: string, value: string) {
  if (!/^[!#$%&'*+.\d^_`a-z|~-]{1,64}$/i.test(name)) return '头名格式无效';
  if (/[\r\n]/.test(value)) return '头值不能包含换行';
  if (new TextEncoder().encode(value).length > 1024)
    return '头值不能超过 1024 字节';
  return '';
}

export function collectHeaders(rows: HeaderRow[]) {
  const entries = new Map<string, [string, string]>();
  const fail = (error: string) => ({
    error,
    headers: {} as IntegrationHeaders,
  });
  if (rows.length > MAX_HEADER_ROWS) return fail('请求头最多允许 20 条');
  for (const { name: rawName, value } of rows) {
    const name = rawName.trim();
    if (!name && !value.trim()) continue;
    if (!name) return fail('请填写请求头名称');
    const key = name.toLowerCase();
    if (entries.has(key)) return fail(`请求头 ${name} 名称重复（忽略大小写）`);
    const formatError = invalidHeader(name, value);
    if (formatError) return fail(`请求头 ${name}：${formatError}`);
    if (isCredentialHeader(name))
      return fail(`请求头 ${name} 请使用接入的认证配置`);
    // The backend owns reserved-name validation and returns its business message.
    entries.set(key, [name, value]);
  }
  return { error: '', headers: Object.fromEntries(entries.values()) };
}
