<script lang="ts" setup>
import type {
  PortalIssuedSecret,
  PortalKey,
  PortalKeyCreateInput,
  PortalKeySecret,
  PortalKeyUpdate,
  PortalListedKey,
} from '#/api/model/portal';

import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  InputNumber,
  message,
  Modal,
  Table,
  Tag,
  Typography,
} from 'ant-design-vue';

import {
  createPortalKeyApi,
  getPortalKeysApi,
  revokePortalKeySecretApi,
  rotatePortalKeyApi,
  updatePortalKeyApi,
} from '#/api/core/portal';
import { gatewayErrorMessage } from '#/views/open-platform/shared/gateway-error';

import {
  formatPortalDate,
  formatPortalMoney,
  yuanToCents,
} from '../shared/format';
import RouteSubscriptionsDrawer from './route-subscriptions-drawer.vue';

defineOptions({ name: 'PortalKeys' });
const keys = ref<PortalListedKey[]>([]);
const loading = ref(false);
const busy = ref(false);
const error = ref('');
const createOpen = ref(false);
const editOpen = ref(false);
const editing = ref<PortalKey>();
const subscriptionsKey = ref<PortalKey>();
const secretOpen = ref(false);
const visibleSecret = ref('');
const draft = ref({ name: '', todayLimit: 0, monthLimit: 0 });
const activeKeyCount = computed(
  () => keys.value.filter((key) => key.status === 'active').length,
);
const createDisabled = computed(() => activeKeyCount.value >= 10 || busy.value);
const columns = [
  { dataIndex: 'name', title: '名称', width: 180 },
  { dataIndex: 'app_id', title: 'AppID', width: 230 },
  { dataIndex: 'status', title: '状态', width: 90 },
  { dataIndex: 'spend_limit_daily_cents', title: '日限额', width: 120 },
  { dataIndex: 'spend_limit_monthly_cents', title: '月限额', width: 120 },
  { dataIndex: 'month_spent_cents', title: '本月消费', width: 120 },
  { dataIndex: 'actions', title: '操作', width: 300, fixed: 'right' as const },
];
const secretColumns = [
  { dataIndex: 'prefix', title: '密钥前缀' },
  { dataIndex: 'status', title: '状态' },
  { dataIndex: 'expires_at', title: '到期时间' },
  { dataIndex: 'last_used_at', title: '最后使用' },
  { dataIndex: 'actions', title: '操作' },
];
const secretStatusLabels: Record<PortalKeySecret['status'], string> = {
  active: '有效',
  expired: '已过期',
  revoked: '已吊销',
};

