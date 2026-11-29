<script setup lang="ts">
import type {
  Integration,
  IntegrationCredentials,
} from '#/api/model/integration';

import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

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
  Spin,
  Table,
  Tag,
} from 'ant-design-vue';

import {
  deleteIntegrationApi,
  getIntegrationApi,
  getIntegrationsApi,
  revealIntegrationCredentialsApi,
  testIntegrationApi,
  updateIntegrationCredentialsApi,
} from '#/api/core/integration';
import { hasPermission } from '#/auth/permission';
import { componentRegistry } from '#/router/component-registry';
import { formatDateTime } from '#/utils/datetime';
import Forbidden from '#/views/_core/fallback/forbidden.vue';

import { integrationErrorMessage } from '../shared/error';
import IntegrationFormDrawer from './integration-form-drawer.vue';

defineOptions({ name: 'IntegrationDefinitions' });
const router = useRouter();
const allowed = computed(() => hasPermission('integration:list'));
const canManage = computed(() => hasPermission('integration:manage'));
const canDebug = computed(() => hasPermission('integration:debug'));
const rows = ref<Integration[]>([]);
const loading = ref(false);
const error = ref('');
const page = ref(1);
const pageSize = ref(10);
const total = ref(0);
const formOpen = ref(false);
const editing = ref<Integration>();
const credentialTarget = ref<Integration>();
const credentialInfo = ref<Integration['credentials']>();
const credentialMode = ref<'info' | 'update'>('info');
const credentialOpen = ref(false);
const credentials = ref<IntegrationCredentials>();
const credentialDraft = ref<IntegrationCredentials>({});
const credentialBusy = ref(false);
const credentialError = ref('');
const credentialSeconds = ref(60);
const tested = ref<Integration>();
const testResult = ref<{
  error?: string;
  latency_ms: number;
  ok: boolean;
  status_code: number;
}>();
const testingId = ref<number>();
const sequence = ref(0);
let credentialTimer: ReturnType<typeof setInterval> | undefined;
const credentialText = computed(() =>
  JSON.stringify(credentials.value, null, 2),
);

const columns = [
  { dataIndex: 'name', title: '名称', width: 180 },
  { dataIndex: 'base_url', title: '基础地址', width: 280 },
  { dataIndex: 'auth_type', title: '认证方式', width: 150 },
  { dataIndex: 'status', title: '状态', width: 90 },
  { dataIndex: 'updated_at', title: '更新时间', width: 180 },
  { dataIndex: 'actions', title: '操作', width: 360 },
];

function authLabel(value: Integration['auth_type']) {
  return {
    api_key: 'API Key',
    basic: 'Basic Auth',
    bearer: 'Bearer Token',
    none: '无认证',
    oauth2_client: 'OAuth 2.0 Client',
  }[value];
}

async function refresh() {
  const current = ++sequence.value;
  loading.value = true;
  error.value = '';
  try {
    const result = await getIntegrationsApi({
      page: page.value,
      page_size: pageSize.value,
    });
    if (current === sequence.value) {
      rows.value = result.list;
      total.value = result.total;
    }
  } catch (error_) {
    if (current === sequence.value) {
      rows.value = [];
      total.value = 0;
      error.value = integrationErrorMessage(error_);
    }
  } finally {
    if (current === sequence.value) loading.value = false;
  }
}

function openForm(integration?: Integration) {
  editing.value = integration;
  formOpen.value = true;
}

function closeForm() {
  formOpen.value = false;
  editing.value = undefined;
}

function clearCredentials() {
  if (credentialTimer) clearInterval(credentialTimer);
  credentialTimer = undefined;
  credentials.value = undefined;
  credentialInfo.value = undefined;
  credentialMode.value = 'info';
  credentialDraft.value = {};
  credentialSeconds.value = 60;
}

function closeCredentialDialog() {
  clearCredentials();
  credentialOpen.value = false;
  credentialTarget.value = undefined;
  credentialError.value = '';
}

function showCredentials(value: IntegrationCredentials) {
  clearCredentials();
  credentials.value = value;
  credentialSeconds.value = 60;
  credentialTimer = setInterval(() => {
    credentialSeconds.value -= 1;
    if (credentialSeconds.value <= 0) closeCredentialDialog();
  }, 1000);
}

function openCredentialUpdate(integration: Integration) {
  credentialTarget.value = integration;
  credentialMode.value = 'update';
  credentialInfo.value = undefined;
  credentialDraft.value = Object.fromEntries(
    credentialFieldsFor(integration).map((key) => [key, '']),
  );
  credentialError.value = '';
  credentials.value = undefined;
  credentialOpen.value = true;
}

async function updateCredentials() {
  const target = credentialTarget.value;
  if (!target || credentialBusy.value) return;
  const missing = Object.values(credentialDraft.value).some(
    (value) => !value.trim(),
  );
  if (missing) {
    credentialError.value = '请填写必填凭据';
    return;
  }
  credentialBusy.value = true;
  credentialError.value = '';
  try {
    await updateIntegrationCredentialsApi(target.id, {
      ...credentialDraft.value,
    });
    message.success('凭据已更新');
    closeCredentialDialog();
    await refresh();
  } catch (error_) {
    credentialError.value = integrationErrorMessage(error_);
  } finally {
    credentialBusy.value = false;
  }
}

