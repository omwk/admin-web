<script setup lang="ts">
import type { TryQueryRow } from './try-request';

import type {
  GatewayClient,
  GatewayRoute,
  GatewayTryResult,
} from '#/api/model/gateway';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Drawer,
  Empty,
  Input,
  message,
  Select,
  Spin,
  Tag,
} from 'ant-design-vue';

import {
  getGatewayClientApi,
  getGatewayClientGrantsApi,
  getGatewayRoutesApi,
  tryGatewayClientApi,
} from '#/api/core/gateway';
import { getIntegrationEndpointApi } from '#/api/core/integration';
import { toApiError } from '#/api/errors';

import { activeGatewayGrants } from './options';
import {
  buildTryQuery,
  parseTryBody,
  resolveTryPath,
  tryBodyExample,
  tryPathParameters,
} from './try-request';

const props = defineProps<{ client?: GatewayClient; open: boolean }>();
const emit = defineEmits<{ close: [] }>();
const clientInfo = ref<GatewayClient>();
const routes = ref<GatewayRoute[]>([]);
const routeId = ref<number>();
const pathValues = ref<Record<string, string>>({});
const queryRows = ref<TryQueryRow[]>([]);
const bodyText = ref('');
const loading = ref(false);
const loadingEndpoint = ref(false);
const sending = ref(false);
const loadError = ref('');
const endpointError = ref('');
const sendError = ref('');
const result = ref<GatewayTryResult>();
let sequence = 0;
let nextRowId = 0;
const endpointAttempt = ref(0);

const selectedRoute = computed(() =>
  routes.value.find(({ id }) => id === routeId.value),
);
const proxy = computed(() => selectedRoute.value?.route_type === 'proxy');
const pathParameters = computed(() =>
  tryPathParameters(selectedRoute.value?.path ?? ''),
);
const hasBody = computed(() => {
  const method = selectedRoute.value?.method;
  return method === 'POST' || method === 'PUT' || method === 'PATCH';
});
const body = computed(() => parseTryBody(hasBody.value ? bodyText.value : ''));
const canSend = computed(
  () =>
    selectedRoute.value &&
    !loading.value &&
    !loadingEndpoint.value &&
    !endpointError.value &&
    !body.value.error,
);
const responseText = computed(() => {
  const response = result.value?.response;
  if (typeof response === 'string') return response;
  return JSON.stringify(response, null, 2) ?? '';
});
const statusColor = computed(() => {
  const status = result.value?.status_code ?? 0;
  if (status >= 500) return 'red';
  if (status >= 400) return 'orange';
  if (status >= 200 && status < 300) return 'green';
  return 'default';
});
const billingLabels = { free: '免费', package: '套餐', per_call: '按量计费' };

function requestError(error: unknown) {
  const { businessMessage, message, traceId } = toApiError(error);
  const text = businessMessage || message;
  return traceId ? `${text}（Trace ID：${traceId}）` : text;
}

async function load() {
  const client = props.client;
  if (!client || !props.open) return;
  const current = ++sequence;
  loading.value = true;
  loadError.value = '';
  try {
    const [clientResult, grants, routeList] = await Promise.all([
      getGatewayClientApi(client.id),
      getGatewayClientGrantsApi(client.id),
      getGatewayRoutesApi(),
    ]);
    if (current !== sequence) return;
    const routeById = new Map(routeList.map((route) => [route.id, route]));
    clientInfo.value = clientResult;
    routes.value = activeGatewayGrants(grants).flatMap(({ route_id }) => {
      const route = routeById.get(route_id);
      return route ? [route] : [];
    });
    routeId.value = routes.value[0]?.id;
  } catch (error) {
    if (current === sequence) loadError.value = requestError(error);
  } finally {
    if (current === sequence) loading.value = false;
  }
}

watch([selectedRoute, endpointAttempt], async ([route], _, onCleanup) => {
  pathValues.value = Object.fromEntries(
    pathParameters.value.map((name) => [name, '']),
  );
  queryRows.value = [];
  bodyText.value = '';
  endpointError.value = '';
  sendError.value = '';
  result.value = undefined;
  loadingEndpoint.value = false;
  if (route?.route_type !== 'proxy') return;
  if (!route.integration_id || !route.endpoint_id) {
    endpointError.value = '代理路由缺少上游端点信息';
    return;
  }
  let active = true;
  onCleanup(() => {
    active = false;
  });
  loadingEndpoint.value = true;
  try {
    const endpoint = await getIntegrationEndpointApi(
      route.integration_id,
      route.endpoint_id,
    );
    if (!active) return;
    const parameters = endpoint.parameters ?? [];
    queryRows.value = parameters
      .filter((parameter) => parameter.in === 'query')
      .map(({ description, example, name, required }) => ({
        description,
        id: ++nextRowId,
        name,
        required,
        value: example ?? '',
      }));
    if (hasBody.value) bodyText.value = tryBodyExample(parameters);
  } catch (error) {
    if (active) endpointError.value = requestError(error);
  } finally {
    if (active) loadingEndpoint.value = false;
  }
});

