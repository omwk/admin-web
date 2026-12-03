<script setup lang="ts">
import type { GatewayRouteDraft } from './options';

import type { GatewayRoute } from '#/api/model/gateway';
import type { Integration, IntegrationEndpoint } from '#/api/model/integration';

import { computed, reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Radio,
  Select,
} from 'ant-design-vue';

import {
  createGatewayRouteApi,
  updateGatewayRouteApi,
} from '#/api/core/gateway';
import {
  getIntegrationEndpointsApi,
  getIntegrationsApi,
} from '#/api/core/integration';

import { integrationErrorMessage } from '../../integration/shared/error';
import {
  gatewayRouteSaveError,
  isGatewayVersionConflict,
} from '../shared/gateway-error';
import {
  applyGatewayCapability,
  applyGatewayRouteType,
  emptyGatewayRouteDraft,
  gatewayCapabilities,
  normalizeGatewayRoute,
  suggestProxyRoutePath,
  validateGatewayRoute,
  validateProxyPathParameters,
} from './options';

const props = defineProps<{ open: boolean; route?: GatewayRoute }>();
const emit = defineEmits<{ close: []; conflict: []; saved: [] }>();
function emptyDraft(): GatewayRouteDraft {
  return emptyGatewayRouteDraft();
}
const draft = reactive<GatewayRouteDraft>(emptyDraft());
const busy = ref(false);
const error = ref('');
const integrations = ref<Integration[]>([]);
const endpoints = ref<IntegrationEndpoint[]>([]);
const integrationsLoading = ref(false);
const endpointsLoading = ref(false);
const integrationsError = ref('');
const endpointsError = ref('');
const pathEdited = ref(false);
let integrationsSequence = 0;
let endpointsSequence = 0;
const selectedEndpoint = computed(() =>
  endpoints.value.find(({ id }) => id === draft.endpoint_id),
);
const pathParameterError = computed(() =>
  selectedEndpoint.value
    ? validateProxyPathParameters(draft.path, selectedEndpoint.value.path)
    : '',
);
const pathParameterHints = computed(() => {
  const routeParameters = [...draft.path.matchAll(/:([A-Za-z0-9_]+)/g)].map(
    (match) => match[1],
  );
  const endpointParameters = new Set(
    [...(selectedEndpoint.value?.path.matchAll(/\{([^{}]+)\}/g) ?? [])].map(
      (match) => match[1],
    ),
  );
  return routeParameters
    .filter((name) => endpointParameters.has(name))
    .map((name) => `路径参数 :${name} 将与端点路径中的 {${name}} 同名映射`);
});

function selectCapability(value: unknown) {
  if (typeof value === 'string') applyGatewayCapability(draft, value);
}

function clearDraft() {
  Object.assign(draft, emptyDraft());
  delete draft.integration_id;
  delete draft.endpoint_id;
}

async function loadIntegrations() {
  const current = ++integrationsSequence;
  integrationsLoading.value = true;
  integrationsError.value = '';
  integrations.value = [];
  try {
    const firstPage = await getIntegrationsApi({ page: 1, page_size: 100 });
    const allIntegrations = [...firstPage.list];
    for (let page = 2; allIntegrations.length < firstPage.total; page += 1) {
      const nextPage = await getIntegrationsApi({ page, page_size: 100 });
      if (current !== integrationsSequence) return;
      if (nextPage.list.length === 0) break;
      allIntegrations.push(...nextPage.list);
    }
    if (current === integrationsSequence) integrations.value = allIntegrations;
  } catch (error_) {
    if (current === integrationsSequence)
      integrationsError.value = integrationErrorMessage(error_);
  } finally {
    if (current === integrationsSequence) integrationsLoading.value = false;
  }
}

async function loadEndpoints(integrationId: number) {
  const current = ++endpointsSequence;
  endpointsLoading.value = true;
  endpointsError.value = '';
  endpoints.value = [];
  try {
    const data = await getIntegrationEndpointsApi(integrationId);
    if (current === endpointsSequence)
      endpoints.value = data.filter(({ status }) => status === 'active');
  } catch (error_) {
    if (current === endpointsSequence)
      endpointsError.value = integrationErrorMessage(error_);
  } finally {
    if (current === endpointsSequence) endpointsLoading.value = false;
  }
}

function selectRouteType(value: unknown) {
  if (value !== 'builtin' && value !== 'proxy') return;
  applyGatewayRouteType(draft, value);
  endpointsSequence += 1;
  endpoints.value = [];
  endpointsError.value = '';
  pathEdited.value = false;
  if (value === 'proxy') void loadIntegrations();
}

function selectIntegration(value: unknown) {
  endpointsSequence += 1;
  const integrationId = typeof value === 'number' ? value : undefined;
  draft.integration_id = integrationId;
  draft.endpoint_id = undefined;
  draft.method = '';
  endpoints.value = [];
  endpointsError.value = '';
  if (integrationId !== undefined) void loadEndpoints(integrationId);
}

