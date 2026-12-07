<script setup lang="ts">
import type { WalletTransaction } from '#/api/model/billing';

import { ref, watch } from 'vue';

import {
  Alert,
  Button,
  Drawer,
  Empty,
  Table,
  Tag,
  Typography,
} from 'ant-design-vue';

import { getWalletTransactionsApi } from '#/api/core/billing';
import { formatDateTime } from '#/utils/datetime';

import { gatewayErrorMessage } from '../../open-platform/shared/gateway-error';
import { formatCents } from '../shared/money';

const props = defineProps<{
  open: boolean;
  walletId?: number;
  ownerName: string;
}>();
const emit = defineEmits<{ close: [] }>();
const rows = ref<WalletTransaction[]>([]);
const loading = ref(false);
const error = ref('');
let sequence = 0;

const columns = [
  { dataIndex: 'type', title: '类型', width: 100 },
  { dataIndex: 'amount_cents', title: '金额', width: 130 },
  { dataIndex: 'balance_after_cents', title: '变动后余额', width: 150 },
  { dataIndex: 'call_id', title: 'Call ID', width: 280 },
  { dataIndex: 'occurred_at', title: '时间', width: 190 },
];

const transactionType: Record<string, string> = {
  freeze: '冻结',
  release: '解冻',
  settle: '扣费',
  topup: '充值',
};

async function load() {
  const walletId = props.walletId;
  if (!walletId) return;
  const current = ++sequence;
  loading.value = true;
  error.value = '';
  try {
    const result = await getWalletTransactionsApi(walletId);
    if (current === sequence) rows.value = result;
  } catch (error_) {
    if (current === sequence) {
      rows.value = [];
      error.value = gatewayErrorMessage(error_);
    }
  } finally {
    if (current === sequence) loading.value = false;
  }
}

watch(
  () => [props.open, props.walletId] as const,
  ([open]) => {
    sequence++;
    if (open) void load();
    else {
      rows.value = [];
      error.value = '';
    }
  },
);
</script>

<template>
  <Drawer
    :open="open"
    :title="`${ownerName} · 钱包流水`"
    :width="900"
    @close="emit('close')"
  >
    <Alert v-if="error" :message="error" type="error" show-icon class="mb-4">
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <Table
      row-key="id"
      :columns="columns"
      :data-source="rows"
      :loading="loading"
      :pagination="false"
      :scroll="{ x: 850 }"
    >
      <template #emptyText>
        <Empty v-if="!loading && !error" description="暂无流水" />
        <span v-else>{{ error ? '流水加载失败，请重试' : '正在加载' }}</span>
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'type'">
          <Tag>{{ transactionType[record.type] ?? record.type }}</Tag>
        </template>
        <template v-else-if="column.dataIndex === 'amount_cents'">
          ¥{{ formatCents(record.amount_cents) }}
        </template>
        <template v-else-if="column.dataIndex === 'balance_after_cents'">
          ¥{{ formatCents(record.balance_after_cents) }}
        </template>
        <template v-else-if="column.dataIndex === 'call_id'">
          <Typography.Text v-if="record.call_id" copyable class="font-mono">
            {{ record.call_id }}
          </Typography.Text>
          <span v-else>—</span>
        </template>
        <template v-else-if="column.dataIndex === 'occurred_at'">
          {{ formatDateTime(record.occurred_at) }}
        </template>
      </template>
    </Table>
  </Drawer>
</template>
