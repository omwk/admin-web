import type {
  GatewayMethod,
  GatewayRouteInput,
  GatewayRouteType,
} from '#/api/model/gateway';
import type { IntegrationEndpoint } from '#/api/model/integration';

export type GatewayRouteDraft = Omit<
  GatewayRouteInput,
  'method' | 'price_cents' | 'route_type' | 'units_per_call'
> & {
  endpoint_id?: number;
  integration_id?: number;
  method: '' | GatewayMethod;
  price_cents: null | number;
  route_type: GatewayRouteType;
  units_per_call: null | number;
};

export const gatewayCapabilities = [
  {
    capability: 'order.status',
    label: '订单状态查询',
    method: 'GET' as const,
    path: '/open/v1/orders/:id/status',
    route_group: 'orders',
  },
  {
    capability: 'usage.read',
    label: '用量查询',
    method: 'GET' as const,
    path: '/open/v1/usage',
    route_group: 'usage',
  },
];

export function emptyGatewayRouteDraft(): GatewayRouteDraft {
  const capability = gatewayCapabilities[0];
  if (!capability) throw new Error('没有可用的网关 capability');
  return {
    billing_mode: 'free',
    capability: capability.capability,
    code: capability.capability,
    currency: 'CNY',
    route_type: 'builtin',
    method: capability.method,
    name: '',
    path: capability.path,
    price_cents: null,
    route_group: capability.route_group,
    status: 'enabled',
    units_per_call: null,
    visibility: 'public',
  };
}

export function applyGatewayRouteType(
  draft: GatewayRouteDraft,
  routeType: GatewayRouteType,
) {
  draft.route_type = routeType;
  delete draft.integration_id;
  delete draft.endpoint_id;
  if (routeType === 'proxy') {
    draft.capability = '';
    draft.code = '';
    draft.method = '';
    draft.path = '';
    draft.route_group = '';
    return;
  }

  const capability = gatewayCapabilities[0];
  if (!capability) throw new Error('没有可用的网关 capability');
  applyGatewayCapability(draft, capability.capability);
}

export function applyGatewayCapability(
  draft: GatewayRouteDraft,
  capability: string,
) {
  const definition = gatewayCapabilities.find(
    (item) => item.capability === capability,
  );
  if (!definition) return;
  draft.capability = definition.capability;
  draft.code = definition.capability;
  draft.method = definition.method;
  draft.path = definition.path;
  draft.route_group = definition.route_group;
}

export function suggestProxyRoutePath(endpointCode: string) {
  return `/open/v1/${endpointCode}`;
}

export function validateProxyPathParameters(
  routePath: string,
  endpointPath: string,
) {
  const routeParameters = new Set(
    [...routePath.matchAll(/:([A-Za-z0-9_]+)/g)].map((match) => match[1]),
  );
  const endpointParameters = new Set(
    [...endpointPath.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]),
  );
  const missing = [...endpointParameters].filter(
    (name) => !routeParameters.has(name),
  );
  if (missing.length > 0) {
    return `对外路径缺少端点路径参数：${missing.map((name) => `:${name}`).join('、')}`;
  }

  const extra = [...routeParameters].filter(
    (name) => !endpointParameters.has(name),
  );
  if (extra.length > 0) return '端点不接受该路径参数';
  return '';
}

export function validateGatewayRoute(
  draft: GatewayRouteDraft,
  endpoint?: IntegrationEndpoint,
) {
  if (draft.route_type === 'proxy' && draft.integration_id === undefined)
    return '请选择接入定义';
  if (draft.route_type === 'proxy' && draft.endpoint_id === undefined)
    return '请选择可用端点';
  if (!draft.code.trim()) return '请填写路由 code';
  if (!draft.name.trim()) return '请填写路由名称';
  if (draft.route_type === 'proxy') {
    if (!endpoint) return '请选择可用端点';
    if (!draft.method) return '端点方法不能为空';
    if (draft.method !== endpoint.method) return '路由方法必须与端点方法一致';
    if (draft.capability !== draft.code)
      return '代理路由 capability 必须与 code 一致';
    if (!draft.path.trim().startsWith('/open/v1/'))
      return '代理路由路径必须以 /open/v1/ 开头';
    const pathParameterError = validateProxyPathParameters(
      draft.path,
      endpoint.path,
    );
    if (pathParameterError) return pathParameterError;
  } else {
    if (!draft.capability.trim()) return '请填写 capability';
    if (
      !gatewayCapabilities.some((item) => item.capability === draft.capability)
    )
      return '请选择已登记的 capability';
    if (draft.code !== draft.capability)
      return '路由 code 必须与已登记的 capability 一致';
    if (!draft.path.trim().startsWith('/open/'))
      return '路由路径必须以 /open/ 开头';
  }
  if (
    draft.billing_mode === 'per_call' &&
    draft.currency.trim().toUpperCase() !== 'CNY'
  )
    return '按量计费币种必须是 CNY';
  if (!draft.route_group.trim()) return '请填写路由分组';
  if (!draft.currency.trim()) return '请填写币种';
  if (draft.billing_mode === 'per_call') {
    if (
      !Number.isSafeInteger(draft.price_cents) ||
      (draft.price_cents ?? 0) <= 0
    )
      return '按量计费价格必须是大于 0 的整数分';
    if (
      !Number.isSafeInteger(draft.units_per_call) ||
      (draft.units_per_call ?? 0) <= 0
    )
      return '每次用量必须是大于 0 的整数';
  }
  return '';
}

export function normalizeGatewayRoute(
  draft: GatewayRouteDraft,
): GatewayRouteInput {
  if (!draft.method) throw new Error('端点方法不能为空');
  const proxy = draft.route_type === 'proxy';
  return {
    billing_mode: draft.billing_mode,
    capability: proxy ? draft.code.trim() : draft.capability.trim(),
    code: draft.code.trim(),
    currency: draft.currency.trim().toUpperCase(),
    ...(proxy
      ? {
          endpoint_id: draft.endpoint_id,
          integration_id: draft.integration_id,
        }
      : {}),
    method: draft.method,
    name: draft.name.trim(),
    path: draft.path.trim(),
    price_cents:
      draft.billing_mode === 'per_call' ? (draft.price_cents ?? 0) : 0,
    route_group: draft.route_group.trim(),
    route_type: draft.route_type,
    status: draft.status,
    units_per_call:
      draft.billing_mode === 'per_call' ? (draft.units_per_call ?? 1) : 1,
    visibility: draft.visibility,
  };
}