function selectEndpoint(value: unknown) {
  const endpointId = typeof value === 'number' ? value : undefined;
  draft.endpoint_id = endpointId;
  const endpoint = endpoints.value.find(({ id }) => id === endpointId);
  if (!endpoint) {
    draft.method = '';
    return;
  }
  draft.method = endpoint.method;
  if (!pathEdited.value) draft.path = suggestProxyRoutePath(endpoint.code);
  if (!props.route) {
    draft.code = endpoint.code;
    draft.capability = endpoint.code;
  }
}

function editPath(value: string) {
  pathEdited.value = true;
  draft.path = value;
}

watch(
  () => [props.open, props.route] as const,
  ([open, route]) => {
    if (!open) {
      integrationsSequence += 1;
      endpointsSequence += 1;
      return;
    }
    clearDraft();
    Object.assign(
      draft,
      route
        ? { ...route, route_type: route.route_type ?? 'builtin' }
        : emptyDraft(),
    );
    endpoints.value = [];
    integrations.value = [];
    integrationsError.value = '';
    endpointsError.value = '';
    pathEdited.value = Boolean(route);
    error.value = '';
    if (route?.route_type === 'proxy' && route.integration_id !== undefined) {
      void loadEndpoints(route.integration_id);
    }
    if (!route || route.route_type === 'proxy') void loadIntegrations();
  },
  { immediate: true },
);

