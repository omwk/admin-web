<script lang="ts" setup>
import type {
  PortalKey,
  PortalPublicRoute,
  PortalRouteGrant,
} from '#/api/model/portal';

import { computed, onMounted, ref } from 'vue';

import { Alert, Button, Drawer, Empty, Spin, Tag } from 'ant-design-vue';

import {
  getPortalKeyRoutesApi,
  getPortalRoutesApi,
  subscribePortalKeyRouteApi,
  unsubscribePortalKeyRouteApi,
} from '#/api/core/portal';
import { toApiError } from '#/api/errors';
import { gatewayErrorMessage } from '#/views/open-platform/shared/gateway-error';

import { formatPortalMoney } from '../shared/format';

const props = defineProps<{ apiKey: PortalKey }>();
const emit = defineEmits<{ close: [] }>();

const routes = ref<PortalPublicRoute[]>([]);
const grants = ref<PortalRouteGrant[]>([]);
const loading = ref(true);
const pending = ref(false);
const loadError = ref('');
const actionError = ref('');

const available = computed(() => {
  const subscribed = new Set(grants.value.map((grant) => grant.route_id));
  return routes.value.filter((route) => !subscribed.has(route.id));
});

function billingText(route: PortalPublicRoute) {
  switch (route.billing_mode) {
    case 'free': {
      return '免费';
    }
    case 'package': {
      return '套餐';
    }
    case 'per_call': {
      return `${formatPortalMoney(route.price_cents * route.units_per_call)}/次`;
    }
  }
}

async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    const [nextRoutes, nextGrants] = await Promise.all([
      getPortalRoutesApi(),
      getPortalKeyRoutesApi(props.apiKey.id),
    ]);
    routes.value = nextRoutes;
    grants.value = nextGrants;
  } catch (error) {
    loadError.value = gatewayErrorMessage(error);
  } finally {
    loading.value = false;
  }
}

async function subscribe(routeId: number) {
  if (pending.value) return;
  pending.value = true;
  actionError.value = '';
  try {
    const grant = await subscribePortalKeyRouteApi(props.apiKey.id, routeId);
    grants.value.push(grant);
  } catch (error) {
    actionError.value = gatewayErrorMessage(error);
    if (toApiError(error).status === 409) await load();
  } finally {
    pending.value = false;
  }
}

async function unsubscribe(grantId: number) {
  if (pending.value) return;
  pending.value = true;
  actionError.value = '';
  try {
    await unsubscribePortalKeyRouteApi(props.apiKey.id, grantId);
    grants.value = grants.value.filter((grant) => grant.grant_id !== grantId);
  } catch (error) {
    actionError.value = gatewayErrorMessage(error);
  } finally {
    pending.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <Drawer
    open
    :title="`订阅 API · ${apiKey.name}`"
    width="min(720px, 100vw)"
    :closable="!pending"
    :keyboard="!pending"
    :mask-closable="!pending"
    @close="emit('close')"
  >
    <Alert
      v-if="actionError"
      :message="actionError"
      class="mb-4"
      type="error"
      show-icon
    />
    <Alert v-if="loadError" :message="loadError" type="error" show-icon>
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <div v-else-if="loading" class="py-10 text-center" role="status">
      <Spin tip="正在加载" />
    </div>
    <div v-else class="grid gap-6 sm:grid-cols-2">
      <section aria-label="可订阅">
        <h2 class="mb-3 text-base font-semibold">可订阅</h2>
        <Empty
          v-if="available.length === 0"
          description="暂无可订阅的 API，请联系管理员"
        />
        <ul v-else class="divide-y rounded-md border px-3">
          <li v-for="route in available" :key="route.id" class="space-y-2 py-3">
            <div class="break-words font-medium">{{ route.name }}</div>
            <code class="block break-all text-xs text-muted-foreground">
              {{ route.code }} · {{ route.method }} {{ route.path }}
            </code>
            <div class="flex items-center justify-between gap-2">
              <Tag>{{ billingText(route) }}</Tag>
              <Button
                size="small"
                :disabled="pending"
                @click="subscribe(route.id)"
              >
                订阅
              </Button>
            </div>
          </li>
        </ul>
      </section>
      <section aria-label="已订阅">
        <h2 class="mb-3 text-base font-semibold">已订阅</h2>
        <Empty v-if="grants.length === 0" description="暂无已订阅的 API" />
        <ul v-else class="divide-y rounded-md border px-3">
          <li
            v-for="grant in grants"
            :key="grant.grant_id"
            class="space-y-2 py-3"
          >
            <div class="break-words font-medium">{{ grant.route_name }}</div>
            <code class="block break-all text-xs text-muted-foreground">
              {{ grant.route_code }} · {{ grant.method }} {{ grant.path }}
            </code>
            <div class="flex items-center justify-between gap-2">
              <Tag v-if="grant.status === 'suspended'">已停用</Tag>
              <Button
                class="ml-auto"
                size="small"
                :disabled="pending"
                @click="unsubscribe(grant.grant_id)"
              >
                退订
              </Button>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </Drawer>
</template>
