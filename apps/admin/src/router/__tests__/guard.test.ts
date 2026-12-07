import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { initStores, useUserStore } from '@vben/stores';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { generateAccess } from '../access';
import { createRouterGuard } from '../guard';

vi.mock('@vben/preferences', () => ({
  preferences: { app: { defaultHomePath: '/home' }, transition: {} },
}));
vi.mock('#/auth/token', () => ({ getAccessToken: () => 'test-token' }));
vi.mock('#/router/routes', () => ({ accessRoutes: [], coreRouteNames: [] }));
vi.mock('#/store', () => ({ useAuthStore: () => ({}) }));
vi.mock('../access', () => ({ generateAccess: vi.fn() }));

async function navigate(path: string, hasMenus: boolean) {
  vi.mocked(generateAccess).mockResolvedValue({
    accessibleMenus: hasMenus ? [{ name: '计费管理', path: '/billing' }] : [],
    accessibleRoutes: [],
  });
  const component = { render: () => null };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { component, path: '/home' },
      { component, path: '/portal/overview' },
      { component, path: '/profile' },
      { component, path: '/:path(.*)*' },
    ],
  });
  createRouterGuard(router);
  await router.push(path);
  return router.currentRoute.value.fullPath;
}

describe('login landing', () => {
  beforeEach(async () => {
    await initStores(createApp({}), { namespace: 'fe-034-guard' });
    useUserStore().setUserInfo({
      avatar: '',
      realName: 'Test user',
      userId: '1',
      username: 'test-user',
    });
  });

  it('lands on home when backend menus are available', async () => {
    expect(await navigate('/home', true)).toBe('/home');
  });

  it('lands on the portal overview when backend menus are empty', async () => {
    expect(await navigate('/home', false)).toBe('/portal/overview');
  });

  it('preserves an explicit destination, including query and hash', async () => {
    expect(await navigate('/profile?tab=details#info', false)).toBe(
      '/profile?tab=details#info',
    );
  });
});