async function save() {
  error.value = validateGatewayRoute(draft, selectedEndpoint.value);
  if (error.value || busy.value) return;
  busy.value = true;
  try {
    const input = normalizeGatewayRoute(draft);
    await (props.route
      ? updateGatewayRouteApi(props.route.id, {
          ...input,
          version: props.route.version,
        })
      : createGatewayRouteApi(input));
    emit('saved');
    emit('close');
  } catch (error_) {
    error.value = gatewayRouteSaveError(error_);
    if (isGatewayVersionConflict(error_)) emit('conflict');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Drawer
    :open="open"
    :title="route ? '编辑路由' : '新建路由'"
    :width="640"
    :closable="!busy"
    :mask-closable="false"
    @close="emit('close')"
  >
    <Alert v-if="error" type="error" show-icon :message="error" class="mb-4" />
    <Form layout="vertical" :disabled="busy" autocomplete="off">
      <Form.Item label="Code" required>
        <Input
          v-model:value="draft.code"
          aria-label="路由 code"
          :maxlength="128"
          disabled
        />
      </Form.Item>
      <Form.Item label="名称" required>
        <Input
          v-model:value="draft.name"
          aria-label="路由名称"
          :maxlength="100"
        />
      </Form.Item>
      <Form.Item
        v-if="draft.route_type === 'builtin'"
        label="Capability"
        required
      >
        <Select
          v-model:value="draft.capability"
          aria-label="Capability"
          :disabled="Boolean(route)"
          :options="
            gatewayCapabilities.map(({ capability, label }) => ({
              label: `${label} (${capability})`,
              value: capability,
            }))
          "
          @change="selectCapability"
        />
      </Form.Item>
      <Form.Item label="类型" required>
        <Radio.Group
          :value="draft.route_type"
          aria-label="路由类型"
          :disabled="Boolean(route)"
          :options="[
            { label: '内置接口', value: 'builtin' },
            { label: '代理上游', value: 'proxy' },
          ]"
          @change="(event) => selectRouteType(event.target.value)"
        />
      </Form.Item>
      <template v-if="draft.route_type === 'proxy'">
        <Alert
          v-if="integrationsError"
          :message="integrationsError"
          type="error"
          show-icon
          class="mb-4"
        >
          <template #action>
            <Button size="small" @click="loadIntegrations">重试</Button>
          </template>
        </Alert>
        <Form.Item label="接入定义" required>
          <Select
            :value="draft.integration_id"
            aria-label="接入定义"
            :loading="integrationsLoading"
            :disabled="integrationsLoading"
            :options="
              integrations.map(({ id, name }) => ({ label: name, value: id }))
            "
            placeholder="选择接入定义"
            @change="selectIntegration"
          />
        </Form.Item>
        <Alert
          v-if="endpointsError"
          :message="endpointsError"
          type="error"
          show-icon
          class="mb-4"
        >
          <template #action>
            <Button
              size="small"
              :disabled="draft.integration_id === undefined"
              @click="
                draft.integration_id !== undefined &&
                loadEndpoints(draft.integration_id)
              "
            >
              重试
            </Button>
          </template>
        </Alert>
        <Form.Item label="端点" required>
          <Select
            :value="draft.endpoint_id"
            aria-label="代理端点"
            :loading="endpointsLoading"
            :disabled="draft.integration_id === undefined || endpointsLoading"
            :options="
              endpoints.map(({ code, id, method, path }) => ({
                label: `${code} · ${method} ${path}`,
                value: id,
              }))
            "
            :placeholder="
              endpointsLoading
                ? '正在加载端点'
                : draft.integration_id === undefined
                  ? '请先选择接入定义'
                  : endpoints.length === 0
                    ? '该接入没有可用端点，请先在接入管理中添加'
                    : '选择端点'
            "
            @change="selectEndpoint"
          />
        </Form.Item>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Form.Item label="方法" required>
            <Input :value="draft.method" aria-label="代理方法" readonly />
          </Form.Item>
          <Form.Item label="对外路径" required>
            <Input
              :value="draft.path"
              aria-label="对外路径"
              placeholder="/open/v1/endpoint-code"
              @change="(event) => editPath(event.target.value ?? '')"
            />
          </Form.Item>
          <Form.Item label="路由分组" required>
            <Input
              v-model:value="draft.route_group"
              aria-label="路由分组"
              :maxlength="100"
            />
          </Form.Item>
        </div>
        <Alert
          v-for="hint in pathParameterHints"
          :key="hint"
          :message="hint"
          type="info"
          show-icon
          class="mb-3"
        />
        <Alert
          v-if="pathParameterError"
          :message="pathParameterError"
          type="warning"
          show-icon
          class="mb-3"
        />
        <Alert
          v-if="
            draft.integration_id !== undefined &&
            !endpointsLoading &&
            !endpointsError &&
            endpoints.length === 0
          "
          message="该接入没有可用端点，请先在接入管理中添加"
          type="info"
          show-icon
          class="mb-3"
        />
      </template>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Form.Item v-if="draft.route_type === 'builtin'" label="方法" required>
          <Select
            v-model:value="draft.method"
            aria-label="HTTP 方法"
            :disabled="Boolean(route)"
            :options="['GET', 'HEAD'].map((value) => ({ label: value, value }))"
          />
        </Form.Item>
        <Form.Item v-if="draft.route_type === 'builtin'" label="路径" required>
          <Input
            v-model:value="draft.path"
            aria-label="路由路径"
            :disabled="Boolean(route)"
          />
        </Form.Item>
        <Form.Item
          v-if="draft.route_type === 'builtin'"
          label="路由分组"
          required
        >
          <Input
            v-model:value="draft.route_group"
            aria-label="路由分组"
            :maxlength="100"
            :disabled="Boolean(route)"
          />
        </Form.Item>
        <Form.Item label="可见性" required>
          <Select
            v-model:value="draft.visibility"
            aria-label="路由可见性"
            :options="[
              { label: 'Public', value: 'public' },
              { label: 'Private', value: 'private' },
            ]"
            :disabled="Boolean(route)"
          />
        </Form.Item>
        <Form.Item label="计费模式" required>
          <Select
            v-model:value="draft.billing_mode"
            aria-label="计费模式"
            :options="[
              { label: '免费', value: 'free' },
              { label: '按量计费', value: 'per_call' },
            ]"
          />
        </Form.Item>
        <Form.Item label="状态" required>
          <Select
            v-model:value="draft.status"
            aria-label="路由状态"
            :options="[
              { label: '启用', value: 'enabled' },
              { label: '停用', value: 'disabled' },
            ]"
          />
        </Form.Item>
      </div>
      <div
        v-if="draft.billing_mode === 'per_call'"
        class="grid grid-cols-1 gap-4 sm:grid-cols-2"
      >
        <Form.Item label="价格（分/次）" required>
          <InputNumber
            :value="draft.price_cents ?? undefined"
            aria-label="价格（分每次）"
            :min="1"
            :max="Number.MAX_SAFE_INTEGER"
            :precision="0"
            class="w-full"
            @change="
              (value) =>
                (draft.price_cents = typeof value === 'number' ? value : null)
            "
          />
        </Form.Item>
        <Form.Item label="每次用量" required>
          <InputNumber
            :value="draft.units_per_call ?? undefined"
            aria-label="每次用量"
            :min="1"
            :max="Number.MAX_SAFE_INTEGER"
            :precision="0"
            class="w-full"
            @change="
              (value) =>
                (draft.units_per_call =
                  typeof value === 'number' ? value : null)
            "
          />
        </Form.Item>
        <Form.Item label="币种" required>
          <Input
            v-model:value="draft.currency"
            aria-label="币种"
            :maxlength="3"
          />
        </Form.Item>
      </div>
      <Form.Item v-else label="币种" required>
        <Input
          v-model:value="draft.currency"
          aria-label="币种"
          :maxlength="3"
        />
      </Form.Item>
    </Form>
    <template #footer>
      <div class="flex justify-end gap-2">
        <Button :disabled="busy" @click="emit('close')">取消</Button>
        <Button type="primary" :loading="busy" @click="save">保存</Button>
      </div>
    </template>
  </Drawer>
</template>
