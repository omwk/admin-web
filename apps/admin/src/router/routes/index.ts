import type { RouteRecordRaw } from 'vue-router';

import { traverseTreeValues } from '@vben/utils';

import { coreRoutes, fallbackNotFoundRoute } from './core';
import { portalRoutes } from './portal';

const routes: RouteRecordRaw[] = [
  ...coreRoutes,
  ...portalRoutes,
  fallbackNotFoundRoute,
];
const coreRouteNames = traverseTreeValues(coreRoutes, (route) => route.name);
// The backend menu projection is the sole source of permissioned navigation.
const accessRoutes: RouteRecordRaw[] = [];
export { accessRoutes, coreRouteNames, routes };
