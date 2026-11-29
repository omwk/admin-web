<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type {
  Integration,
  IntegrationCall,
  IntegrationEndpoint,
} from '#/api/model/integration';

import { computed, onMounted, ref } from 'vue';

import { Page } from '@vben/common-ui';

import {
  Alert,
  Button,
  Card,
  DatePicker,
  Drawer,
  Empty,
  Input,
  Select,
  Table,
  Tag,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  getIntegrationCallsApi,
  getIntegrationEndpointsApi,
  getIntegrationsApi,
} from '#/api/core/integration';
import { hasPermission } from '#/auth/permission';
import { formatDateTime } from '#/utils/datetime';
import Forbidden from '#/views/_core/fallback/forbidden.vue';

import { isIntegrationCallRangeAllowed } from '../shared/calls';
import { integrationErrorMessage } from '../shared/error';

defineOptions({ name: 'IntegrationCalls' });
const allowed = computed(() => hasPermission('integration:call:read'));
const integrations = ref<Integration[]>([]);
const rows = ref<IntegrationCall[]>([]);
const loading = ref(false);
const error = ref('');
const integrationId = ref<number>();
const endpointCode = ref('');
const status = ref<'' | 'failed' | 'success'>('');
const range = ref<[Dayjs, Dayjs]>([dayjs().subtract(24, 'hour'), dayjs()]);
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const detail = ref<IntegrationCall>();
const detailOpen = ref(false);
let sequence = 0;

const columns = [
  { dataIndex: 'called_at', title: '时间', width: 180 },
  { dataIndex: 'integration_name', title: '接入', width: 180 },
  { dataIndex: 'endpoint_code', title: '端点', width: 180 },
  { dataIndex: 'caller', title: '调用方', width: 100 },
  { dataIndex: 'status_code', title: '状态码', width: 100 },
  { dataIndex: 'latency_ms', title: '耗时', width: 100 },
  { dataIndex: 'bytes', title: '字节数', width: 160 },
  { dataIndex: 'trace_id', title: 'Trace', width: 240 },
];

async function refresh() {
  const current = ++sequence;
  const selectedRange = range.value;
  error.value = '';
  if (
    !isIntegrationCallRangeAllowed(
      selectedRange[0].valueOf(),
      selectedRange[1].valueOf(),
    )
  ) {
    rows.value = [];
    total.value = 0;
    error.value = '时间范围不能超过 30 天';
    return;
  }
  loading.value = true;
  try {
    let endpointId: number | undefined;
    const code = endpointCode.value.trim();
    if (code) {
      if (integrationId.value === undefined) {
        rows.value = [];
        total.value = 0;
        error.value = '按端点 code 筛选时请先选择接入定义';
        return;
      }
      const endpoints = await getIntegrationEndpointsApi(integrationId.value);
      const endpoint: IntegrationEndpoint | undefined = endpoints.find(
        (item) => item.code === code,
      );
      if (!endpoint) {
        rows.value = [];
        total.value = 0;
        return;
      }
      endpointId = endpoint.id;
    }
    const result = await getIntegrationCallsApi({
      ...(endpointId === undefined ? {} : { endpoint_id: endpointId }),
      from: selectedRange[0].toISOString(),
      integration_id: integrationId.value,
      page: page.value,
      page_size: pageSize.value,
      ...(status.value ? { status: status.value } : {}),
      to: selectedRange[1].toISOString(),
    });
    if (current === sequence) {
      rows.value = result.list;
      total.value = result.total;
    }
  } catch (error_) {
    if (current === sequence) {
      rows.value = [];
      total.value = 0;
      error.value = integrationErrorMessage(error_);
    }
  } finally {
    if (current === sequence) loading.value = false;
  }
}

async function loadIntegrations() {
  try {
    const firstPage = await getIntegrationsApi({ page: 1, page_size: 100 });
    const allIntegrations = [...firstPage.list];
    for (let page = 2; allIntegrations.length < firstPage.total; page += 1) {
      const nextPage = await getIntegrationsApi({ page, page_size: 100 });
      if (nextPage.list.length === 0) break;
      allIntegrations.push(...nextPage.list);
    }
    integrations.value = allIntegrations;
  } catch (error_) {
    error.value = integrationErrorMessage(error_);
  }
}

function openDetail(call: IntegrationCall) {
  detail.value = call;
  detailOpen.value = true;
}

function closeDetail() {
  detailOpen.value = false;
  detail.value = undefined;
}

async function copyTrace() {
  const traceId = detail.value?.trace_id;
  if (!traceId) return;
  try {
    await navigator.clipboard.writeText(traceId);
  } catch {
    error.value = '复制 trace_id 失败';
  }
}

onMounted(async () => {
  if (!allowed.value) return;
  await loadIntegrations();
  await refresh();
});
</script>