function addQueryRow() {
  queryRows.value.push({ id: ++nextRowId, name: '', value: '' });
}

function removeQueryRow(id: number) {
  queryRows.value = queryRows.value.filter((row) => row.id !== id);
}

function formatBody() {
  if (body.value.value !== undefined)
    bodyText.value = JSON.stringify(body.value.value, null, 2);
}

async function send() {
  const client = props.client;
  const route = selectedRoute.value;
  if (!client || !route || !canSend.value || sending.value) return;
  sendError.value = '';
  let path: string;
  let query: Record<string, string>;
  try {
    path = resolveTryPath(route.path, pathValues.value);
    query = buildTryQuery(queryRows.value, proxy.value);
  } catch (error) {
    sendError.value =
      error instanceof Error ? error.message : '试调参数格式不正确';
    return;
  }
  const current = sequence;
  const payload = body.value.value;
  sending.value = true;
  try {
    const response = await tryGatewayClientApi(client.id, {
      ...(payload === undefined ? {} : { body: payload }),
      ...(Object.keys(query).length > 0 ? { query } : {}),
      path,
      route_id: route.id,
    });
    if (current === sequence) result.value = response;
  } catch (error) {
    if (current === sequence) sendError.value = requestError(error);
  } finally {
    if (current === sequence) sending.value = false;
  }
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    message.success('已复制');
  } catch {
    message.error('复制失败，请手动复制');
  }
}

function reset() {
  sequence++;
  clientInfo.value = undefined;
  routes.value = [];
  routeId.value = undefined;
  result.value = undefined;
  loadError.value = '';
  sendError.value = '';
  loading.value = false;
  sending.value = false;
}

watch(
  () => [props.open, props.client?.id] as const,
  ([open]) => {
    reset();
    if (open) void load();
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  sequence++;
});
</script>

