<script setup lang="ts">
import type { AdminUser } from '#/api/model/admin-user';
import type { AccountWallet } from '#/api/model/billing';

import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

import { Page } from '@vben/common-ui';

import {
  Alert,
  Button,
  Card,
  Empty,
  Form,
  Input,
  message,
  Modal,
  Select,
  Table,
  Tag,
} from 'ant-design-vue';

import { getUsersApi } from '#/api/core/admin-users';
import {
  getWalletsApi,
  openWalletApi,
  rechargeWalletApi,
} from '#/api/core/billing';
import { hasPermission } from '#/auth/permission';
import { formatDateTime } from '#/utils/datetime';
import Forbidden from '#/views/_core/fallback/forbidden.vue';

import { gatewayErrorMessage } from '../../open-platform/shared/gateway-error';
import { formatCents, parseCents } from '../shared/money';
import TransactionsDrawer from './transactions-drawer.vue';

defineOptions({ name: 'BillingWallets' });
const allowed = computed(() => hasPermission('billing:wallet:list'));
const canRecharge = computed(() => hasPermission('billing:wallet:recharge'));
const rows = ref<AccountWallet[]>([]);
const filteredRows = computed(() => {
  const keyword = search.value.trim().toLocaleLowerCase();
  return keyword
    ? rows.value.filter((wallet) =>
        wallet.owner_name.toLocaleLowerCase().includes(keyword),
      )
    : rows.value;
});
const users = ref<AdminUser[]>([]);
const userError = ref('');
const userLoading = ref(false);
const loading = ref(false);
const error = ref('');
const search = ref('');
const openModal = ref(false);
const opening = ref(false);
const selectedUserId = ref<number>();
const selectedWallet = ref<AccountWallet>();
const rechargeModal = ref(false);
const rechargeAmount = ref('');
const rechargeNote = ref('');
const rechargeError = ref('');
const recharging = ref(false);
const transactionsOpen = ref(false);
let sequence = 0;
let openKeyPayload = '';
let openKey = '';
let rechargeKeyPayload = '';
let rechargeKey = '';

const columns = [
  { dataIndex: 'owner_name', title: '用户', width: 180 },
  { dataIndex: 'balance_cents', title: '余额', width: 140 },
  { dataIndex: 'frozen_cents', title: '冻结', width: 140 },
  { dataIndex: 'status', title: '状态', width: 110 },
  { dataIndex: 'updated_at', title: '更新时间', width: 190 },
  { dataIndex: 'actions', title: '操作', width: 160 },
];

async function loadAllUsers() {
  const first = await getUsersApi({ page: 1, page_size: 100 });
  const result = [...first.list];
  for (let page = 2; result.length < first.total; page++) {
    const next = await getUsersApi({ page, page_size: 100 });
    if (next.list.length === 0) break;
    result.push(...next.list);
  }
  return result;
}

