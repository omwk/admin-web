import { describe, expect, it } from 'vitest';

import { accessRoutes, routes } from '#/router/routes';
import { portalRoutes } from '#/router/routes/portal';

describe('portal static routes', () => {
  it('registers portal pages outside backend access routes', () => {
    const portal = routes.find((route) => route.path === '/portal');
    expect(portal).toBe(portalRoutes[0]);
    expect(portal?.redirect).toBe('/portal/overview');
    expect(portal?.children?.map((route) => route.path)).toEqual([
      'overview',
      'keys',
      'usage',
      'wallet',
      'docs',
      'profile',
      'profile/sessions',
      'profile/notifications',
    ]);
    expect(
      portal?.children?.slice(-3).map(({ name, path }) => [path, name]),
    ).toEqual([
      ['profile', 'PortalProfile'],
      ['profile/sessions', 'PortalProfileSessions'],
      ['profile/notifications', 'PortalProfileNotifications'],
    ]);
    expect(accessRoutes).not.toContain(portal);
  });
});