<template>
  <Drawer
    :open="open"
    :title="clientInfo ? `试调 · ${clientInfo.name}` : '试调'"
    :width="760"
    :mask-closable="false"
    @close="emit('close')"
  >
    <Alert
      message="测试调用：不计费，但会记录日志。请求体与响应体只在当前页面临时显示。"
      type="info"
      show-icon
      class="mb-4"
    />
    <Alert
      v-if="loadError"
      type="error"
      show-icon
      :message="loadError"
      class="mb-4"
    >
      <template #action>
        <Button size="small" :disabled="loading" @click="load">重试</Button>
      </template>
    </Alert>
    <Spin :spinning="loading">
      <div v-if="routes.length" class="space-y-4">
        <div>
          <label for="gateway-try-route" class="mb-1 block">路由</label>
          <Select
            id="gateway-try-route"
            v-model:value="routeId"
            aria-label="试调路由"
            class="w-full"
            :options="
              routes.map(({ id, method, name, path }) => ({
                label: `${method} ${path} · ${name}`,
                value: id,
              }))
            "
            :disabled="sending"
          />
        </div>

        <template v-if="selectedRoute">
          <section aria-label="路由信息" class="space-y-2 rounded border p-3">
            <div class="flex items-baseline gap-2">
              <strong>{{ selectedRoute.method }}</strong>
              <code class="break-all">{{ selectedRoute.path }}</code>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <Tag :color="proxy ? 'blue' : 'default'">
                {{ proxy ? '代理' : '内置' }}
              </Tag>
              <span v-if="proxy">
                代理上游 · {{ selectedRoute.integration_name || '—' }} /
                {{ selectedRoute.endpoint_code || '—' }}
              </span>
            </div>
          </section>

          <Alert
            v-if="endpointError"
            type="error"
            show-icon
            :message="endpointError"
          >
            <template #action>
              <Button size="small" @click="endpointAttempt++">
                重试加载参数
              </Button>
            </template>
          </Alert>
          <Spin :spinning="loadingEndpoint">
            <div class="space-y-4">
              <fieldset v-if="pathParameters.length" class="space-y-2">
                <legend class="mb-1 font-medium">路径参数</legend>
                <div
                  v-for="name in pathParameters"
                  :key="name"
                  class="flex flex-wrap items-center gap-2"
                >
                  <label
                    :for="`gateway-try-path-${name}`"
                    class="min-w-28 break-all"
                  >
                    <span class="text-red-600" aria-hidden="true">*</span>
                    {{ name }}
                  </label>
                  <Input
                    :id="`gateway-try-path-${name}`"
                    v-model:value="pathValues[name]"
                    class="min-w-40 flex-1"
                    aria-required="true"
                    :disabled="sending"
                  />
                </div>
              </fieldset>

              <fieldset
                v-if="!loadingEndpoint && !endpointError"
                class="space-y-2"
              >
                <legend class="mb-1 font-medium">Query</legend>
                <div
                  v-for="(row, index) in queryRows"
                  :key="row.id"
                  class="space-y-1"
                >
                  <div class="flex items-center gap-2">
                    <span
                      v-if="proxy"
                      class="w-2 shrink-0 text-red-600"
                      aria-hidden="true"
                    >
                      {{ row.required ? '*' : '' }}
                    </span>
                    <Input
                      v-model:value="row.name"
                      :aria-label="`Query 名称 ${index + 1}`"
                      class="min-w-0 basis-1/3"
                      placeholder="名称"
                      :readonly="proxy"
                      :disabled="sending"
                    />
                    <Input
                      v-model:value="row.value"
                      :aria-label="
                        row.name
                          ? `Query 值 ${row.name}`
                          : `Query 值，第 ${index + 1} 行`
                      "
                      :aria-describedby="
                        row.description
                          ? `gateway-try-query-hint-${row.id}`
                          : undefined
                      "
                      :aria-required="row.required"
                      class="min-w-0 flex-1"
                      placeholder="值"
                      :disabled="sending"
                    />
                    <Button
                      v-if="!proxy"
                      :disabled="sending"
                      @click="removeQueryRow(row.id)"
                    >
                      删除
                    </Button>
                  </div>
                  <p
                    v-if="row.description"
                    :id="`gateway-try-query-hint-${row.id}`"
                    class="pl-4 text-xs text-muted-foreground"
                  >
                    {{ row.description }}
                  </p>
                </div>
                <p
                  v-if="proxy && !queryRows.length"
                  class="text-sm text-muted-foreground"
                >
                  此端点未声明 Query 参数
                </p>
                <Button v-if="!proxy" :disabled="sending" @click="addQueryRow">
                  添加参数
                </Button>
              </fieldset>

              <div v-if="hasBody && !loadingEndpoint && !endpointError">
                <div class="mb-1 flex items-center justify-between">
                  <label for="gateway-try-body" class="font-medium">
                    Body JSON
                  </label>
                  <Button
                    size="small"
                    :disabled="
                      sending || body.value === undefined || Boolean(body.error)
                    "
                    @click="formatBody"
                  >
                    格式化
                  </Button>
                </div>
                <Input.TextArea
                  id="gateway-try-body"
                  v-model:value="bodyText"
                  :rows="7"
                  :disabled="sending"
                  :status="body.error ? 'error' : undefined"
                  :aria-invalid="Boolean(body.error)"
                  :aria-describedby="
                    body.error ? 'gateway-try-body-error' : undefined
                  "
                  class="font-mono"
                  placeholder="可留空"
                />
                <p
                  v-if="body.error"
                  id="gateway-try-body-error"
                  role="alert"
                  class="mt-1 break-all text-sm text-red-600"
                >
                  {{ body.error }}
                </p>
              </div>
            </div>
          </Spin>
          <Alert v-if="sendError" type="error" show-icon :message="sendError" />
          <Button
            type="primary"
            :loading="sending"
            :disabled="!canSend || sending"
            @click="send"
          >
            发送试调
          </Button>
        </template>
      </div>
      <Empty
        v-else-if="!loading && !loadError"
        description="该客户端没有当前有效的路由授权"
      />
    </Spin>

    <section
      v-if="result"
      class="mt-6 border-t pt-4"
      aria-label="试调结果"
      data-testid="gateway-try-result"
    >
      <div class="mb-3 flex flex-wrap items-center gap-3">
        <strong>结果</strong>
        <Tag :color="statusColor">{{ result.status_code }}</Tag>
        <span>{{ result.latency_ms }} ms</span>
        <span>计费模式 {{ billingLabels[result.billing.mode] }}</span>
        <span>{{ result.billing.units }} 单位</span>
        <Tag>{{ result.billing.billed ? '已计费' : '不计费' }}</Tag>
        <Button
          size="small"
          :disabled="!canSend || sending"
          :loading="sending"
          @click="send"
        >
          重发
        </Button>
      </div>
      <div v-if="result.call_id || result.error_code" class="mb-3 space-y-2">
        <div v-if="result.call_id" class="flex flex-wrap items-center gap-2">
          <span>call_id</span>
          <code class="break-all">{{ result.call_id }}</code>
          <Button size="small" @click="copy(result.call_id)">
            复制 call_id
          </Button>
        </div>
        <div v-if="result.error_code" class="flex flex-wrap items-center gap-2">
          <span>error_code</span>
          <code>{{ result.error_code }}</code>
          <Button size="small" @click="copy(String(result.error_code))">
            复制 error_code
          </Button>
        </div>
      </div>
      <Alert
        v-if="result.truncated"
        message="响应体过长，已由服务端截断。"
        type="warning"
        show-icon
        class="mb-3"
      />
      <div class="mb-2 flex items-center justify-between">
        <span>响应体</span>
        <Button
          size="small"
          :disabled="!responseText"
          @click="copy(responseText)"
        >
          复制响应
        </Button>
      </div>
      <pre
        class="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded border p-3"
        >{{ responseText }}</pre>
    </section>
  </Drawer>
</template>
