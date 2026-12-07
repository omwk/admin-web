<script lang="ts" setup>
import type {
  PortalKey,
  PortalListedKey,
  PortalPublicRoute,
  PortalRouteDetail,
  PortalRouteGrant,
  PortalTryInput,
  PortalTryResult,
} from '#/api/model/portal';

import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Card,
  Descriptions,
  DescriptionsItem,
  Drawer,
  Empty,
  Input,
  Select,
  Spin,
  Table,
  Tag,
  Typography,
} from 'ant-design-vue';

import {
  getPortalKeyRoutesApi,
  getPortalKeysApi,
  getPortalMetaApi,
  getPortalRouteDetailApi,
  getPortalRoutesApi,
  tryPortalKeyRouteApi,
} from '#/api/core/portal';
import { gatewayErrorMessage } from '#/views/open-platform/shared/gateway-error';

import { formatPortalMoney } from '../shared/format';

defineOptions({ name: 'PortalDocs' });

interface SubscribedRoute extends PortalPublicRoute, PortalRouteGrant {
  apiKey: PortalListedKey;
}

const router = useRouter();
const meta = ref<{ public_base_url: string; signature_version: string }>();
const keys = ref<PortalListedKey[]>([]);
const routes = ref<SubscribedRoute[]>([]);
const details = ref<Record<number, PortalRouteDetail>>({});
const loading = ref(false);
const error = ref('');
const detailError = ref('');
const debugOpen = ref(false);
const selectedKeyId = ref<number>();
const selectedGrantId = ref<number>();
const detailLoading = ref(false);
const sending = ref(false);
const debugError = ref('');
const result = ref<PortalTryResult>();
const fields = reactive<Record<string, string>>({});
const bodyText = ref('');
const expandedRowKeys = ref<number[]>([]);

const keyChoices = computed(() =>
  keys.value.filter(
    (key) =>
      key.status === 'active' &&
      routes.value.some(
        (route) => route.apiKey.id === key.id && route.status === 'active',
      ),
  ),
);
const debugRoutes = computed(() =>
  routes.value.filter(
    (route) =>
      route.apiKey.id === selectedKeyId.value && route.status === 'active',
  ),
);
const selectedRoute = computed(() =>
  debugRoutes.value.find((route) => route.grant_id === selectedGrantId.value),
);
const selectedDetail = computed(() =>
  selectedRoute.value ? details.value[selectedRoute.value.route_id] : undefined,
);
const columns = [
  { dataIndex: 'method', title: '方法', width: 90 },
  { dataIndex: 'path', title: '路径' },
  { dataIndex: 'route_name', title: '名称', width: 180 },
  { dataIndex: 'billing', title: '计费', width: 100 },
  { dataIndex: 'parameter_count', title: '参数数', width: 90 },
  { dataIndex: 'actions', title: '操作', width: 100 },
];

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [nextMeta, nextKeys, publicRoutes] = await Promise.all([
      getPortalMetaApi(),
      getPortalKeysApi(),
      getPortalRoutesApi(),
    ]);
    const publicRouteById = new Map(
      publicRoutes.map((route) => [route.id, route]),
    );
    const activeKeys = nextKeys.filter((key) => key.status === 'active');
    const grantsByKey = await Promise.all(
      activeKeys.map(async (apiKey) => ({
        apiKey,
        grants: await getPortalKeyRoutesApi(apiKey.id),
      })),
    );
    meta.value = nextMeta;
    keys.value = activeKeys;
    routes.value = grantsByKey.flatMap(({ apiKey, grants }) =>
      grants.flatMap((grant) => {
        const publicRoute = publicRouteById.get(grant.route_id);
        return publicRoute ? [{ ...grant, ...publicRoute, apiKey }] : [];
      }),
    );
  } catch (error_) {
    error.value = gatewayErrorMessage(error_);
    routes.value = [];
  } finally {
    loading.value = false;
  }
}

