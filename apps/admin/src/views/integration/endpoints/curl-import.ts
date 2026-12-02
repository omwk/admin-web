import type { HeaderRow } from '../shared/headers';

import type {
  IntegrationMethod,
  IntegrationParameter,
  IntegrationParameterType,
} from '#/api/model/integration';

import {
  invalidHeader,
  isCredentialHeader,
  MAX_HEADER_ROWS,
  reservedHeaders,
} from '../shared/headers';

export interface CurlImport {
  bodyTemplate?: string;
  headers: HeaderRow[];
  method: IntegrationMethod;
  origin: string;
  parameters: IntegrationParameter[];
  path: string;
  warnings: string[];
}

export const endpointMethods: IntegrationMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
];
export const bodyMethods: IntegrationMethod[] = ['POST', 'PUT', 'PATCH'];

const formBodyWarning =
  '请求体为表单编码，系统仅支持 JSON 模板，已跳过请求体导入';
const ansiEscapes = new Map([
  ["'", "'"],
  ['"', '"'],
  ['\\', '\\'],
  ['a', '\u0007'],
  ['b', '\b'],
  ['e', '\u001B'],
  ['f', '\f'],
  ['n', '\n'],
  ['r', '\r'],
  ['t', '\t'],
  ['v', '\v'],
]);