async function refresh() {
  const current = ++sequence;
  loading.value = true;
  error.value = '';
  try {
    const result = await getWalletsApi();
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

async function openAccountDialog() {
  openKeyPayload = '';
  openKey = '';
  openModal.value = true;
  selectedUserId.value = undefined;
  userLoading.value = true;
  userError.value = '';
  try {
    users.value = await loadAllUsers();
  } catch (error_) {
    users.value = [];
    userError.value = gatewayErrorMessage(error_);
  } finally {
    userLoading.value = false;
  }
}

async function openWallet() {
  const ownerUserId = selectedUserId.value;
  if (ownerUserId === undefined || opening.value) return;
  const payload = JSON.stringify({ owner_user_id: ownerUserId });
  if (payload !== openKeyPayload) {
    openKeyPayload = payload;
    openKey = crypto.randomUUID();
  }
  opening.value = true;
  try {
    await openWalletApi(ownerUserId, openKey);
    const alreadyExists = rows.value.some(
      (wallet) => wallet.owner_user_id === ownerUserId,
    );
    if (alreadyExists) message.info('该用户已有账户');
    else message.success('账户已开通');
    openModal.value = false;
    openKeyPayload = '';
    openKey = '';
    await refresh();
  } catch (error_) {
    userError.value = gatewayErrorMessage(error_);
  } finally {
    opening.value = false;
  }
}

function showRecharge(wallet: AccountWallet) {
  rechargeKeyPayload = '';
  rechargeKey = '';
  selectedWallet.value = wallet;
  rechargeAmount.value = '';
  rechargeNote.value = '';
  rechargeError.value = '';
  rechargeModal.value = true;
}

function closeRecharge() {
  rechargeModal.value = false;
  rechargeKeyPayload = '';
  rechargeKey = '';
}

async function recharge() {
  const wallet = selectedWallet.value;
  if (!wallet || recharging.value) return;
  rechargeError.value = '';
  const amountCents = parseCents(rechargeAmount.value);
  if (amountCents === undefined) {
    rechargeError.value = '金额须大于 0，且最多两位小数';
    return;
  }
  const note = rechargeNote.value.trim();
  if (!note || note.length > 200) {
    rechargeError.value = '请填写 1–200 个字符的备注';
    return;
  }
  const payload = JSON.stringify({ amount_cents: amountCents, note });
  if (payload !== rechargeKeyPayload) {
    rechargeKeyPayload = payload;
    rechargeKey = crypto.randomUUID();
  }
  recharging.value = true;
  try {
    await rechargeWalletApi(
      wallet.id,
      { amount_cents: amountCents, note },
      rechargeKey,
    );
    closeRecharge();
    message.success('充值成功');
    await refresh();
  } catch (error_) {
    rechargeError.value = gatewayErrorMessage(error_);
  } finally {
    recharging.value = false;
  }
}

function showTransactions(wallet: AccountWallet) {
  selectedWallet.value = wallet;
  transactionsOpen.value = true;
}

onMounted(() => {
  if (allowed.value) void refresh();
});
onBeforeUnmount(() => {
  sequence++;
  rows.value = [];
  users.value = [];
});
</script>

<template>
  <Forbidden v-if="!allowed" />
  <Page
    v-else
    title="账户钱包"
    description="管理用户账户余额、充值和资金流水。"
  >
    <Card data-testid="billing-wallets-page">
      <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div class="flex flex-wrap items-end gap-2">
          <div class="w-56">
            <label for="wallet-search" class="mb-1 block">用户名</label>
            <Input
              id="wallet-search"
              v-model:value="search"
              allow-clear
              placeholder="按用户名筛选"
            />
          </div>
          <Button :disabled="loading" @click="refresh">刷新</Button>
        </div>
        <Button
          v-if="canRecharge"
          type="primary"
          :disabled="loading"
          @click="openAccountDialog"
        >
          开通账户
        </Button>
      </div>
      <Alert v-if="error" :message="error" type="error" show-icon class="mb-4">
        <template #action>
          <Button size="small" @click="refresh">重试</Button>
        </template>
      </Alert>
      <Table
        row-key="id"
        data-testid="billing-wallet-list"
        :columns="columns"
        :data-source="filteredRows"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 880 }"
      >
        <template #emptyText>
          <Empty
            v-if="!loading && !error && !search"
            description="暂无账户。为用户开通账户后即可充值。"
          />
          <Empty v-else-if="!loading && !error" description="没有匹配的用户" />
          <span v-else>{{ error ? '账户加载失败，请重试' : '正在加载' }}</span>
        </template>
        <template #bodyCell="{ column, record }">
          <template
            v-if="
              column.dataIndex === 'balance_cents' ||
              column.dataIndex === 'frozen_cents'
            "
          >
            ¥{{ formatCents(record[column.dataIndex]) }}
          </template>
          <template v-else-if="column.dataIndex === 'status'">
            <Tag :color="record.status === 'active' ? 'green' : 'orange'">
              {{ record.status === 'active' ? '正常' : '冻结' }}
            </Tag>
          </template>
          <template v-else-if="column.dataIndex === 'updated_at'">
            {{ formatDateTime(record.updated_at) }}
          </template>
          <div v-else-if="column.dataIndex === 'actions'" class="flex gap-2">
            <Button
              v-if="canRecharge"
              size="small"
              @click="showRecharge(record as AccountWallet)"
            >
              充值
            </Button>
            <Button
              size="small"
              @click="showTransactions(record as AccountWallet)"
            >
              流水
            </Button>
          </div>
        </template>
      </Table>
    </Card>
    <Modal
      :open="openModal"
      title="开通账户"
      :confirm-loading="opening"
      :ok-button-props="{ disabled: !selectedUserId || userLoading }"
      @ok="openWallet"
      @cancel="
        openModal = false;
        selectedUserId = undefined;
        openKeyPayload = '';
        openKey = '';
      "
    >
      <Alert
        v-if="userError"
        :message="userError"
        type="error"
        show-icon
        class="mb-4"
      >
        <template #action>
          <Button size="small" @click="openAccountDialog">重试</Button>
        </template>
      </Alert>
      <Form layout="vertical">
        <Form.Item label="用户" required>
          <Select
            v-model:value="selectedUserId"
            aria-label="选择用户"
            :loading="userLoading"
            :options="
              users.map((user: AdminUser) => ({
                label: `${user.username} (#${user.id})`,
                value: user.id,
              }))
            "
            show-search
            option-filter-prop="label"
            placeholder="选择要开通账户的用户"
          />
        </Form.Item>
      </Form>
    </Modal>
    <Modal
      :open="rechargeModal"
      :title="`为 ${selectedWallet?.owner_name ?? ''} 充值`"
      :confirm-loading="recharging"
      :ok-button-props="{ disabled: recharging }"
      @ok="recharge"
      @cancel="closeRecharge"
    >
      <Alert
        v-if="rechargeError"
        :message="rechargeError"
        type="error"
        show-icon
        class="mb-4"
      />
      <Form layout="vertical" :disabled="recharging">
        <Form.Item label="金额（元）" required>
          <Input
            v-model:value="rechargeAmount"
            aria-label="充值金额（元）"
            inputmode="decimal"
            placeholder="大于 0，最多两位小数"
          />
        </Form.Item>
        <Form.Item label="备注" required>
          <Input.TextArea
            v-model:value="rechargeNote"
            aria-label="充值备注"
            :maxlength="200"
            :rows="3"
          />
        </Form.Item>
      </Form>
    </Modal>
    <TransactionsDrawer
      :open="transactionsOpen"
      :wallet-id="selectedWallet?.id"
      :owner-name="selectedWallet?.owner_name ?? ''"
      @close="transactionsOpen = false"
    />
  </Page>
</template>