function billingText(route: SubscribedRoute) {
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

async function loadDetail(routeId: number) {
  if (details.value[routeId]) return;
  detailLoading.value = true;
  detailError.value = '';
  try {
    details.value[routeId] = await getPortalRouteDetailApi(routeId);
  } catch (error_) {
    detailError.value = gatewayErrorMessage(error_);
  } finally {
    detailLoading.value = false;
  }
}

function toggleExpanded(route: SubscribedRoute) {
  if (expandedRowKeys.value.includes(route.grant_id)) {
    expandedRowKeys.value = expandedRowKeys.value.filter(
      (id) => id !== route.grant_id,
    );
  } else {
    expandedRowKeys.value = [...expandedRowKeys.value, route.grant_id];
    void loadDetail(route.route_id);
  }
}

function openDebug(route: SubscribedRoute) {
  debugError.value = '';
  result.value = undefined;
  selectedKeyId.value = route.apiKey.id;
  selectedGrantId.value = route.grant_id;
  debugOpen.value = true;
  void loadDetail(route.route_id);
}

function setDefaults(detail: PortalRouteDetail | undefined) {
  for (const name of Object.keys(fields)) fields[name] = '';
  bodyText.value = '';
  if (!detail) return;
  for (const parameter of detail.parameters) {
    fields[parameter.name] = parameter.example;
  }
  if (detail.method !== 'GET' && Object.keys(detail.sample.body).length > 0) {
    bodyText.value = JSON.stringify(detail.sample.body, null, 2);
  }
}

watch(selectedDetail, (detail) => setDefaults(detail));
watch(selectedKeyId, () => {
  if (!selectedRoute.value) {
    selectedGrantId.value = debugRoutes.value[0]?.grant_id;
  }
});

const canonicalExample = [
  'GET',
  '/open/v1/xxx',
  '<按 key 排序并 URL 编码的 query>',
  '<timestamp>',
  '<nonce>',
  '<sha256hex(body)>',
  'v2',
  '<APP_ID>',
  '<IDEMPOTENCY_KEY>',
].join('\n');

function buildTryInput(detail: PortalRouteDetail): PortalTryInput | undefined {
  const pathParameters = detail.parameters.filter((item) => item.in === 'path');
  let requestPath = detail.path;
  for (const parameter of pathParameters) {
    const value = fields[parameter.name]?.trim() ?? '';
    if (parameter.required && !value) {
      debugError.value = `请填写必填参数 ${parameter.name}`;
      return undefined;
    }
    const encoded = encodeURIComponent(value);
    requestPath = requestPath
      .split('/')
      .map((segment) =>
        segment === `{${parameter.name}}` || segment === `:${parameter.name}`
          ? encoded
          : segment,
      )
      .join('/');
  }

  const query: Record<string, string> = {};
  for (const parameter of detail.parameters.filter(
    (item) => item.in === 'query',
  )) {
    const value = fields[parameter.name]?.trim() ?? '';
    if (parameter.required && !value) {
      debugError.value = `请填写必填参数 ${parameter.name}`;
      return undefined;
    }
    if (value) query[parameter.name] = value;
  }

  const input: PortalTryInput = { route_id: detail.id, path: requestPath };
  if (Object.keys(query).length > 0) input.query = query;
  const bodyParameters = detail.parameters.filter((item) => item.in === 'body');
  const bodyFields: Record<string, unknown> = {};
  for (const parameter of bodyParameters) {
    const value = fields[parameter.name]?.trim() ?? '';
    if (parameter.required && !value) {
      debugError.value = `请填写必填参数 ${parameter.name}`;
      return undefined;
    }
    if (value) bodyFields[parameter.name] = value;
  }
  if (detail.method !== 'GET' && bodyText.value.trim()) {
    try {
      const body: unknown = JSON.parse(bodyText.value);
      if (body === null || Array.isArray(body) || typeof body !== 'object') {
        debugError.value = 'Body 必须是 JSON 对象';
        return undefined;
      }
      input.body = { ...(body as Record<string, unknown>), ...bodyFields };
    } catch {
      debugError.value = 'Body 不是有效的 JSON';
      return undefined;
    }
  } else if (Object.keys(bodyFields).length > 0) {
    input.body = bodyFields;
  }
  return input;
}

async function sendTry() {
  const apiKey: PortalKey | undefined = keys.value.find(
    (key) => key.id === selectedKeyId.value,
  );
  const route = selectedRoute.value;
  const detail = selectedDetail.value;
  if (!apiKey || !route || !detail || sending.value) return;
  debugError.value = '';
  result.value = undefined;
  const input = buildTryInput(detail);
  if (!input) return;
  sending.value = true;
  try {
    result.value = await tryPortalKeyRouteApi(apiKey.id, input);
  } catch (error_) {
    debugError.value = gatewayErrorMessage(error_);
  } finally {
    sending.value = false;
  }
}

async function copyResult() {
  if (!result.value) return;
  try {
    await navigator.clipboard.writeText(
      JSON.stringify(result.value.response, null, 2),
    );
  } catch (error_) {
    debugError.value = gatewayErrorMessage(error_);
  }
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error_) {
    error.value = gatewayErrorMessage(error_);
  }
}

