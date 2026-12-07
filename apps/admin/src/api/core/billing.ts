import type { ApiRequestConfig } from '#/api/client';
import type {
  AccountWallet,
  RechargeCodePage,
  RechargeCodeResult,
  WalletTransaction,
} from '#/api/model/billing';

import { requestClient } from '#/api/request';

const read: ApiRequestConfig = { silent: true };
const write: ApiRequestConfig = {
  preserveBusinessMessage: true,
  silent: true,
};

export const getWalletsApi = () =>
  requestClient.get<AccountWallet[]>('/admin/wallets', read);

export const openWalletApi = (ownerUserId: number, idempotencyKey: string) =>
  requestClient.post<AccountWallet>(
    '/admin/wallets',
    { owner_user_id: ownerUserId },
    { ...write, headers: { 'Idempotency-Key': idempotencyKey } },
  );

export const rechargeWalletApi = (
  walletId: number,
  input: { amount_cents: number; note: string },
  idempotencyKey: string,
) =>
  requestClient.post<AccountWallet>(
    `/admin/wallets/${walletId}/recharge`,
    input,
    { ...write, headers: { 'Idempotency-Key': idempotencyKey } },
  );

export const getWalletTransactionsApi = (walletId: number) =>
  requestClient.get<WalletTransaction[]>(
    `/admin/wallets/${walletId}/txns`,
    read,
  );

export const getRechargeCodesApi = (query: {
  page: number;
  page_size: number;
  status?: '' | 'expired' | 'unused' | 'used';
}) =>
  requestClient.get<RechargeCodePage>('/admin/recharge-codes', {
    ...read,
    params: query,
  });

export const generateRechargeCodesApi = (
  input: { amount_cents: number; count: number; expires_at?: string },
  idempotencyKey: string,
) =>
  requestClient.post<RechargeCodeResult>('/admin/recharge-codes', input, {
    ...write,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
