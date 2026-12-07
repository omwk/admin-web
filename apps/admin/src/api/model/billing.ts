import type { PageResult } from './response';

export interface AccountWallet {
  account_id: number;
  balance_cents: number;
  currency: string;
  frozen_cents: number;
  id: number;
  owner_name: string;
  owner_user_id: number;
  status: 'active' | 'frozen';
  updated_at: string;
}

export interface WalletTransaction {
  amount_cents: number;
  balance_after_cents: number;
  call_id?: string;
  currency: string;
  frozen_after_cents: number;
  id: number;
  occurred_at: string;
  type: string;
}

export interface RechargeCode {
  amount_cents: number;
  created_at: string;
  currency: string;
  expires_at: null | string;
  id: number;
  status: string;
  used_at: null | string;
  used_by_app_id: string;
}

export type RechargeCodePage = PageResult<RechargeCode>;

export interface RechargeCodeDelivery {
  code: string;
  id: number;
}

export interface RechargeCodeDeliveryReplay {
  delivered: true;
}

export type RechargeCodeResult =
  | RechargeCodeDelivery[]
  | RechargeCodeDeliveryReplay;
