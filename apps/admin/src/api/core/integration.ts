import type { ApiRequestConfig } from '#/api/client';
import type {
  Integration,
  IntegrationCallPage,
  IntegrationCallQuery,
  IntegrationCredentials,
  IntegrationDebugResult,
  IntegrationEndpoint,
  IntegrationEndpointInput,
  IntegrationInput,
  IntegrationPage,
  IntegrationTestResult,
  IntegrationUpdate,
} from '#/api/model/integration';

import { requestClient } from '#/api/request';

const read: ApiRequestConfig = { preserveBusinessMessage: true, silent: true };
const write: ApiRequestConfig = {
  preserveBusinessMessage: true,
  silent: true,
};

export const getIntegrationsApi = (params: {
  page: number;
  page_size: number;
}) =>
  requestClient.get<IntegrationPage>('/admin/integrations', {
    ...read,
    params,
  });

export const getIntegrationApi = (id: number) =>
  requestClient.get<Integration>(`/admin/integrations/${id}`, read);

export const createIntegrationApi = (input: IntegrationInput) =>
  requestClient.post<Integration>('/admin/integrations', input, write);

export const updateIntegrationApi = (id: number, input: IntegrationUpdate) =>
  requestClient.put<Integration>(`/admin/integrations/${id}`, input, write);

export const updateIntegrationCredentialsApi = (
  id: number,
  credentials: IntegrationCredentials,
) =>
  requestClient.put<Integration>(
    `/admin/integrations/${id}/credentials`,
    { credentials },
    write,
  );

export const revealIntegrationCredentialsApi = (id: number) =>
  requestClient.post<IntegrationCredentials>(
    `/admin/integrations/${id}/credentials/reveal`,
    undefined,
    { ...read, headers: { 'Cache-Control': 'no-store' } },
  );

export const testIntegrationApi = (id: number) =>
  requestClient.post<IntegrationTestResult>(
    `/admin/integrations/${id}/test`,
    undefined,
    write,
  );

export const deleteIntegrationApi = (id: number) =>
  requestClient.delete(`/admin/integrations/${id}`, write);

export const getIntegrationEndpointsApi = (integrationId: number) =>
  requestClient.get<IntegrationEndpoint[]>(
    `/admin/integrations/${integrationId}/endpoints`,
    read,
  );

export const getIntegrationEndpointApi = (
  integrationId: number,
  endpointId: number,
) =>
  requestClient.get<IntegrationEndpoint>(
    `/admin/integrations/${integrationId}/endpoints/${endpointId}`,
    read,
  );

export const createIntegrationEndpointApi = (
  integrationId: number,
  input: IntegrationEndpointInput,
) =>
  requestClient.post<IntegrationEndpoint>(
    `/admin/integrations/${integrationId}/endpoints`,
    input,
    write,
  );

export const updateIntegrationEndpointApi = (
  integrationId: number,
  endpointId: number,
  input: IntegrationEndpointInput,
) =>
  requestClient.put<IntegrationEndpoint>(
    `/admin/integrations/${integrationId}/endpoints/${endpointId}`,
    input,
    write,
  );

export const deleteIntegrationEndpointApi = (
  integrationId: number,
  endpointId: number,
) =>
  requestClient.delete(
    `/admin/integrations/${integrationId}/endpoints/${endpointId}`,
    write,
  );

export const debugIntegrationEndpointApi = (
  integrationId: number,
  endpointId: number,
  values: Record<string, boolean | number | string>,
) =>
  requestClient.post<IntegrationDebugResult>(
    `/admin/integrations/${integrationId}/endpoints/${endpointId}/debug`,
    { values },
    write,
  );

export const getIntegrationCallsApi = (query: IntegrationCallQuery) =>
  requestClient.get<IntegrationCallPage>('/admin/integration-calls', {
    ...read,
    params: query,
  });
