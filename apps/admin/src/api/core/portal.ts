import type { ApiRequestConfig } from '#/api/client';
import type {
  PortalAccount,
  PortalIssuedSecret,
  PortalKey,
  PortalKeyCreated,
  PortalKeyCreateInput,
  PortalKeyUpdate,
  PortalListedKey,
  PortalMeta,
  PortalPublicRoute,
  PortalRedeemResult,
  PortalRouteDetail,
  PortalRouteGrant,
  PortalTryInput,
  PortalTryResult,
  PortalUsagePage,
  PortalUsageQuery,
  PortalUsageSummary,
  PortalUsageSummaryQuery,
  PortalWalletTransactionPage,
} from '#/api/model/portal';

import { requestClient } from '#/api/request';

const read: ApiRequestConfig = {
  silent: true,
  preserveBusinessMessage: true,
};
const write: ApiRequestConfig = {
  preserveBusinessMessage: true,
  silent: true,
};

export const getPortalAccountApi = () =>
  requestClient.get<PortalAccount>('/portal/account', read);
export const getPortalWalletTransactionsApi = () =>
  requestClient.get<PortalWalletTransactionPage>('/portal/wallet/txns', {
    ...read,
    params: { page: 1, page_size: 20 },
  });
export const redeemPortalCodeApi = (code: string) =>
  requestClient.post<PortalRedeemResult>('/portal/redeem', { code }, write);
export const getPortalKeysApi = () =>
  requestClient.get<PortalListedKey[]>('/portal/keys', read);
export const createPortalKeyApi = (input: PortalKeyCreateInput) =>
  requestClient.post<PortalKeyCreated>('/portal/keys', input, write);
export const updatePortalKeyApi = (id: number, input: PortalKeyUpdate) =>
  requestClient.request<PortalKey>(`/portal/keys/${id}`, {
    ...write,
    data: input,
    method: 'PATCH',
  });
export const rotatePortalKeyApi = (id: number) =>
  requestClient.post<PortalIssuedSecret>(
    `/portal/keys/${id}/secrets`,
    undefined,
    write,
  );
export const revokePortalKeySecretApi = (id: number, secretId: number) =>
  requestClient.post<undefined>(
    `/portal/keys/${id}/secrets/${secretId}/revoke`,
    undefined,
    write,
  );
export const getPortalRoutesApi = () =>
  requestClient.get<PortalPublicRoute[]>('/portal/routes', read);
export const getPortalRouteDetailApi = (id: number) =>
  requestClient.get<PortalRouteDetail>(`/portal/routes/${id}`, read);
export const getPortalKeyRoutesApi = (id: number) =>
  requestClient.get<PortalRouteGrant[]>(`/portal/keys/${id}/routes`, read);
export const tryPortalKeyRouteApi = (id: number, input: PortalTryInput) =>
  requestClient.post<PortalTryResult>(`/portal/keys/${id}/try`, input, write);
export const subscribePortalKeyRouteApi = (id: number, routeId: number) =>
  requestClient.post<PortalRouteGrant>(
    `/portal/keys/${id}/routes`,
    { route_id: routeId },
    write,
  );
export const unsubscribePortalKeyRouteApi = (id: number, grantId: number) =>
  requestClient.delete<undefined>(
    `/portal/keys/${id}/routes/${grantId}`,
    write,
  );
export const getPortalUsageApi = (query: PortalUsageQuery) =>
  requestClient.get<PortalUsagePage>('/portal/usage', {
    ...read,
    params: query,
  });
export const getPortalUsageSummaryApi = (query: PortalUsageSummaryQuery) =>
  requestClient.get<PortalUsageSummary>('/portal/usage/summary', {
    ...read,
    params: query,
  });
export const getPortalMetaApi = () =>
  requestClient.get<PortalMeta>('/portal/meta', read);