<template>
  <Forbidden v-if="!allowed" />
  <Page v-else title="接入调用日志">
    <Card data-testid="integration-calls-page">
      <div
        class="mb-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-5"
      >
        <div>
          <div class="mb-1 text-sm">接入定义</div>
          <Select
            v-model:value="integrationId"
            aria-label="接入定义筛选"
            allow-clear
            class="w-full"
            :options="
              integrations.map(({ id, name }) => ({ label: name, value: id }))
            "
          />
        </div>
        <div>
          <div class="mb-1 text-sm">端点 code</div>
          <Input v-model:value="endpointCode" aria-label="端点 code 筛选" />
        </div>
        <div>
          <div class="mb-1 text-sm">状态</div>
          <Select
            v-model:value="status"
            aria-label="调用状态筛选"
            class="w-full"
            :options="[
              { label: '全部', value: '' },
              { label: '成功', value: 'success' },
              { label: '失败', value: 'failed' },
            ]"
          />
        </div>
        <div class="xl:col-span-2">
          <div class="mb-1 text-sm">时间范围</div>
          <DatePicker.RangePicker
            v-model:value="range"
            aria-label="调用时间范围"
            show-time
            class="w-full"
          />
        </div>
      </div>
      <div class="mb-4 flex justify-end">
        <Button
          type="primary"
          :loading="loading"
          @click="
            page = 1;
            void refresh();
          "
        >
          查询
        </Button>
      </div>
      <Alert
        v-if="error"
        :message="error"
        type="error"
        show-icon
        class="mb-4"
      />
      <Table
        row-key="id"
        data-testid="integration-call-list"
        :columns="columns"
        :data-source="rows"
        :loading="loading"
        :scroll="{ x: 1260 }"
        :pagination="{ current: page, pageSize, total, showSizeChanger: true }"
        @change="
          (pagination) => {
            page = pagination.current ?? 1;
            pageSize = pagination.pageSize ?? 20;
            void refresh();
          }
        "
        @row="
          (record: IntegrationCall) => ({ onClick: () => openDetail(record) })
        "
      >
        <template #emptyText>
          <Empty v-if="!loading && !error" description="暂无调用记录" />
          <span v-else>{{ error || '正在加载' }}</span>
        </template>
        <template #bodyCell="{ column, record }">
          <span v-if="column.dataIndex === 'called_at'">{{
            formatDateTime(record.called_at)
          }}</span>
          <Tag
            v-else-if="column.dataIndex === 'status_code'"
            :color="
              record.status_code >= 200 && record.status_code < 400
                ? 'green'
                : 'red'
            "
          >
            {{ record.status_code }}
          </Tag>
          <template v-else-if="column.dataIndex === 'bytes'">
            {{ record.req_bytes }}/{{ record.resp_bytes }}
          </template>
          <template v-else-if="column.dataIndex === 'trace_id'">
            {{ record.trace_id }}
          </template>
          <span v-else-if="column.dataIndex === 'caller'">{{
            record.caller === 'debug' ? '调试' : '同步'
          }}</span>
          <template v-else-if="column.dataIndex === 'latency_ms'">
            {{ record.latency_ms }} ms
          </template>
          <template v-else-if="column.dataIndex === 'integration_name'">
            {{ record.integration_name }}
          </template>
          <template v-else-if="column.dataIndex === 'endpoint_code'">
            {{ record.endpoint_code }}
          </template>
        </template>
      </Table>
    </Card>
    <Drawer
      :open="detailOpen"
      title="调用详情"
      :width="520"
      @close="closeDetail"
    >
      <template v-if="detail">
        <dl class="grid grid-cols-[120px_1fr] gap-x-3 gap-y-4 text-sm">
          <dt class="text-muted-foreground">Trace ID</dt>
          <dd class="break-all font-mono">{{ detail.trace_id }}</dd>
          <dt></dt>
          <dd>
            <Button size="small" @click="copyTrace">复制 Trace ID</Button>
          </dd>
          <dt class="text-muted-foreground">错误码</dt>
          <dd>{{ detail.error_code ?? '—' }}</dd>
          <dt class="text-muted-foreground">请求字节数</dt>
          <dd>{{ detail.req_bytes }}</dd>
          <dt class="text-muted-foreground">响应字节数</dt>
          <dd>{{ detail.resp_bytes }}</dd>
          <dt class="text-muted-foreground">状态码</dt>
          <dd>{{ detail.status_code }}</dd>
          <dt class="text-muted-foreground">耗时</dt>
          <dd>{{ detail.latency_ms }} ms</dd>
          <dt class="text-muted-foreground">调用时间</dt>
          <dd>{{ formatDateTime(detail.called_at) }}</dd>
        </dl>
      </template>
    </Drawer>
  </Page>
</template>
