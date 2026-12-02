import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createIntegrationApi,
  debugIntegrationEndpointApi,
  getIntegrationCallsApi,
  getIntegrationEndpointApi,
  getIntegrationEndpointsApi,
  getIntegrationsApi,
  revealIntegrationCredentialsApi,
  updateIntegrationCredentialsApi,
} from '../core/integration';

const get = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
const put = vi.hoisted(() => vi.fn());
vi.mock('#/api/request', () => ({ requestClient: { get, post, put } }));

beforeEach(() => vi.clearAllMocks());

describe('integration requests', () => {
  it('uses paged definitions and endpoint resources', async () => {
    const params = { page: 2, page_size: 10 };
    await getIntegrationsApi(params);
    await getIntegrationEndpointsApi(41);
    await getIntegrationEndpointApi(41, 77);
    expect(get).toHaveBeenCalledWith('/admin/integrations', {
      params,
      preserveBusinessMessage: true,
      silent: true,
    });
    expect(get).toHaveBeenCalledWith('/admin/integrations/41/endpoints', {
      preserveBusinessMessage: true,
      silent: true,
    });
    expect(get).toHaveBeenCalledWith('/admin/integrations/41/endpoints/77', {
      preserveBusinessMessage: true,
      silent: true,
    });
  });

  it('posts credentials only to the scoped create and update operations', async () => {
    const credentials = { token: 'ephemeral-value' };
    const input = {
      auth_type: 'bearer' as const,
      base_url: 'https://example.test',
      credentials,
      name: '验收接入',
      qps_limit: 5,
      retry_max: 1,
      status: 'active' as const,
      timeout_ms: 5000,
    };
    await createIntegrationApi(input);
    await updateIntegrationCredentialsApi(41, credentials);
    expect(post).toHaveBeenCalledWith('/admin/integrations', input, {
      preserveBusinessMessage: true,
      silent: true,
    });
    expect(put).toHaveBeenCalledWith(
      '/admin/integrations/41/credentials',
      { credentials },
      { preserveBusinessMessage: true, silent: true },
    );
  });

  it('reveals credentials without allowing response caching', async () => {
    await revealIntegrationCredentialsApi(41);
    expect(post).toHaveBeenCalledWith(
      '/admin/integrations/41/credentials/reveal',
      undefined,
      {
        headers: { 'Cache-Control': 'no-store' },
        preserveBusinessMessage: true,
        silent: true,
      },
    );
  });

  it('sends only declared debug values and query-based log filters', async () => {
    const values = { order_id: 'A-1' };
    const query = { from: '2026-11-28T00:00:00.000Z', page: 1, page_size: 20 };
    await debugIntegrationEndpointApi(41, 77, values);
    await getIntegrationCallsApi(query);
    expect(post).toHaveBeenCalledWith(
      '/admin/integrations/41/endpoints/77/debug',
      { values },
      { preserveBusinessMessage: true, silent: true },
    );
    expect(get).toHaveBeenCalledWith('/admin/integration-calls', {
      params: query,
      preserveBusinessMessage: true,
      silent: true,
    });
  });
});
