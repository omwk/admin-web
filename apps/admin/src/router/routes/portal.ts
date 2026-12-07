import type { RouteRecordRaw } from 'vue-router';

const portalRoutes: RouteRecordRaw[] = [
  {
    path: '/portal',
    name: 'Portal',
    component: () => import('#/layouts/portal.vue'),
    redirect: '/portal/overview',
    meta: { hideInMenu: true, hideInTab: true, title: '用户中心' },
    children: [
      {
        path: 'overview',
        name: 'PortalOverview',
        component: () => import('#/views/portal/overview/index.vue'),
        meta: { title: '概览' },
      },
      {
        path: 'keys',
        name: 'PortalKeys',
        component: () => import('#/views/portal/keys/index.vue'),
        meta: { title: '我的 Key' },
      },
      {
        path: 'usage',
        name: 'PortalUsage',
        component: () => import('#/views/portal/usage/index.vue'),
        meta: { title: '用量' },
      },
      {
        path: 'wallet',
        name: 'PortalWallet',
        component: () => import('#/views/portal/wallet/index.vue'),
        meta: { title: '钱包' },
      },
      {
        path: 'docs',
        name: 'PortalDocs',
        component: () => import('#/views/portal/docs/index.vue'),
        meta: { title: '文档' },
      },
      {
        path: 'profile',
        name: 'PortalProfile',
        component: () => import('#/views/_core/profile/index.vue'),
        meta: { title: '个人资料' },
      },
      {
        path: 'profile/sessions',
        name: 'PortalProfileSessions',
        component: () => import('#/views/_core/profile/sessions.vue'),
        meta: { title: '我的会话' },
      },
      {
        path: 'profile/notifications',
        name: 'PortalProfileNotifications',
        component: () => import('#/views/_core/profile/notifications.vue'),
        meta: { title: '通知方式' },
      },
    ],
  },
];

export { portalRoutes };
