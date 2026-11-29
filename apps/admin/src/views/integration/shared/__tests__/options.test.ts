import type { IntegrationParameter } from '#/api/model/integration';

import { describe, expect, it } from 'vitest';

import { isIntegrationCallRangeAllowed } from '../calls';
import {
  emptyCredentials,
  endpointDebugValues,
  parseJsonTemplate,
  validateCredentials,
  validateEndpointParameters,
} from '../options';

describe('integration options', () => {
  it('renders every required credential key for each authentication type', () => {
    expect(Object.keys(emptyCredentials('none'))).toEqual([]);
    expect(Object.keys(emptyCredentials('api_key'))).toEqual([
      'location',
      'name',
      'value',
    ]);
    expect(Object.keys(emptyCredentials('bearer'))).toEqual(['token']);
    expect(Object.keys(emptyCredentials('basic'))).toEqual([
      'username',
      'password',
    ]);
    expect(Object.keys(emptyCredentials('oauth2_client'))).toEqual([
      'token_url',
      'client_id',
      'client_secret',
      'scope',
    ]);
    expect(validateCredentials('bearer', { token: '' })).toContain('token');
  });

  it('validates parameter rows and JSON body templates', () => {
    const parameter: IntegrationParameter = {
      in: 'path',
      name: 'id',
      required: true,
      type: 'number',
    };
    const parameters: IntegrationParameter[] = [parameter];
    expect(validateEndpointParameters(parameters)).toBe('');
    expect(validateEndpointParameters([...parameters, parameter])).toContain(
      '不能重复',
    );
    expect(parseJsonTemplate('{"id":"{{id}}"}')).toBe('{"id":"{{id}}"}');
    expect(() => parseJsonTemplate('{')).toThrow(SyntaxError);
  });

  it('sends declared values only and preserves zero and false values', () => {
    const parameters: IntegrationParameter[] = [
      { in: 'query', name: 'page', required: true, type: 'number' },
      { in: 'query', name: 'active', required: false, type: 'boolean' },
      { in: 'path', name: 'id', required: true, type: 'string' },
    ];
    expect(
      endpointDebugValues(parameters, {
        active: false,
        id: 'r-1',
        page: 0,
        undeclared: 'discarded',
      }),
    ).toEqual({ active: false, id: 'r-1', page: 0 });
  });

  it('accepts 30-day log ranges and rejects longer or reversed ranges', () => {
    const day = 24 * 60 * 60 * 1000;
    expect(isIntegrationCallRangeAllowed(0, 30 * day)).toBe(true);
    expect(isIntegrationCallRangeAllowed(0, 31 * day)).toBe(false);
    expect(isIntegrationCallRangeAllowed(day, 0)).toBe(false);
  });
});
