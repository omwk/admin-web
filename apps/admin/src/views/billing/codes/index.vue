<script setup lang="ts">
import type { RechargeCode, RechargeCodeDelivery } from '#/api/model/billing';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { Page } from '@vben/common-ui';

import {
  Alert,
  Button,
  Card,
  Empty,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Table,
  Tag,
  Typography,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  generateRechargeCodesApi,
  getRechargeCodesApi,
} from '#/api/core/billing';
import { hasPermission } from '#/auth/permission';
import { formatDateTime } from '#/utils/datetime';
import Forbidden from '#/views/_core/fallback/forbidden.vue';

import { gatewayErrorMessage } from '../../open-platform/shared/gateway-error';
import { formatCents, parseCents } from '../shared/money';

defineOptions({ name: 'BillingRechargeCodes' });
const allowed = computed(() => hasPermission('billing:wallet:list'));
const canGenerate = computed(() => hasPermission('billing:wallet:recharge'));
const rows = ref<RechargeCode[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const status = ref<'' | 'expired' | 'unused' | 'used'>('');
const loading = ref(false);
const error = ref('');
const generateOpen = ref(false);
const generating = ref(false);
const amount = ref('');
const count = ref<number | undefined>(3);
const expiresAt = ref('');
const formError = ref('');
const delivery = ref<RechargeCodeDelivery[]>([]);
const deliveredReplay = ref(false);
let sequence = 0;
let commandPayload = '';
let commandKey = '';

const columns = [
  { dataIndex: 'amount_cents', title: '面额', width: 140 },
  { dataIndex: 'status', title: '状态', width: 120 },
  { dataIndex: 'created_at', title: '创建时间', width: 190 },
  { dataIndex: 'expires_at', title: '过期时间', width: 190 },
  { dataIndex: 'used_by_app_id', title: '使用方', width: 220 },
];

const pagination = computed(() => ({
  current: page.value,
  pageSize: pageSize.value,
  pageSizeOptions: ['10', '20', '50', '100'],
  showSizeChanger: true,
  showTotal: (value: number) => `共 ${value} 条`,
  total: total.value,
}));

const codeStatus: Record<string, string> = {
  expired: '已过期',
  unused: '未使用',
  used: '已使用',
  void: '已作废',
};

function clearDelivery() {
  delivery.value = [];
  deliveredReplay.value = false;
  amount.value = '';
  count.value = 3;
  expiresAt.value = '';
  formError.value = '';
  commandPayload = '';
  commandKey = '';
}

function closeGenerator() {
  generateOpen.value = false;
  clearDelivery();
}

async function load() {
  const current = ++sequence;
  loading.value = true;
  error.value = '';
  try {
    const result = await getRechargeCodesApi({
      page: page.value,
      page_size: pageSize.value,
      status: status.value,
    });
    if (current === sequence) {
      rows.value = result.list;
      total.value = result.total;
      page.value = result.page;
      pageSize.value = result.page_size;
    }
  } catch (error_) {
    if (current === sequence) {
      rows.value = [];
      total.value = 0;
      error.value = gatewayErrorMessage(error_);
    }
  } finally {
    if (current === sequence) loading.value = false;
  }
}

async function changeStatus(value: unknown) {
  if (
    value !== '' &&
    value !== 'expired' &&
    value !== 'unused' &&
    value !== 'used'
  ) {
    return;
  }
  status.value = value;
  page.value = 1;
  await load();
}

async function changePage(value: { current?: number; pageSize?: number }) {
  const size = Math.min(100, Math.max(1, value.pageSize ?? pageSize.value));
  page.value = size === pageSize.value ? Math.max(1, value.current ?? 1) : 1;
  pageSize.value = size;
  await load();
}

async function generate() {
  if (generating.value) return;
  formError.value = '';
  const amountCents = parseCents(amount.value);
  if (amountCents === undefined) {
    formError.value = '面额须大于 0，且最多两位小数';
    return;
  }
  if (
    count.value === undefined ||
    !Number.isInteger(count.value) ||
    count.value < 1 ||
    count.value > 100
  ) {
    formError.value = '数量须为 1–100 的整数';
    return;
  }
  let expiresAtUtc: string | undefined;
  if (expiresAt.value) {
    const parsed = dayjs(expiresAt.value);
    if (!parsed.isValid() || !parsed.isAfter(dayjs())) {
      formError.value = '有效期须为未来时间';
      return;
    }
    expiresAtUtc = parsed.toISOString();
  }
  const input = {
    amount_cents: amountCents,
    count: count.value,
    ...(expiresAtUtc ? { expires_at: expiresAtUtc } : {}),
  };
  const payload = JSON.stringify(input);
  if (payload !== commandPayload) {
    commandPayload = payload;
    commandKey = crypto.randomUUID();
  }
  generating.value = true;
  try {
    const result = await generateRechargeCodesApi(input, commandKey);
    if (Array.isArray(result)) {
      delivery.value = result;
      deliveredReplay.value = false;
    } else {
      delivery.value = [];
      deliveredReplay.value = true;
    }
    await load();
  } catch (error_) {
    formError.value = gatewayErrorMessage(error_);
  } finally {
    generating.value = false;
  }
}

async function copyCodes() {
  if (delivery.value.length === 0) return;
  try {
    await navigator.clipboard.writeText(
      delivery.value.map((item) => item.code).join('\n'),
    );
    message.success('兑换码已复制');
  } catch {
    message.error('复制失败，请手动选择兑换码');
  }
}

function downloadCodes() {
  if (delivery.value.length === 0) return;
  const blob = new Blob([delivery.value.map((item) => item.code).join('\n')], {
    type: 'text/plain;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'recharge-codes.txt';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

watch(
  () => allowed.value && canGenerate.value,
  (canViewGenerator) => {
    if (!canViewGenerator && generateOpen.value) closeGenerator();
  },
);
onMounted(() => {
  if (allowed.value) void load();
});
onBeforeUnmount(() => {
  sequence++;
  rows.value = [];
  closeGenerator();
});
</script>

<template>
  <Forbidden v-if="!allowed" />
  <Page v-else title="兑换码" description="生成一次性充值码并查看其使用状态。">
    <Card data-testid="billing-recharge-codes-page">
      <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div class="w-48">
          <label for="recharge-code-status" class="mb-1 block">状态</label>
          <Select
            id="recharge-code-status"
            :value="status"
            class="w-full"
            :options="[
              { label: '全部', value: '' },
              { label: '未使用', value: 'unused' },
              { label: '已使用', value: 'used' },
              { label: '已过期', value: 'expired' },
            ]"
            @change="changeStatus"
          />
        </div>
        <div class="flex gap-2">
          <Button :disabled="loading" @click="load">刷新</Button>
          <Button
            v-if="canGenerate"
            type="primary"
            @click="
              clearDelivery();
              generateOpen = true;
            "
          >
            生成兑换码
          </Button>
        </div>
      </div>
      <Alert v-if="error" :message="error" type="error" show-icon class="mb-4">
        <template #action>
          <Button size="small" @click="load">重试</Button>
        </template>
      </Alert>
      <Table
        row-key="id"
        data-testid="billing-recharge-code-list"
        :columns="columns"
        :data-source="rows"
        :loading="loading"
        :pagination="pagination"
        :scroll="{ x: 860 }"
        @change="changePage"
      >
        <template #emptyText>
          <Empty v-if="!loading && !error" description="暂无兑换码" />
          <span v-else>{{
            error ? '兑换码加载失败，请重试' : '正在加载'
          }}</span>
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'amount_cents'">
            ¥{{ formatCents(record.amount_cents) }}
          </template>
          <template v-else-if="column.dataIndex === 'status'">
            <Tag :color="record.status === 'unused' ? 'green' : 'default'">
              {{ codeStatus[record.status] ?? record.status }}
            </Tag>
          </template>
          <template v-else-if="column.dataIndex === 'created_at'">
            {{ formatDateTime(record.created_at) }}
          </template>
          <template v-else-if="column.dataIndex === 'expires_at'">
            {{
              record.expires_at ? formatDateTime(record.expires_at) : '长期有效'
            }}
          </template>
          <template v-else-if="column.dataIndex === 'used_by_app_id'">
            <span v-if="record.used_by_app_id" class="font-mono">
              {{ record.used_by_app_id }}
            </span>
            <span v-else>—</span>
          </template>
        </template>
      </Table>
    </Card>
    <Modal
      :open="generateOpen"
      title="生成兑换码"
      :footer="delivery.length || deliveredReplay ? null : undefined"
      :confirm-loading="generating"
      :closable="!generating"
      :mask-closable="false"
      @ok="generate"
      @cancel="closeGenerator"
    >
      <Alert
        v-if="formError"
        :message="formError"
        type="error"
        show-icon
        class="mb-4"
      />
      <Alert
        v-if="deliveredReplay"
        message="本批兑换码已生成，明文无法再次找回。请在列表中查看生成结果。"
        type="warning"
        show-icon
        class="mb-4"
      />
      <template v-if="delivery.length">
        <Alert
          message="兑换码仅展示本次。关闭后无法再次查看。"
          type="warning"
          show-icon
          class="mb-4"
        />
        <div class="mb-4 flex gap-2">
          <Button @click="copyCodes">复制全部</Button>
          <Button @click="downloadCodes">下载 .txt</Button>
        </div>
        <div class="max-h-72 overflow-auto rounded border p-3">
          <Typography.Paragraph
            v-for="item in delivery"
            :key="item.id"
            copyable
            class="mb-2 break-all font-mono"
          >
            {{ item.code }}
          </Typography.Paragraph>
        </div>
        <div class="mt-4 flex justify-end">
          <Button type="primary" @click="closeGenerator">已保存，关闭</Button>
        </div>
      </template>
      <Form
        v-else-if="!deliveredReplay"
        layout="vertical"
        :disabled="generating"
      >
        <Form.Item label="面额（元）" required>
          <Input
            v-model:value="amount"
            aria-label="兑换码面额（元）"
            inputmode="decimal"
            placeholder="大于 0，最多两位小数"
          />
        </Form.Item>
        <Form.Item label="数量" required>
          <InputNumber
            v-model:value="count"
            aria-label="兑换码数量"
            class="w-full"
            :min="1"
            :max="100"
            :precision="0"
          />
        </Form.Item>
        <Form.Item label="有效期" help="留空表示长期有效">
          <Input
            v-model:value="expiresAt"
            aria-label="兑换码有效期"
            type="datetime-local"
          />
        </Form.Item>
      </Form>
      <div v-if="deliveredReplay" class="flex justify-end">
        <Button type="primary" @click="closeGenerator">关闭</Button>
      </div>
    </Modal>
  </Page>
</template>
