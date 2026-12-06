<script lang="ts" setup>
import type { PortalAccount, PortalUsage } from '#/api/model/portal';

import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { Alert, Button, Card, Empty, Statistic, Table } from 'ant-design-vue';
import dayjs from 'dayjs';

import { getPortalAccountApi, getPortalUsageApi } from '#/api/core/portal';
import { gatewayErrorMessage } from '#/views/open-platform/shared/gateway-error';

import { formatPortalDate, formatPortalMoney } from '../shared/format';

defineOptions({ name: 'PortalOverview' });
const router = useRouter();
const account = ref<PortalAccount>();
const recentCalls = ref<PortalUsage[]>([]);
const loading = ref(false);
const error = ref('');
const columns = [
  { dataIndex: 'called_at', title: '时间', width: 190 },
  { dataIndex: 'path', title: '路由' },
  { dataIndex: 'status_code', title: '状态', width: 100 },
  { dataIndex: 'latency_ms', title: '耗时', width: 110 },
  { dataIndex: 'cost_cents', title: '费用', width: 120 },
];

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [overview, calls] = await Promise.all([
      getPortalAccountApi(),
      getPortalUsageApi({
        from: dayjs().subtract(7, 'day').toISOString(),
        to: dayjs().toISOString(),
        page: 1,
        page_size: 5,
      }),
    ]);
    account.value = overview;
    recentCalls.value = calls.list;
  } catch (error_) {
    account.value = undefined;
    recentCalls.value = [];
    error.value = gatewayErrorMessage(error_);
  } finally {
    loading.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-6" data-testid="portal-overview">
    <div>
      <h1 class="text-2xl font-semibold">概览</h1>
      <p class="mt-1 text-sm text-muted-foreground">查看账户余额与近期调用。</p>
    </div>
    <Alert v-if="error" :message="error" type="error" show-icon>
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <div class="grid gap-4 md:grid-cols-3">
      <Card>
        <Statistic
          title="当前余额"
          :value="account ? formatPortalMoney(account.balance_cents) : '—'"
          :loading="loading"
        />
      </Card>
      <Card>
        <Statistic
          title="本月消费"
          :value="account ? formatPortalMoney(account.month_spent_cents) : '—'"
          :loading="loading"
        />
      </Card>
      <Card>
        <Statistic
          title="Key 数量"
          :value="account?.key_count ?? '—'"
          :loading="loading"
        />
      </Card>
    </div>
    <Card title="最近调用">
      <Table
        row-key="trace_id"
        data-testid="portal-recent-calls"
        :columns="columns"
        :data-source="recentCalls"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 760 }"
      >
        <template #emptyText>
          <Empty v-if="!loading && !error" description="暂无调用记录" />
          <span v-else>{{
            error ? '调用记录加载失败，请重试' : '正在加载'
          }}</span>
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'called_at'">
            {{ formatPortalDate(record.called_at) }}
          </template>
          <template v-else-if="column.dataIndex === 'status_code'">
            {{ record.status_code }}
          </template>
          <template v-else-if="column.dataIndex === 'latency_ms'">
            {{ record.latency_ms }} ms
          </template>
          <template v-else-if="column.dataIndex === 'cost_cents'">
            {{ formatPortalMoney(record.cost_cents) }}
          </template>
        </template>
      </Table>
      <div class="mt-3 flex justify-end">
        <Button type="link" @click="router.push('/portal/usage')">
          查看全部 →
        </Button>
      </div>
    </Card>
  </div>
</template>