async function load() {
  loading.value = true;
  error.value = '';
  try {
    keys.value = await getPortalKeysApi();
  } catch (error_) {
    keys.value = [];
    error.value = gatewayErrorMessage(error_);
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  draft.value = { name: '', todayLimit: 0, monthLimit: 0 };
  createOpen.value = true;
}

function openEdit(key: PortalKey) {
  editing.value = key;
  draft.value = {
    name: key.name,
    todayLimit: key.spend_limit_daily_cents / 100,
    monthLimit: key.spend_limit_monthly_cents / 100,
  };
  editOpen.value = true;
}

function revealSecret(result: PortalIssuedSecret) {
  visibleSecret.value = result.secret;
  secretOpen.value = true;
}

function clearSecret() {
  secretOpen.value = false;
  visibleSecret.value = '';
}

async function copySecret() {
  try {
    await navigator.clipboard.writeText(visibleSecret.value);
    message.success('密钥已复制');
  } catch (error_) {
    message.error(gatewayErrorMessage(error_));
  }
}

function createInput(): PortalKeyCreateInput | undefined {
  if (!draft.value.name.trim()) {
    error.value = '请填写名称和有效的限额金额';
    return undefined;
  }
  return { name: draft.value.name.trim() };
}

function createLimits() {
  const daily = yuanToCents(draft.value.todayLimit);
  const monthly = yuanToCents(draft.value.monthLimit);
  if (daily === undefined || monthly === undefined) {
    error.value = '请输入有效的限额金额';
    return undefined;
  }
  return { daily, monthly };
}

async function createKey() {
  if (createDisabled.value) return;
  const input = createInput();
  const limits = createLimits();
  if (!input || !limits) return;
  busy.value = true;
  error.value = '';
  try {
    const created = await createPortalKeyApi(input);
    let limitError = '';
    try {
      await updatePortalKeyApi(created.client.id, {
        spend_limit_daily_cents: limits.daily,
        spend_limit_monthly_cents: limits.monthly,
      });
    } catch (error_) {
      limitError = gatewayErrorMessage(error_);
    }
    createOpen.value = false;
    revealSecret(created.key);
    await load();
    if (limitError) error.value = `Key 已创建，但限额更新失败：${limitError}`;
  } catch (error_) {
    error.value = gatewayErrorMessage(error_);
  } finally {
    busy.value = false;
  }
}

async function saveLimits() {
  const key = editing.value;
  if (!key) return;
  const limits = createLimits();
  if (!limits) return;
  busy.value = true;
  error.value = '';
  try {
    await updatePortalKeyApi(key.id, {
      spend_limit_daily_cents: limits.daily,
      spend_limit_monthly_cents: limits.monthly,
    });
    editOpen.value = false;
    editing.value = undefined;
    await load();
    message.success('限额已更新');
  } catch (error_) {
    error.value = gatewayErrorMessage(error_);
  } finally {
    busy.value = false;
  }
}

async function toggleStatus(key: PortalKey) {
  const status: PortalKeyUpdate['status'] =
    key.status === 'active' ? 'suspended' : 'active';
  busy.value = true;
  error.value = '';
  try {
    await updatePortalKeyApi(key.id, { status });
    await load();
  } catch (error_) {
    error.value = gatewayErrorMessage(error_);
  } finally {
    busy.value = false;
  }
}

function rotate(key: PortalKey) {
  Modal.confirm({
    title: '轮换密钥',
    content: '轮换后将生成新密钥，请确认可以立即保存。',
    okText: '确认轮换',
    cancelText: '取消',
    onOk: async () => {
      busy.value = true;
      error.value = '';
      try {
        const result = await rotatePortalKeyApi(key.id);
        revealSecret(result);
        await load();
      } catch (error_) {
        error.value = gatewayErrorMessage(error_);
        throw error_;
      } finally {
        busy.value = false;
      }
    },
  });
}

function revoke(keyId: number, secret: PortalKeySecret) {
  Modal.confirm({
    title: '吊销密钥',
    content: `吊销后，前缀为 ${secret.prefix} 的密钥将无法再调用接口。确定继续吗？`,
    okText: '确认吊销',
    okButtonProps: { danger: true },
    cancelText: '取消',
    onOk: async () => {
      busy.value = true;
      error.value = '';
      try {
        await revokePortalKeySecretApi(keyId, secret.id);
        await load();
      } catch (error_) {
        error.value = gatewayErrorMessage(error_);
        throw error_;
      } finally {
        busy.value = false;
      }
    },
  });
}

function limitText(cents: number) {
  return cents === 0 ? '不限' : formatPortalMoney(cents);
}

onMounted(() => void load());
onBeforeUnmount(clearSecret);
</script>

<template>
  <div class="space-y-6" data-testid="portal-keys">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold">我的 Key</h1>
        <p class="mt-1 text-sm text-muted-foreground">
          创建并管理 API 调用密钥。
        </p>
      </div>
      <Button type="primary" :disabled="createDisabled" @click="openCreate">
        创建 Key
      </Button>
    </div>
    <Alert
      v-if="activeKeyCount >= 10"
      message="最多创建 10 个启用状态的 Key"
      type="info"
      show-icon
    />
    <Alert v-if="error" :message="error" type="error" show-icon>
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <Card>
      <Table
        row-key="id"
        data-testid="portal-key-list"
        :columns="columns"
        :data-source="keys"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 1220 }"
      >
        <template #emptyText>
          <Empty v-if="!loading && !error" description="还没有 Key">
            <Button
              type="primary"
              :disabled="createDisabled"
              @click="openCreate"
            >
              创建 Key
            </Button>
          </Empty>
          <span v-else>{{
            error ? 'Key 列表加载失败，请重试' : '正在加载'
          }}</span>
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'app_id'">
            <Typography.Paragraph copyable class="mb-0 font-mono">
              {{ record.app_id }}
            </Typography.Paragraph>
          </template>
          <template v-else-if="column.dataIndex === 'status'">
            <Tag :color="record.status === 'active' ? 'green' : 'default'">
              {{ record.status === 'active' ? '启用' : '停用' }}
            </Tag>
          </template>
          <template v-else-if="column.dataIndex === 'spend_limit_daily_cents'">
            {{ limitText(record.spend_limit_daily_cents) }}
          </template>
          <template
            v-else-if="column.dataIndex === 'spend_limit_monthly_cents'"
          >
            {{ limitText(record.spend_limit_monthly_cents) }}
          </template>
          <template v-else-if="column.dataIndex === 'month_spent_cents'">
            {{ formatPortalMoney(record.month_spent_cents) }}
          </template>
          <div
            v-else-if="column.dataIndex === 'actions'"
            class="flex flex-wrap gap-1"
          >
            <Button
              size="small"
              :disabled="busy"
              @click="openEdit(record as PortalKey)"
            >
              限额
            </Button>
            <Button
              size="small"
              :disabled="busy"
              @click="toggleStatus(record as PortalKey)"
            >
              {{ record.status === 'active' ? '停用' : '启用' }}
            </Button>
            <Button
              size="small"
              :disabled="busy"
              @click="rotate(record as PortalKey)"
            >
              轮换
            </Button>
            <Button
              size="small"
              :disabled="busy"
              @click="subscriptionsKey = record as PortalKey"
            >
              订阅 API
            </Button>
          </div>
        </template>
        <template #expandedRowRender="{ record: key }">
          <Table
            row-key="id"
            size="small"
            data-testid="portal-key-secrets"
            :columns="secretColumns"
            :data-source="key.secrets ?? []"
            :pagination="false"
          >
            <template #emptyText>
              <Empty description="暂无密钥" />
            </template>
            <template #bodyCell="{ column, record: secret }">
              <code v-if="column.dataIndex === 'prefix'">
                {{ secret.prefix }}
              </code>
              <Tag
                v-else-if="column.dataIndex === 'status'"
                :color="secret.status === 'active' ? 'green' : 'default'"
              >
                {{ secretStatusLabels[(secret as PortalKeySecret).status] }}
              </Tag>
              <template
                v-else-if="
                  column.dataIndex === 'expires_at' ||
                  column.dataIndex === 'last_used_at'
                "
              >
                {{
                  secret[column.dataIndex]
                    ? formatPortalDate(secret[column.dataIndex])
                    : '—'
                }}
              </template>
              <Button
                v-else-if="column.dataIndex === 'actions'"
                size="small"
                danger
                :disabled="busy || secret.status === 'revoked'"
                @click="revoke(key.id, secret as PortalKeySecret)"
              >
                吊销
              </Button>
            </template>
          </Table>
        </template>
      </Table>
    </Card>
    <RouteSubscriptionsDrawer
      v-if="subscriptionsKey"
      :api-key="subscriptionsKey"
      @close="subscriptionsKey = undefined"
    />
    <Modal
      :open="createOpen"
      title="创建 Key"
      :confirm-loading="busy"
      @ok="createKey"
      @cancel="createOpen = false"
    >
      <div class="space-y-4 py-3">
        <div>
          <label for="portal-key-name" class="block text-sm">名称</label>
          <Input
            id="portal-key-name"
            v-model:value="draft.name"
            class="mt-1"
            :maxlength="100"
          />
        </div>
        <div>
          <label for="portal-key-daily-limit">日限额（元，0 不限）</label>
          <InputNumber
            id="portal-key-daily-limit"
            v-model:value="draft.todayLimit"
            :min="0"
            :precision="2"
            class="mt-1 w-full"
          />
        </div>
        <div>
          <label for="portal-key-monthly-limit">月限额（元，0 不限）</label>
          <InputNumber
            id="portal-key-monthly-limit"
            v-model:value="draft.monthLimit"
            :min="0"
            :precision="2"
            class="mt-1 w-full"
          />
        </div>
      </div>
    </Modal>
    <Modal
      :open="editOpen"
      title="修改 Key 限额"
      :confirm-loading="busy"
      @ok="saveLimits"
      @cancel="editOpen = false"
    >
      <div class="space-y-4 py-3">
        <div>
          <label for="portal-edit-daily-limit">日限额（元，0 不限）</label>
          <InputNumber
            id="portal-edit-daily-limit"
            v-model:value="draft.todayLimit"
            :min="0"
            :precision="2"
            class="mt-1 w-full"
          />
        </div>
        <div>
          <label for="portal-edit-monthly-limit">月限额（元，0 不限）</label>
          <InputNumber
            id="portal-edit-monthly-limit"
            v-model:value="draft.monthLimit"
            :min="0"
            :precision="2"
            class="mt-1 w-full"
          />
        </div>
      </div>
    </Modal>
    <Modal
      :open="secretOpen"
      title="请立即保存密钥"
      :footer="null"
      :mask-closable="false"
      @cancel="clearSecret"
    >
      <Alert
        message="密钥只会显示这一次。关闭后无法再次查看。"
        type="warning"
        show-icon
        class="mb-4"
      />
      <pre
        data-testid="portal-one-time-secret"
        class="break-all whitespace-pre-wrap rounded border p-3"
        >{{ visibleSecret }}</pre>
      <div class="mt-4 flex justify-end gap-2">
        <Button @click="copySecret">复制</Button>
        <Button type="primary" @click="clearSecret">已保存，关闭</Button>
      </div>
    </Modal>
  </div>
</template>