function credentialFieldsFor(integration: Integration) {
  switch (integration.auth_type) {
    case 'api_key': {
      return ['location', 'name', 'value'];
    }
    case 'basic': {
      return ['username', 'password'];
    }
    case 'bearer': {
      return ['token'];
    }
    case 'oauth2_client': {
      return ['token_url', 'client_id', 'client_secret', 'scope'];
    }
    default: {
      return [];
    }
  }
}

function confirmReveal(integration: Integration) {
  credentialTarget.value = integration;
  credentialOpen.value = true;
  credentialError.value = '';
  Modal.confirm({
    title: '查看凭据明文？',
    content: '凭据明文将在弹窗中显示 60 秒，请确认当前屏幕仅由授权人员查看。',
    okText: '查看',
    cancelText: '取消',
    async onOk() {
      credentialBusy.value = true;
      try {
        showCredentials(await revealIntegrationCredentialsApi(integration.id));
      } catch (error_) {
        credentialError.value = integrationErrorMessage(error_);
      } finally {
        credentialBusy.value = false;
      }
    },
    onCancel: closeCredentialDialog,
  });
}

async function openCredentialInfo(integration: Integration) {
  credentialTarget.value = integration;
  credentialMode.value = 'info';
  credentialDraft.value = {};
  credentials.value = undefined;
  credentialInfo.value = undefined;
  credentialError.value = '';
  credentialOpen.value = true;
  credentialBusy.value = true;
  try {
    const detail = await getIntegrationApi(integration.id);
    credentialInfo.value = detail.credentials;
  } catch (error_) {
    credentialError.value = integrationErrorMessage(error_);
  } finally {
    credentialBusy.value = false;
  }
}

async function testConnection(integration: Integration) {
  if (testingId.value !== undefined || !canDebug.value) return;
  Modal.confirm({
    title: '测试连接？',
    content: '这会真实调用外部 API，可能产生费用。',
    okText: '继续测试',
    cancelText: '取消',
    async onOk() {
      tested.value = integration;
      testResult.value = undefined;
      testingId.value = integration.id;
      try {
        testResult.value = await testIntegrationApi(integration.id);
      } catch (error_) {
        testResult.value = {
          error: integrationErrorMessage(error_),
          latency_ms: 0,
          ok: false,
          status_code: 0,
        };
      } finally {
        testingId.value = undefined;
      }
    },
  });
}

function goToEndpoints(integration: Integration) {
  const component = componentRegistry['integration/endpoints/index'];
  const route = router
    .getRoutes()
    .find(({ components }) => components?.default === component);
  if (!route?.name) {
    error.value = '端点页面尚未由后端菜单加载';
    return;
  }
  void router.push({
    name: route.name,
    query: { integration_id: String(integration.id) },
  });
}

function confirmDelete(integration: Integration) {
  Modal.confirm({
    title: '删除接入定义？',
    content: `确定删除「${integration.name}」？`,
    okText: '删除',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      try {
        await deleteIntegrationApi(integration.id);
        message.success('接入定义已删除');
        if (rows.value.length === 1 && page.value > 1) page.value -= 1;
        await refresh();
      } catch (error_) {
        const status = (error_ as { status?: number }).status;
        error.value =
          status === 409
            ? '请先删除该接入下的端点'
            : integrationErrorMessage(error_);
      }
    },
  });
}

onMounted(() => {
  if (allowed.value) void refresh();
});
onBeforeUnmount(() => {
  sequence.value += 1;
  closeCredentialDialog();
});
</script>

