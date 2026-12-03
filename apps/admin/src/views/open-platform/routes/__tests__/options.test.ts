import type { GatewayRouteDraft } from '../options';

import type { GatewayRoute } from '#/api/model/gateway';
import type { IntegrationEndpoint } from '#/api/model/integration';

import { describe, expect, it } from 'vitest';

import {
  applyGatewayCapability,
  applyGatewayRouteType,
  gatewayCapabilities,
  normalizeGatewayRoute,
  suggestProxyRoutePath,
  validateGatewayRoute,
  validateProxyPathParameters,
} from '../options';

const route: GatewayRouteDraft = {
  billing_mode: 'per_call',
  capability: 'order.status',
  code: 'order.status',
  currency: 'CNY',
  method: 'GET',
  name: '订单状态',
  path: '/open/v1/orders/:id/status',
  route_type: 'builtin',
  price_cents: 10,
  route_group: 'orders',
  status: 'enabled',
  units_per_call: 1,
  visibility: 'public',
};

describe('gateway route options', () => {
  it('requires an open path and per-call positive integer price and units', () => {
    expect(validateGatewayRoute(route)).toBe('');
    expect(validateGatewayRoute({ ...route, path: '/v1/orders' })).toContain(
      '/open/',
    );
    expect(validateGatewayRoute({ ...route, price_cents: 0 })).toContain(
      '价格必须',
    );
    expect(validateGatewayRoute({ ...route, units_per_call: 0 })).toContain(
      '每次用量',
    );
  });

  it('clears per-call-only fields for other billing modes', () => {
    const normalized = normalizeGatewayRoute({
      ...route,
      billing_mode: 'free',
    });
    expect(normalized.price_cents).toBe(0);
    expect(normalized.units_per_call).toBe(1);
    expect(normalized.currency).toBe('CNY');
  });

  it('requires CNY for per-call routes', () => {
    expect(validateGatewayRoute({ ...route, currency: 'USD' })).toContain(
      '币种必须是 CNY',
    );
  });

  it('uses only backend-registered capabilities and synchronizes route fields', () => {
    const draft = { ...route, capability: '', path: '', route_group: '' };
    applyGatewayCapability(draft, 'usage.read');
    expect(draft).toMatchObject({
      capability: 'usage.read',
      code: 'usage.read',
      method: 'GET',
      path: '/open/v1/usage',
      route_group: 'usage',
    });
    expect(gatewayCapabilities.map((item) => item.capability)).toEqual([
      'order.status',
      'usage.read',
    ]);
    expect(
      validateGatewayRoute({ ...route, capability: 'usage.read' }),
    ).toContain('code 必须');
  });

  it('keeps list rows typed with server version for optimistic updates', () => {
    const record: GatewayRoute = {
      ...route,
      currency: 'CNY',
      id: 5,
      method: route.method || 'GET',
      version: 2,
    };
    expect(record.version).toBe(2);
  });

  it('does not include server-owned fields in the route write payload', () => {
    const editedDraft = {
      ...route,
      id: 5,
      version: 2,
    } as GatewayRouteDraft & { id: number; version: number };
    const input = normalizeGatewayRoute(editedDraft);
    expect(input).not.toHaveProperty('id');
    expect(input).not.toHaveProperty('version');
    expect(Object.keys(input).toSorted()).toEqual(
      [
        'billing_mode',
        'capability',
        'code',
        'currency',
        'method',
        'name',
        'path',
        'price_cents',
        'route_group',
        'route_type',
        'status',
        'units_per_call',
        'visibility',
      ].toSorted(),
    );
  });

  it('clears the inactive selection when switching route types', () => {
    const draft = { ...route, integration_id: 32, endpoint_id: 25 };
    applyGatewayRouteType(draft, 'proxy');
    expect(draft).toMatchObject({
      capability: '',
      code: '',
      method: '',
      route_type: 'proxy',
    });
    applyGatewayRouteType(draft, 'builtin');
    expect(draft).toMatchObject({
      capability: 'order.status',
      code: 'order.status',
      route_type: 'builtin',
    });
    expect(draft).not.toHaveProperty('endpoint_id');
    expect(draft).not.toHaveProperty('integration_id');
  });

  it('normalizes proxy payloads with capability matching code', () => {
    const proxyDraft: GatewayRouteDraft = {
      ...route,
      capability: 'jiexi',
      code: 'jiexi',
      endpoint_id: 25,
      integration_id: 32,
      method: 'GET',
      path: '/open/v1/jiexi',
      route_type: 'proxy',
    };
    expect(normalizeGatewayRoute(proxyDraft)).toMatchObject({
      capability: 'jiexi',
      code: 'jiexi',
      endpoint_id: 25,
      integration_id: 32,
      method: 'GET',
      path: '/open/v1/jiexi',
      route_type: 'proxy',
    });
    const builtInPayload = normalizeGatewayRoute(route);
    expect(builtInPayload.route_type).toBe('builtin');
    expect(builtInPayload).not.toHaveProperty('endpoint_id');
    expect(builtInPayload).not.toHaveProperty('integration_id');
  });

  it('suggests a proxy path and validates named path parameter mapping', async () => {
    expect(suggestProxyRoutePath('jiexi')).toBe('/open/v1/jiexi');
    expect(
      validateProxyPathParameters('/open/v1/order/:id', '/orders/{id}'),
    ).toBe('');
    expect(
      validateProxyPathParameters('/open/v1/order', '/orders/{id}'),
    ).toContain(':id');
    expect(validateProxyPathParameters('/open/v1/order/:slug', '/orders')).toBe(
      '端点不接受该路径参数',
    );
  });

  it('validates proxy endpoint, method, and public path', () => {
    const endpoint: IntegrationEndpoint = {
      code: 'jiexi',
      id: 25,
      integration_id: 32,
      method: 'GET',
      name: '解析',
      pagination_mode: 'none',
      parameters: [],
      path: '/api/jiexi.php',
      status: 'active',
    };
    const proxyDraft: GatewayRouteDraft = {
      ...route,
      capability: 'jiexi',
      code: 'jiexi',
      endpoint_id: 25,
      integration_id: 32,
      method: 'GET',
      path: '/open/v1/jiexi',
      route_type: 'proxy',
    };
    expect(validateGatewayRoute(proxyDraft, endpoint)).toBe('');
    expect(
      validateGatewayRoute({ ...proxyDraft, method: 'HEAD' }, endpoint),
    ).toContain('方法必须');
    expect(
      validateGatewayRoute({ ...proxyDraft, path: '/open/v2/jiexi' }, endpoint),
    ).toContain('/open/v1/');
    expect(
      validateGatewayRoute(
        { ...proxyDraft, endpoint_id: undefined },
        undefined,
      ),
    ).toContain('端点');
  });
});
