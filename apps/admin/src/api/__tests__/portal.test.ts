import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createPortalKeyApi,
  getPortalAccountApi,
  getPortalKeyRoutesApi,
  getPortalKeysApi,
  getPortalMetaApi,
  getPortalRoutesApi,
  getPortalUsageApi,
  getPortalUsageSummaryApi,
  getPortalWalletTransactionsApi,
  redeemPortalCodeApi,
  revokePortalKeySecretApi,
  rotatePortalKeyApi,
  subscribePortalKeyRouteApi,
  unsubscribePortalKeyRouteApi,
  updatePortalKeyApi,
} from '../core/portal';

const get = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
const request = vi.hoisted(() => vi.fn());
vi.mock('#/api/request', () => ({
  requestClient: { delete: remove, get, post, request },
}));

beforeEach(() => vi.clearAllMocks());

describe('portal requests', () => {
  it('uses authenticated portal endpoints and preserves business errors', async () => {
    const input = { name: 'reporting' };
    const options = { preserveBusinessMessage: true, silent: true };
    await getPortalAccountApi();
    await getPortalWalletTransactionsApi();
    await redeemPortalCodeApi('voucher-code');
    await getPortalKeysApi();
    await createPortalKeyApi(input);
    await updatePortalKeyApi(8, { status: 'suspended' });
    await rotatePortalKeyApi(8);
    await revokePortalKeySecretApi(8, 13);
    await getPortalUsageApi({
      from: '2026-12-01T00:00:00.000Z',
      page: 1,
      page_size: 20,
      to: '2026-12-05T00:00:00.000Z',
    });
    await getPortalUsageSummaryApi({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-05T00:00:00.000Z',
    });
    await getPortalMetaApi();

    expect(get).toHaveBeenNthCalledWith(1, '/portal/account', options);
    expect(get).toHaveBeenNthCalledWith(2, '/portal/wallet/txns', {
      ...options,
      params: { page: 1, page_size: 20 },
    });
    expect(post).toHaveBeenNthCalledWith(
      1,
      '/portal/redeem',
      { code: 'voucher-code' },
      options,
    );
    expect(get).toHaveBeenNthCalledWith(3, '/portal/keys', options);
    expect(post).toHaveBeenNthCalledWith(2, '/portal/keys', input, options);
    expect(request).toHaveBeenCalledWith('/portal/keys/8', {
      ...options,
      data: { status: 'suspended' },
      method: 'PATCH',
    });
    expect(post).toHaveBeenNthCalledWith(
      3,
      '/portal/keys/8/secrets',
      undefined,
      options,
    );
    expect(post).toHaveBeenNthCalledWith(
      4,
      '/portal/keys/8/secrets/13/revoke',
      undefined,
      options,
    );
    expect(get).toHaveBeenNthCalledWith(4, '/portal/usage', {
      ...options,
      params: {
        from: '2026-12-01T00:00:00.000Z',
        page: 1,
        page_size: 20,
        to: '2026-12-05T00:00:00.000Z',
      },
    });
    expect(get).toHaveBeenNthCalledWith(5, '/portal/usage/summary', {
      ...options,
      params: {
        from: '2026-12-01T00:00:00.000Z',
        to: '2026-12-05T00:00:00.000Z',
      },
    });
    expect(get).toHaveBeenNthCalledWith(6, '/portal/meta', options);
  });

  it('subscribes by route ID and unsubscribes by grant ID', async () => {
    const options = { preserveBusinessMessage: true, silent: true };
    await getPortalRoutesApi();
    await getPortalKeyRoutesApi(8);
    await subscribePortalKeyRouteApi(8, 17);
    await unsubscribePortalKeyRouteApi(8, 52);

    expect(get).toHaveBeenNthCalledWith(1, '/portal/routes', options);
    expect(get).toHaveBeenNthCalledWith(2, '/portal/keys/8/routes', options);
    expect(post).toHaveBeenCalledWith(
      '/portal/keys/8/routes',
      { route_id: 17 },
      options,
    );
    expect(remove).toHaveBeenCalledWith('/portal/keys/8/routes/52', options);
  });
});
