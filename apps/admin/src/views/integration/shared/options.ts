import type {
  IntegrationAuthType,
  IntegrationCredentials,
  IntegrationParameter,
} from '#/api/model/integration';

export const authOptions: { label: string; value: IntegrationAuthType }[] = [
  { label: '无认证', value: 'none' },
  { label: 'API Key', value: 'api_key' },
  { label: 'Bearer Token', value: 'bearer' },
  { label: 'Basic Auth', value: 'basic' },
  { label: 'OAuth 2.0 Client', value: 'oauth2_client' },
];

export function credentialFields(authType: IntegrationAuthType): string[] {
  switch (authType) {
    case 'api_key': {
      return ['location', 'name', 'value'];
    }
    case 'basic': {
      return ['username', 'password'];
    }
    case 'bearer': {
      return ['token'];
    }
    case 'oauth2_client': {
      return ['token_url', 'client_id', 'client_secret', 'scope'];
    }
    default: {
      return [];
    }
  }
}

export function emptyCredentials(
  authType: IntegrationAuthType,
): IntegrationCredentials {
  return Object.fromEntries(
    credentialFields(authType).map((field) => [field, '']),
  );
}

export function validateCredentials(
  authType: IntegrationAuthType,
  credentials: IntegrationCredentials,
): string {
  const missing = credentialFields(authType).filter(
    (field) => !credentials[field]?.trim(),
  );
  return missing.length > 0 ? `请填写必填凭据：${missing.join('、')}` : '';
}

export function validateEndpointParameters(
  parameters: IntegrationParameter[],
): string {
  const names = parameters.map(({ in: location, name }) =>
    location === 'path' ? name : name.trim(),
  );
  if (names.some((name) => !name)) return '参数名称不能为空';
  if (new Set(names).size !== names.length) return '参数名称不能重复';
  return '';
}

export function parseJsonTemplate(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  JSON.parse(trimmed);
  return trimmed;
}

export function endpointDebugValues(
  parameters: IntegrationParameter[],
  values: Record<string, boolean | number | string | undefined>,
): Record<string, boolean | number | string> {
  const result: Record<string, boolean | number | string> = Object.create(null);
  for (const { name, type } of parameters) {
    const value = values[name];
    if (value === undefined || value === '') continue;
    if (type === 'number' || type === 'integer') {
      const numberValue = typeof value === 'number' ? value : Number(value);
      if (Number.isFinite(numberValue)) result[name] = numberValue;
    } else if (type === 'boolean') {
      result[name] = value === true || value === 'true';
    } else {
      result[name] = String(value);
    }
  }
  return result;
}