const nodeExample = `const crypto = require('node:crypto');
const method = 'GET';
const path = '/open/v1/xxx';
const query = 'a=1&b=2'; // keys sorted, values URL encoded
const ts = String(Math.floor(Date.now() / 1000));
const nonce = crypto.randomBytes(16).toString('hex');
const bodyHash = crypto.createHash('sha256').update('').digest('hex');
const appId = '<APP_ID>';
const idempotencyKey = '<IDEMPOTENCY_KEY>';
const secret = '<KEY_SECRET_PLACEHOLDER>';
const canonical =
  [method, path, query, ts, nonce, bodyHash].join('\\n') +
  ['', 'v2', appId, idempotencyKey].join('\\n');
const signature = crypto
  .createHmac('sha256', secret)
  .update(canonical)
  .digest('base64');`;

const pythonExample = `import base64, hashlib, hmac, secrets, time
method = 'GET'
path = '/open/v1/xxx'
query = 'a=1&b=2'  # keys sorted, values URL encoded
ts = str(int(time.time()))
nonce = secrets.token_hex(16)
body_hash = hashlib.sha256(b'').hexdigest()
app_id = '<APP_ID>'
idem = '<IDEMPOTENCY_KEY>'
secret = '<KEY_SECRET_PLACEHOLDER>'
canonical = "\\n".join([method, path, query, ts, nonce, body_hash]) + f"\\nv2\\n{app_id}\\n{idem}"
signature = base64.b64encode(hmac.new(secret.encode(), canonical.encode(), hashlib.sha256).digest()).decode()`;

onMounted(() => void load());
</script>