<template>
  <Forbidden v-if="!allowed" />
  <Page v-else title="接入定义">
    <Card data-testid="integration-definitions-page">
      <div class="mb-4 flex justify-between gap-3">
        <Button
          v-if="canManage"
          type="primary"
          :disabled="loading"
          @click="openForm()"
        >
          新建接入
        </Button>
        <Button :disabled="loading" @click="refresh">刷新</Button>
      </div>
      <Alert
        v-if="error"
        :message="error"
        type="error"
        show-icon
        class="mb-4"
      />
      <Alert
        v-if="tested && testResult"
        :type="testResult.ok ? 'success' : 'error'"
        show-icon
        class="mb-4"
      >
        <template #message>测试连接 · {{ tested.name }}</template>
        <template #description>
          <div>真实调用外部 API，可能产生费用。</div>
          <div>
            ok={{ testResult.ok }} · HTTP {{ testResult.status_code }} ·
            {{ testResult.latency_ms }} ms
          </div>
          <div v-if="testResult.error">{{ testResult.error }}</div>
        </template>
      </Alert>
      <Table
        row-key="id"
        data-testid="integration-definition-list"
        :columns="columns"
        :data-source="rows"
        :loading="loading"
        :scroll="{ x: 1240 }"
        :pagination="{ current: page, pageSize, total, showSizeChanger: true }"
        @change="
          (pagination) => {
            page = pagination.current ?? 1;
            pageSize = pagination.pageSize ?? 10;
            void refresh();
          }
        "
      >
        <template #emptyText>
          <Empty v-if="!loading && !error" description="暂无接入定义" />
          <span v-else>{{ error || '正在加载' }}</span>
        </template>
        <template #bodyCell="{ column, record }">
          <span v-if="column.dataIndex === 'auth_type'">{{
            authLabel(record.auth_type)
          }}</span>
          <Tag
            v-else-if="column.dataIndex === 'status'"
            :color="record.status === 'active' ? 'green' : 'default'"
          >
            {{ record.status === 'active' ? '启用' : '停用' }}
          </Tag>
          <span v-else-if="column.dataIndex === 'updated_at'">{{
            formatDateTime(record.updated_at)
          }}</span>
          <template v-else-if="column.dataIndex === 'base_url'">
            {{ record.base_url }}
          </template>
          <div
            v-else-if="column.dataIndex === 'actions'"
            class="flex flex-wrap gap-1"
          >
            <Button
              v-if="canManage"
              size="small"
              @click="openForm(record as Integration)"
            >
              编辑
            </Button>
            <Button
              v-if="canManage && record.auth_type !== 'none'"
              size="small"
              @click="openCredentialUpdate(record as Integration)"
            >
              更新凭据
            </Button>
            <Button
              v-if="canManage"
              size="small"
              :disabled="credentialBusy"
              @click="openCredentialInfo(record as Integration)"
            >
              凭据
            </Button>
            <Button
              v-if="canDebug"
              size="small"
              :loading="testingId === record.id"
              @click="testConnection(record as Integration)"
            >
              测试连接
            </Button>
            <Button size="small" @click="goToEndpoints(record as Integration)">
              端点
            </Button>
            <Button
              v-if="canManage"
              size="small"
              danger
              @click="confirmDelete(record as Integration)"
            >
              删除
            </Button>
          </div>
          <span v-else-if="column.dataIndex === 'name'">{{ record.name }}</span>
        </template>
      </Table>
    </Card>
    <IntegrationFormDrawer
      :open="formOpen"
      :integration="editing"
      @close="closeForm"
      @saved="refresh"
    />
    <Modal
      :open="credentialOpen"
      title="接入凭据"
      :footer="null"
      :mask-closable="false"
      @cancel="closeCredentialDialog"
    >
      <Alert
        v-if="credentialError"
        :message="credentialError"
        type="error"
        show-icon
        class="mb-4"
      />
      <template v-if="credentials">
        <Alert
          message="凭据明文仅在当前弹窗内存中显示，关闭或 60 秒后自动清除。"
          type="warning"
          show-icon
          class="mb-4"
        />
        <pre class="break-all whitespace-pre-wrap">{{ credentialText }}</pre>
        <div class="mt-3 flex justify-between">
          <span>剩余 {{ credentialSeconds }} 秒</span>
          <Button @click="closeCredentialDialog">关闭</Button>
        </div>
      </template>
      <template v-else-if="credentialTarget">
        <template v-if="credentialMode === 'info'">
          <Spin v-if="credentialBusy && !credentialInfo" />
          <template v-else-if="credentialInfo">
            <Alert
              :type="credentialInfo.configured ? 'info' : 'warning'"
              show-icon
              :message="
                credentialInfo.configured ? '凭据已配置' : '尚未配置凭据'
              "
              :description="credentialInfo.hint || undefined"
              class="mb-4"
            />
            <div class="flex justify-end gap-2">
              <Button
                v-if="credentialTarget.auth_type !== 'none'"
                @click="openCredentialUpdate(credentialTarget)"
              >
                更新凭据
              </Button>
              <Button
                v-if="credentialInfo.configured"
                type="primary"
                :loading="credentialBusy"
                @click="confirmReveal(credentialTarget)"
              >
                查看凭据明文
              </Button>
            </div>
          </template>
        </template>
        <template v-else>
          <Form layout="vertical" autocomplete="off">
            <Form.Item
              v-for="field in Object.keys(credentialDraft)"
              :key="field"
              :label="field"
              required
            >
              <Select
                v-if="field === 'location'"
                v-model:value="credentialDraft[field]"
                :options="[
                  { label: 'Header', value: 'header' },
                  { label: 'Query', value: 'query' },
                ]"
              />
              <Input.Password
                v-else-if="
                  field.includes('secret') ||
                  ['password', 'token', 'value'].includes(field)
                "
                v-model:value="credentialDraft[field]"
              />
              <Input v-else v-model:value="credentialDraft[field]" />
            </Form.Item>
          </Form>
          <div class="flex justify-end gap-2">
            <Button @click="closeCredentialDialog">取消</Button>
            <Button
              type="primary"
              :loading="credentialBusy"
              @click="updateCredentials"
            >
              更新凭据
            </Button>
          </div>
        </template>
      </template>
    </Modal>
  </Page>
</template>
