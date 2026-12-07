import type { GatewayBillingMode } from './gateway';

export interface PortalAccount {
  balance_cents: number;
  key_count: number;
  month_spent_cents: number;
}

export interface PortalMeta {
  public_base_url: string;
  signature_version: string;
}

export interface PortalKey {
  app_id: string;
  id: number;
  month_spent_cents: number;
  spend_limit_monthly_cents: number;
  name: string;
  spend_limit_daily_cents: number;
  status: 'active' | 'suspended';
}

export interface PortalKeySecret {
  expires_at: null | string;
  id: number;
  last_used_at: null | string;
  prefix: string;
  status: 'active' | 'expired' | 'revoked';
}

export interface PortalListedKey extends PortalKey {
  secrets: PortalKeySecret[];
}

export interface PortalKeyCreateInput {
  name: string;
  ip_whitelist?: string[];
}

export interface PortalIssuedSecret {
  id: number;
  prefix: string;
  secret: string;
}

export interface PortalKeyCreated {
  client: PortalKey;
  key: PortalIssuedSecret;
}

export type PortalKeyUpdate = {
  spend_limit_daily_cents?: number;
  spend_limit_monthly_cents?: number;
  status?: PortalKey['status'];
};

export interface PortalPublicRoute {
  billing_mode: GatewayBillingMode;
  code: string;
  currency: string;
  id: number;
  method: string;
  name: string;
  path: string;
  price_cents: number;
  route_group: string;
  units_per_call: number;
}

export interface PortalRouteParameter {
  description: string;
  example: string;
  in: 'body' | 'path' | 'query';
  name: string;
  required: boolean;
  type: string;
}

export interface PortalRouteDetail extends PortalPublicRoute {
  parameters: PortalRouteParameter[];
  sample: {
    body: Record<string, unknown>;
    query: Record<string, unknown>;
  };
}

export interface PortalTryInput {
  body?: Record<string, unknown>;
  path?: string;
  query?: Record<string, string>;
  route_id: number;
}

export interface PortalTryResult {
  billing: {
    billed: boolean;
    mode: string;
    units: number;
  };
  call_id: string;
  error_code: number;
  latency_ms: number;
  response: unknown;
  status_code: number;
  test: boolean;
  truncated: boolean;
}

export interface PortalRouteGrant {
  grant_id: number;
  method: string;
  path: string;
  quota_daily: number;
  quota_monthly: number;
  route_code: string;
  route_id: number;
  route_name: string;
  status: 'active' | 'suspended';
}

export interface PortalUsage {
  called_at: string;
  cost_cents: number;
  latency_ms: number;
  path: string;
  route_code: string;
  status_code: number;
  trace_id: string;
}

export interface PortalUsageQuery {
  from: string;
  page: number;
  page_size: number;
  to: string;
}

export type PortalUsageSummaryQuery = Pick<PortalUsageQuery, 'from' | 'to'>;

export interface PortalUsagePage {
  list: PortalUsage[];
  total: number;
}

export interface PortalUsageSummary {
  total_calls: number;
  cost_cents: number;
  p95_latency_ms: number;
  success_rate: number;
}

export interface PortalWalletTransaction {
  amount_cents: number;
  app_id: string;
  balance_after_cents: number;
  call_id: string;
  occurred_at: string;
  type: string;
}

export interface PortalWalletTransactionPage {
  list: PortalWalletTransaction[];
  total: number;
}

export interface PortalRedeemResult {
  balance_cents: number;
}