function tokenize(source: string) {
  const tokens: string[] = [];
  let token = '';
  let started = false;
  let quote: 'ansi' | 'double' | 'single' | undefined;

  for (let index = 0; index < source.length; index += 1) {
    const character = source.charAt(index);
    const next = source.charAt(index + 1);
    if (character === '\\' && quote !== 'single') {
      if (next === '\n' || (next === '\r' && source[index + 2] === '\n')) {
        index += next === '\r' ? 2 : 1;
        continue;
      }
      if (!next) throw new Error('curl 命令以未完成的转义结尾');
      if (quote === 'ansi') {
        const numeric =
          /^(?:x([\da-fA-F]{1,2})|u([\da-fA-F]{4})|U([\da-fA-F]{8})|([0-7]{1,3}))/.exec(
            source.slice(index + 1, index + 10),
          );
        if (numeric) {
          const code = Number.parseInt(
            numeric[1] ?? numeric[2] ?? numeric[3] ?? numeric[4] ?? '',
            numeric[4] === undefined ? 16 : 8,
          );
          if (code > 1_114_111) throw new Error('curl 命令包含无效的字符转义');
          token += String.fromCodePoint(code);
          index += numeric[0].length;
        } else {
          token += ansiEscapes.get(next) ?? `\\${next}`;
          index += 1;
        }
        continue;
      }
      if (quote !== 'double' || /["\\$\u0060]/.test(next)) {
        token += next;
        started = true;
        index += 1;
        continue;
      }
    }

    if (quote) {
      if (character === (quote === 'double' ? '"' : "'")) quote = undefined;
      else token += character;
    } else if (character === '$' && next === "'") {
      quote = 'ansi';
      started = true;
      index += 1;
    } else if (character === "'" || character === '"') {
      quote = character === "'" ? 'single' : 'double';
      started = true;
    } else if (/\s/.test(character)) {
      if (started) tokens.push(token);
      token = '';
      started = false;
    } else {
      token += character;
      started = true;
    }
  }
  if (quote) throw new Error('curl 命令中有未闭合的引号');
  if (started) tokens.push(token);
  return tokens;
}

const valueOptions = new Set([
  '--cookie',
  '--data',
  '--data-binary',
  '--data-raw',
  '--data-urlencode',
  '--form',
  '--form-string',
  '--header',
  '--max-time',
  '--output',
  '--referer',
  '--request',
  '--url',
  '--user',
  '--user-agent',
  '-A',
  '-b',
  '-d',
  '-e',
  '-F',
  '-H',
  '-o',
  '-u',
  '-X',
]);
const ignoredOptions = new Set([
  '--compressed',
  '--fail',
  '--location',
  '--show-error',
  '--silent',
  '-L',
  '-s',
  '-S',
  '-sS',
]);

function splitOption(token: string): [string, string?] {
  const equals = token.indexOf('=');
  if (token.startsWith('--') && equals > 0)
    return [token.slice(0, equals), token.slice(equals + 1)];
  if (token.length > 2 && valueOptions.has(token.slice(0, 2)))
    return [token.slice(0, 2), token.slice(2)];
  return [token];
}

function readUrl(value: string) {
  if (!/^https?:\/\//i.test(value)) return undefined;
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

function parameterType(value: string): IntegrationParameterType {
  if (/^(?:false|true)$/i.test(value)) return 'boolean';
  if (
    /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) &&
    Number.isFinite(Number(value))
  )
    return 'number';
  return 'string';
}

function importHeader(
  input: string,
  headers: Map<string, HeaderRow>,
  warnings: Set<string>,
) {
  const separator = input.indexOf(':');
  if (separator <= 0) {
    warnings.add('跳过无法识别的请求头，-H 需要使用「头名: 值」格式');
    return;
  }
  const name = input.slice(0, separator).trim();
  const value = input.slice(separator + 1).replaceAll(/^[ \t]+|[ \t]+$/g, '');
  const key = name.toLowerCase();
  const error = invalidHeader(name, value);
  if (error) {
    warnings.add(`跳过格式无效的请求头：${error}`);
  } else if (reservedHeaders.has(key)) {
    warnings.add(`跳过保留请求头 ${name}，认证信息请使用接入的认证配置`);
  } else if (isCredentialHeader(name)) {
    warnings.add(
      `跳过密钥请求头 ${name}，建议用 API Key 认证配置，避免明文存储`,
    );
  } else if (headers.has(key)) {
    warnings.add(`重复请求头仅导入首项：${name}`);
  } else if (headers.size >= MAX_HEADER_ROWS) {
    warnings.add('请求头最多导入 20 条，已跳过超出的请求头');
  } else {
    headers.set(key, { name, value });
  }
}

function importBody(
  method: IntegrationMethod,
  data: string[],
  encodedData: string[],
  warnings: Set<string>,
) {
  if (encodedData.length > 0 && method !== 'GET') {
    warnings.add(formBodyWarning);
    return undefined;
  }
  if (data.length === 0) return undefined;
  const body = data.join('&').trim();
  if (body.includes('=') && !body.includes('{') && !body.includes('[')) {
    warnings.add(formBodyWarning);
    return undefined;
  }
  try {
    const json: unknown = JSON.parse(body);
    if (json !== null && typeof json === 'object') {
      if (bodyMethods.includes(method)) return body;
      warnings.add(`${method} 端点不支持 JSON 请求体，已跳过请求体导入`);
      return undefined;
    }
  } catch {
    // The preview reports unrecognized bodies without displaying their contents.
  }
  warnings.add('无法识别的请求体格式，已跳过请求体导入');
  return undefined;
}

export function parseCurl(source: string): CurlImport {
  if (!source.trim()) throw new Error('请粘贴 curl 命令');
  const [command, ...args] = tokenize(source);
  if (
    command?.toLowerCase() !== 'curl' &&
    command?.toLowerCase() !== 'curl.exe'
  )
    throw new Error('请输入以 curl 开头的命令');
  const warnings = new Set<string>();
  const headers = new Map<string, HeaderRow>();
  const data: string[] = [];
  const encodedData: string[] = [];
  let rawMethod: string | undefined;
  let url: undefined | URL;
  let multipart = false;
  let useGet = false;
  let positionalOnly = false;

  function setUrl(value: string) {
    const parsed = readUrl(value);
    if (!parsed) throw new Error('curl 中没有有效 URL');
    if (url) throw new Error('一次只能导入一个 URL');
    if (parsed.username || parsed.password)
      warnings.add('已跳过 URL 凭据，请使用接入的认证配置');
    url = parsed;
  }

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index] ?? '';
    if (!positionalOnly && token === '--') {
      positionalOnly = true;
      continue;
    }
    if (positionalOnly || !token.startsWith('-')) {
      if (readUrl(token)) setUrl(token);
      else warnings.add('已跳过无法识别的额外文本');
      continue;
    }
    const [option, attachedValue] = splitOption(token);
    if (ignoredOptions.has(option)) continue;
    if (option === '-G' || option === '--get') {
      useGet = true;
      continue;
    }
    if (!valueOptions.has(option)) {
      warnings.add(
        /^--[a-z][\w-]*$/i.test(option)
          ? `已跳过不支持的 curl 选项 ${option}`
          : '已跳过不支持的 curl 选项',
      );
      continue;
    }
    const value = attachedValue ?? args[++index];
    if (value === undefined) throw new Error(`${option} 缺少参数`);
    switch (option) {
      case '--request':
      case '-X': {
        rawMethod = value;
        break;
      }
      case '--url': {
        setUrl(value);
        break;
      }
      case '--header':
      case '-H': {
        importHeader(value, headers, warnings);
        break;
      }
      case '--data-urlencode': {
        encodedData.push(value);
        break;
      }
      case '--data':
      case '--data-binary':
      case '--data-raw':
      case '-d': {
        data.push(value);
        break;
      }
      case '--form':
      case '--form-string':
      case '-F': {
        multipart = true;
        warnings.add('multipart 暂不支持，已跳过请求体导入');
        break;
      }
      case '--user':
      case '-u': {
        warnings.add('已跳过 -u，请改用接入凭据的 Basic 认证');
        break;
      }
      case '--cookie':
      case '-b': {
        warnings.add('已跳过 Cookie，请使用接入的认证配置');
        break;
      }
      default: {
        warnings.add(`已跳过不支持的 curl 选项 ${option}`);
      }
    }
  }

  if (!url) throw new Error('curl 中没有有效 URL');
  const hasBody = multipart || data.length > 0 || encodedData.length > 0;
  const wantedMethod =
    rawMethod?.toUpperCase() ?? (hasBody && !useGet ? 'POST' : 'GET');
  const method = endpointMethods.find(
    (candidate) => candidate === wantedMethod,
  );
  if (!method) throw new Error('端点仅支持 GET、POST、PUT、PATCH、DELETE 方法');

  const query = new URLSearchParams(url.search);
  if (method === 'GET') {
    for (const entry of encodedData) {
      if (entry.startsWith('@') || /^[^=]+@[^=]*$/.test(entry)) {
        warnings.add('已跳过 --data-urlencode 文件引用');
        continue;
      }
      const equals = entry.indexOf('=');
      if (equals <= 0) {
        warnings.add('已跳过没有参数名称的 --data-urlencode 项');
        continue;
      }
      // curl encodes the value as provided. The name is already URL encoded.
      const name = new URLSearchParams(`${entry.slice(0, equals)}=`)
        .keys()
        .next().value;
      if (name) query.append(name, entry.slice(equals + 1));
    }
  }
  const parameters = new Map<string, IntegrationParameter>();
  for (const [name, example] of query) {
    if (!name.trim()) {
      warnings.add('已跳过没有名称的查询参数');
    } else if (parameters.has(name)) {
      warnings.add(`重复参数已合并，仅保留第一个值：${name}`);
    } else {
      parameters.set(name, {
        example,
        in: 'query',
        name,
        required: false,
        type: parameterType(example),
      });
    }
  }
  return {
    bodyTemplate: multipart
      ? undefined
      : importBody(method, data, encodedData, warnings),
    headers: [...headers.values()],
    method,
    origin: url.origin,
    parameters: [...parameters.values()],
    path: url.pathname,
    warnings: [...warnings],
  };
}
