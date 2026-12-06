<script lang="ts" setup>
import type { PortalWalletTransaction } from '#/api/model/portal';

import { onMounted, ref } from 'vue';

import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  message,
  Modal,
  Statistic,
  Table,
  Tag,
} from 'ant-design-vue';

import {
  getPortalAccountApi,
  getPortalWalletTransactionsApi,
  redeemPortalCodeApi,
} from '#/api/core/portal';
import { gatewayErrorMessage } from '#/views/open-platform/shared/gateway-error';

import { formatPortalDate, formatPortalMoney } from '../shared/format';

defineOptions({ name: 'PortalWallet' });
const balanceCents = ref<number>();
const transactions = ref<PortalWalletTransaction[]>([]);
const loading = ref(false);
const redeeming = ref(false);
const error = ref('');
const code = ref('');
const columns = [
  { dataIndex: 'type', title: '类型', width: 130 },
  { dataIndex: 'amount_cents', title: '金额', width: 150 },
  { dataIndex: 'balance_after_cents', title: '余额', width: 150 },
  { dataIndex: 'occurred_at', title: '时间', width: 220 },
];
const typeLabel: Record<string, string> = {
  charge: '扣费',
  freeze: '冻结',
  topup: '充值',
  release: '解冻',
  unfreeze: '解冻',
};
const rowKey = (row: PortalWalletTransaction) =>
  row.call_id || `${row.occurred_at}-${row.type}-${row.amount_cents}`;

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [account, page] = await Promise.all([
      getPortalAccountApi(),
      getPortalWalletTransactionsApi(),
    ]);
    balanceCents.value = account.balance_cents;
    transactions.value = page.list;
  } catch (error_) {
    balanceCents.value = undefined;
    transactions.value = [];
    error.value = gatewayErrorMessage(error_);
  } finally {
    loading.value = false;
  }
}

async function redeem() {
  const value = code.value.trim();
  if (!value || redeeming.value) return;
  redeeming.value = true;
  error.value = '';
  try {
    await redeemPortalCodeApi(value);
    code.value = '';
    await load();
    message.success('兑换成功，余额已更新');
  } catch (error_) {
    error.value = gatewayErrorMessage(error_);
  } finally {
    redeeming.value = false;
  }
}

function confirmRedeem() {
  Modal.confirm({
    title: '确认兑换',
    content: '兑换码提交后无法撤回，确认继续吗？',
    okText: '确认兑换',
    cancelText: '取消',
    onOk: redeem,
  });
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-6" data-testid="portal-wallet">
    <div>
      <h1 class="text-2xl font-semibold">钱包</h1>
      <p class="mt-1 text-sm text-muted-foreground">
        查看余额、兑换码和账户流水。
      </p>
    </div>
    <Alert v-if="error" :message="error" type="error" show-icon>
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <Card>
      <Statistic
        title="当前余额"
        :value="
          balanceCents === undefined ? '—' : formatPortalMoney(balanceCents)
        "
      />
    </Card>
    <Card title="兑换码">
      <form class="flex flex-wrap gap-3" @submit.prevent="confirmRedeem">
        <Input
          v-model:value="code"
          aria-label="兑换码"
          placeholder="请输入兑换码"
          class="max-w-md"
          autocomplete="off"
        />
        <Button
          type="primary"
          html-type="submit"
          :loading="redeeming"
          :disabled="!code.trim()"
        >
          兑换
        </Button>
      </form>
    </Card>
    <Card title="钱包流水">
      <Table
        :row-key="rowKey"
        data-testid="portal-wallet-transactions"
        :columns="columns"
        :data-source="transactions"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 700 }"
      >
        <template #emptyText>
          <Empty v-if="!loading && !error" description="暂无钱包流水" />
          <span v-else>{{
            error ? '钱包流水加载失败，请重试' : '正在加载'
          }}</span>
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'type'">
            <Tag>{{ typeLabel[record.type] ?? record.type }}</Tag>
          </template>
          <template v-else-if="column.dataIndex === 'amount_cents'">
            {{ formatPortalMoney(record.amount_cents) }}
          </template>
          <template v-else-if="column.dataIndex === 'balance_after_cents'">
            {{ formatPortalMoney(record.balance_after_cents) }}
          </template>
          <template v-else-if="column.dataIndex === 'occurred_at'">
            {{ formatPortalDate(record.occurred_at) }}
          </template>
        </template>
      </Table>
    </Card>
  </div>
</template>
