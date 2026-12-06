<script lang="ts" setup>
import type { PortalUsagePage, PortalUsageSummary } from '#/api/model/portal';

import { computed, onMounted, ref } from 'vue';

import {
  Alert,
  Button,
  Card,
  Empty,
  Radio,
  Statistic,
  Table,
  Typography,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { getPortalUsageApi, getPortalUsageSummaryApi } from '#/api/core/portal';
import { gatewayErrorMessage } from '#/views/open-platform/shared/gateway-error';

import {
  formatPortalDate,
  formatPortalMoney,
  formatPortalRate,
} from '../shared/format';

defineOptions({ name: 'PortalUsage' });
const rangeDays = ref<7 | 30>(7);
const page = ref(1);
const pageSize = 20;
const rows = ref<PortalUsagePage>();
const summary = ref<PortalUsageSummary>();
const loading = ref(false);
const error = ref('');
let requestSequence = 0;
const query = computed(() => ({
  from: dayjs().subtract(rangeDays.value, 'day').toISOString(),
  to: dayjs().toISOString(),
  page: page.value,
  page_size: pageSize,
}));
const columns = [
  { dataIndex: 'called_at', title: '时间', width: 190 },
  { dataIndex: 'route_code', title: '路由', width: 240 },
  { dataIndex: 'status_code', title: '状态码', width: 100 },
  { dataIndex: 'latency_ms', title: '耗时', width: 100 },
  { dataIndex: 'cost_cents', title: '费用', width: 120 },
  { dataIndex: 'trace_id', title: 'Trace', width: 260 },
];

async function load() {
  const sequence = ++requestSequence;
  loading.value = true;
  error.value = '';
  try {
    const [detail, totals] = await Promise.all([
      getPortalUsageApi(query.value),
      getPortalUsageSummaryApi({
        from: query.value.from,
        to: query.value.to,
      }),
    ]);
    if (sequence === requestSequence) {
      rows.value = detail;
      summary.value = totals;
    }
  } catch (error_) {
    if (sequence === requestSequence) {
      rows.value = undefined;
      summary.value = undefined;
      error.value = gatewayErrorMessage(error_);
    }
  } finally {
    if (sequence === requestSequence) loading.value = false;
  }
}

async function selectRange(value: 7 | 30) {
  rangeDays.value = value;
  page.value = 1;
  await load();
}

async function changePage(value: number) {
  page.value = value;
  await load();
}

async function copyTrace(value: string) {
  try {
    await navigator.clipboard.writeText(value);
  } catch (error_) {
    error.value = gatewayErrorMessage(error_);
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-6" data-testid="portal-usage">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold">用量</h1>
        <p class="mt-1 text-sm text-muted-foreground">查看调用统计和明细。</p>
      </div>
      <Radio.Group
        :value="rangeDays"
        button-style="solid"
        option-type="button"
        :options="[
          { label: '近 7 天', value: 7 },
          { label: '近 30 天', value: 30 },
        ]"
        aria-label="用量时间范围"
        @change="selectRange($event.target.value)"
      />
    </div>
    <Alert v-if="error" :message="error" type="error" show-icon>
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card>
        <Statistic
          title="调用数"
          :value="summary?.total_calls ?? '—'"
          :loading="loading"
        />
      </Card>
      <Card>
        <Statistic
          title="成功率"
          :value="summary ? formatPortalRate(summary.success_rate) : '—'"
          :loading="loading"
        />
      </Card>
      <Card>
        <Statistic
          title="P95 耗时"
          :value="summary ? `${summary.p95_latency_ms} ms` : '—'"
          :loading="loading"
        />
      </Card>
      <Card>
        <Statistic
          title="费用"
          :value="summary ? formatPortalMoney(summary.cost_cents) : '—'"
          :loading="loading"
        />
      </Card>
    </div>
    <Card title="调用明细">
      <Table
        row-key="trace_id"
        data-testid="portal-usage-list"
        :columns="columns"
        :data-source="rows?.list ?? []"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 1060 }"
      >
        <template #emptyText>
          <Empty
            v-if="!loading && !error"
            description="所选时间范围内没有调用"
          />
          <span v-else>{{
            error ? '用量明细加载失败，请重试' : '正在加载'
          }}</span>
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'called_at'">
            {{ formatPortalDate(record.called_at) }}
          </template>
          <template v-else-if="column.dataIndex === 'latency_ms'">
            {{ record.latency_ms }} ms
          </template>
          <template v-else-if="column.dataIndex === 'cost_cents'">
            {{ formatPortalMoney(record.cost_cents) }}
          </template>
          <template v-else-if="column.dataIndex === 'trace_id'">
            <Typography.Text copyable @click="copyTrace(record.trace_id)">
              {{ record.trace_id }}
            </Typography.Text>
          </template>
        </template>
      </Table>
      <div class="mt-4 flex items-center justify-between">
        <span class="text-sm text-muted-foreground">共</span>
        <span class="text-sm text-muted-foreground">{{
          rows?.total ?? 0
        }}</span>
        <span class="text-sm text-muted-foreground">条</span>
        <div class="flex gap-2">
          <Button
            :disabled="loading || page <= 1"
            @click="changePage(page - 1)"
          >
            上一页
          </Button>
          <span class="self-center text-sm">{{ page }}</span>
          <Button
            :disabled="loading || page * pageSize >= (rows?.total ?? 0)"
            @click="changePage(page + 1)"
          >
            下一页
          </Button>
        </div>
      </div>
    </Card>
  </div>
</template>