<template>
  <div class="space-y-6" data-testid="portal-docs">
    <div>
      <h1 class="text-2xl font-semibold">接入文档</h1>
      <p class="mt-1 text-sm text-muted-foreground">
        通过 API 网关安全调用已订阅接口。
      </p>
    </div>
    <Alert v-if="error" :message="error" type="error" show-icon>
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>

    <Card title="快速开始" data-testid="portal-quick-start">
      <ol class="space-y-4">
        <li class="flex flex-wrap items-center justify-between gap-3">
          <span>① 创建 Key，获取 AppID 和一次性密钥</span>
          <Button @click="router.push({ name: 'PortalKeys' })">
            前往我的 Key
          </Button>
        </li>
        <li class="flex flex-wrap items-center justify-between gap-3">
          <span>② 在 Key 管理中订阅需要调用的 API</span>
          <Button @click="router.push({ name: 'PortalKeys' })">
            管理订阅 API
          </Button>
        </li>
        <li class="flex flex-wrap items-center justify-between gap-3">
          <span>③ 调用时携带 AppID、Timestamp、Nonce 和 Signature</span>
          <div class="flex flex-wrap items-center gap-3">
            <Typography.Text
              :copyable="meta && { text: meta.public_base_url }"
              :content="meta?.public_base_url"
            />
            <Button href="#portal-signature">查看签名说明</Button>
          </div>
        </li>
      </ol>
    </Card>

    <Card
      id="portal-signature"
      title="鉴权与签名"
      data-testid="portal-signature"
    >
      <p class="mb-3 text-sm leading-6">
        使用 Key secret 通过 HMAC-SHA256 对 canonical string 签名，结果使用
        Base64 编码（44 字符）。Timestamp 为 Unix 秒，Nonce 每次随机生成。
      </p>
      <Typography.Paragraph :copyable="{ text: canonicalExample }">
        <pre
          class="whitespace-pre-wrap rounded bg-muted p-3 font-mono text-sm"
          >{{ canonicalExample }}</pre>
      </Typography.Paragraph>
      <p class="mb-3 text-sm">签名头部</p>
      <code class="block whitespace-pre-wrap break-all text-sm">{{
        'X-App-Id · X-Timestamp · X-Nonce · X-Signature · X-Signature-Version: 2 · Idempotency-Key'
      }}</code>
      <div class="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <div class="mb-2 flex items-center justify-between">
            <h3 class="font-medium">Node.js</h3>
            <Button size="small" @click="copyText(nodeExample)">
              复制代码
            </Button>
          </div>
          <pre
            class="overflow-auto rounded bg-muted p-3 text-xs"
            data-testid="portal-node-example"
            >{{ nodeExample }}</pre>
        </div>
        <div>
          <div class="mb-2 flex items-center justify-between">
            <h3 class="font-medium">Python</h3>
            <Button size="small" @click="copyText(pythonExample)">
              复制代码
            </Button>
          </div>
          <pre
            class="overflow-auto rounded bg-muted p-3 text-xs"
            data-testid="portal-python-example"
            >{{ pythonExample }}</pre>
        </div>
      </div>
    </Card>

    <Card title="我订阅的 API" data-testid="portal-subscribed-routes">
      <div v-if="loading" class="py-8 text-center" role="status">
        <Spin tip="正在加载订阅" />
      </div>
      <Empty
        v-else-if="routes.length === 0 && !error"
        description="还没有已订阅的 API，请前往我的 Key → 订阅 API"
      >
        <Button type="primary" @click="router.push({ name: 'PortalKeys' })">
          前往我的 Key
        </Button>
      </Empty>
      <Table
        v-else
        row-key="grant_id"
        :columns="columns"
        :data-source="routes"
        :pagination="false"
        :expanded-row-keys="expandedRowKeys"
        :scroll="{ x: 740 }"
        @expand="
          (_expanded: boolean, record: SubscribedRoute) =>
            toggleExpanded(record)
        "
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'billing'">
            {{ billingText(record as SubscribedRoute) }}
          </template>
          <template v-else-if="column.dataIndex === 'parameter_count'">
            {{ details[record.route_id]?.parameters.length ?? '—' }}
          </template>
          <Button
            v-else-if="column.dataIndex === 'actions'"
            size="small"
            :disabled="record.status !== 'active'"
            @click.stop="openDebug(record as SubscribedRoute)"
          >
            调试
          </Button>
        </template>
        <template #expandedRowRender="{ record }">
          <Alert
            v-if="detailError"
            :message="detailError"
            type="error"
            show-icon
          >
            <template #action>
              <Button size="small" @click="loadDetail(record.route_id)">
                重试
              </Button>
            </template>
          </Alert>
          <div v-else-if="detailLoading" class="py-4 text-center" role="status">
            <Spin tip="正在加载参数" />
          </div>
          <Table
            v-else-if="details[record.route_id]"
            row-key="name"
            size="small"
            :columns="[
              { dataIndex: 'name', title: '名称' },
              { dataIndex: 'in', title: '位置' },
              { dataIndex: 'required', title: '必填' },
              { dataIndex: 'type', title: '类型' },
              { dataIndex: 'example', title: '示例' },
              { dataIndex: 'description', title: '说明' },
            ]"
            :data-source="details[record.route_id]?.parameters"
            :pagination="false"
            :scroll="{ x: 700 }"
          >
            <template #bodyCell="{ column, record: parameter }">
              <template v-if="column.dataIndex === 'required'">
                {{ parameter.required ? '是' : '否' }}
              </template>
            </template>
          </Table>
        </template>
      </Table>
    </Card>

    <Card title="错误码" data-testid="portal-error-codes">
      <Table
        :columns="[
          { dataIndex: 'code', title: '错误码', width: 140 },
          { dataIndex: 'description', title: '说明' },
        ]"
        :data-source="[
          {
            code: 80101,
            description: '缺少鉴权头 / 应用不可用（禁用或不存在）',
          },
          { code: 80102, description: '签名无效（含密钥已吊销或过期）' },
          { code: 80103, description: '时间戳超出 ±5 分钟或 nonce 重放' },
          { code: 80104, description: '未订阅该路由' },
          { code: 80105, description: '来源 IP 未授权' },
          { code: 80201, description: '上游服务返回错误 / 接口不可用' },
          { code: 80202, description: '上游服务不可用' },
          { code: 80203, description: '上游响应过大' },
          { code: 80204, description: 'Key 已达消费上限' },
        ]"
        row-key="code"
        :pagination="false"
      />
    </Card>

    <Drawer
      :open="debugOpen"
      title="在线调试"
      width="min(680px, 100vw)"
      @close="debugOpen = false"
    >
      <Alert
        message="试调请求由服务端签名，标记为 test=true，不计费。前端不会获取 Key secret。"
        type="info"
        show-icon
        class="mb-4"
      />
      <Alert
        v-if="debugError"
        :message="debugError"
        type="error"
        show-icon
        class="mb-4"
      />
      <div class="space-y-4">
        <label class="block">
          <span class="mb-1 block text-sm">Key</span>
          <Select
            v-model:value="selectedKeyId"
            class="w-full"
            :options="
              keyChoices.map((key) => ({ value: key.id, label: key.name }))
            "
            placeholder="选择有订阅 API 的 Key"
          />
        </label>
        <label class="block">
          <span class="mb-1 block text-sm">接口</span>
          <Select
            v-model:value="selectedGrantId"
            class="w-full"
            :options="
              debugRoutes.map((route) => ({
                value: route.grant_id,
                label: `${route.method} ${route.path}`,
              }))
            "
            placeholder="选择已订阅的 API"
          />
        </label>
        <div v-if="selectedDetail" class="space-y-3">
          <div
            v-for="parameter in selectedDetail.parameters"
            :key="parameter.name"
          >
            <label
              :for="`portal-debug-${parameter.name}`"
              class="mb-1 block text-sm"
            >
              {{ parameter.name }} · {{ parameter.in }}
              <span v-if="parameter.required">（必填）</span>
            </label>
            <Input
              :id="`portal-debug-${parameter.name}`"
              v-model:value="fields[parameter.name]"
              :placeholder="parameter.example || parameter.description"
            />
            <p
              v-if="parameter.description"
              class="mt-1 text-xs text-muted-foreground"
            >
              {{ parameter.description }}
            </p>
          </div>
          <label v-if="selectedDetail.method !== 'GET'" class="block">
            <span class="mb-1 block text-sm">Body（JSON）</span>
            <Input.TextArea
              v-model:value="bodyText"
              :rows="5"
              placeholder="{}"
            />
          </label>
          <Button type="primary" :loading="sending" @click="sendTry">
            发送
          </Button>
        </div>
        <div v-else-if="detailLoading" class="py-6 text-center" role="status">
          <Spin tip="正在加载接口参数" />
        </div>
        <Descriptions v-if="result" bordered size="small" :column="1">
          <DescriptionsItem label="状态码">
            {{ result.status_code }}
          </DescriptionsItem>
          <DescriptionsItem label="耗时">
            {{ result.latency_ms }} ms
          </DescriptionsItem>
          <DescriptionsItem label="计费状态">
            <Tag :color="result.billing.billed ? 'red' : 'green'">
              test={{ result.test }} ·
              {{ result.billing.billed ? '已计费' : '不计费' }}
            </Tag>
          </DescriptionsItem>
          <DescriptionsItem v-if="result.error_code" label="错误码">
            {{ result.error_code }}
          </DescriptionsItem>
          <DescriptionsItem v-if="result.truncated" label="响应提示">
            响应内容已截断
          </DescriptionsItem>
          <DescriptionsItem label="响应 JSON">
            <div class="mb-2 flex justify-end">
              <Button size="small" @click="copyResult">复制响应</Button>
            </div>
            <pre
              class="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-3 text-xs"
              >{{ JSON.stringify(result.response, null, 2) }}</pre>
          </DescriptionsItem>
        </Descriptions>
      </div>
    </Drawer>
  </div>
</template>
