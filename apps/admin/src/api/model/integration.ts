import type { PageResult } from './response';

export type IntegrationAuthType =
  | 'api_key'
  | 'basic'
  | 'bearer'
  | 'none'
  | 'oauth2_client';
export type IntegrationStatus = 'active' | 'disabled';
export type IntegrationMethod = 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT';
export type IntegrationParameterLocation = 'body' | 'path' | 'query';
export type IntegrationParameterType = 'boolean' | 'number' | 'string';
export type IntegrationPaginationMode = 'cursor' | 'none' | 'offset';

export type IntegrationCredentials = Record<string, string>;
export type IntegrationHeaders = Record<string, string>;

export interface IntegrationCredentialsHint {
  configured: boolean;
  hint?: string;
  type: IntegrationAuthType;
}

export interface Integration {
  auth_type: IntegrationAuthType;
  base_url: string;
  created_at: string;
  credentials?: IntegrationCredentialsHint;
  headers?: IntegrationHeaders;
  id: number;
  name: string;
  qps_limit: number;
  retry_max: number;
  status: IntegrationStatus;
  timeout_ms: number;
  updated_at: string;
}

export interface IntegrationInput {
  auth_type: IntegrationAuthType;
  base_url: string;
  credentials?: IntegrationCredentials;
  headers?: IntegrationHeaders;
  name: string;
  qps_limit: number;
  retry_max: number;
  status: IntegrationStatus;
  timeout_ms: number;
}

export interface IntegrationUpdate extends Omit<IntegrationInput, 'auth_type'> {
  auth_type?: IntegrationAuthType;
}

export interface IntegrationTestResult {
  error?: string;
  latency_ms: number;
  ok: boolean;
  status_code: number;
}

export interface IntegrationParameter {
  description?: string;
  example?: string;
  in: IntegrationParameterLocation;
  name: string;
  required: boolean;
  type: IntegrationParameterType;
}

export interface IntegrationEndpoint {
  body_template?: unknown;
  code: string;
  cursor_path?: null | string;
  headers?: IntegrationHeaders;
  id: number;
  integration_id: number;
  method: IntegrationMethod;
  name: string;
  offset_param?: null | string;
  pagination_mode: IntegrationPaginationMode;
  parameters: IntegrationParameter[];
  path: string;
  response_sample?: unknown;
  status: IntegrationStatus;
}

export interface IntegrationEndpointInput {
  body_template?: unknown;
  code: string;
  cursor_path?: null | string;
  headers?: IntegrationHeaders;
  method: IntegrationMethod;
  name: string;
  offset_param?: null | string;
  pagination_mode: IntegrationPaginationMode;
  parameters: IntegrationParameter[];
  path: string;
  response_sample?: unknown;
  status: IntegrationStatus;
}

export interface IntegrationDebugResult {
  latency_ms: number;
  request: {
    headers?: IntegrationHeaders;
    method: IntegrationMethod;
    path: string;
  };
  response?: unknown;
  response_text?: string;
  status_code: number;
  truncated: boolean;
}

export interface IntegrationCall {
  called_at: string;
  caller: 'debug' | 'sync';
  endpoint_code: string;
  error_code: null | number | string;
  id: number;
  integration_name: string;
  latency_ms: number;
  req_bytes: number;
  resp_bytes: number;
  status_code: number;
  trace_id: string;
}

export interface IntegrationCallQuery {
  endpoint_id?: number;
  from?: string;
  integration_id?: number;
  page?: number;
  page_size?: number;
  status?: 'failed' | 'success';
  to?: string;
}

export type IntegrationPage = PageResult<Integration>;
export type IntegrationCallPage = PageResult<IntegrationCall>;
