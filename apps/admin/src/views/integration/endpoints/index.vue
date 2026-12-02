<script setup lang="ts">
import type { Integration, IntegrationEndpoint } from '#/api/model/integration';

import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Alert,
  Button,
  Card,
  Empty,
  message,
  Modal,
  Select,
  Table,
  Tag,
} from 'ant-design-vue';

import {
  deleteIntegrationEndpointApi,
  getIntegrationEndpointApi,
  getIntegrationEndpointsApi,
  getIntegrationsApi,
} from '#/api/core/integration';
import { hasPermission } from '#/auth/permission';
import Forbidden from '#/views/_core/fallback/forbidden.vue';

import { integrationErrorMessage } from '../shared/error';
import DebugDrawer from './debug-drawer.vue';
import EndpointFormDrawer from './endpoint-form-drawer.vue';

defineOptions({ name: 'IntegrationEndpoints' });
const route = useRoute();
const router = useRouter();
const allowed = computed(() => hasPermission('integration:list'));
const canManage = computed(() => hasPermission('integration:manage'));
const canDebug = computed(() => hasPermission('integration:debug'));
const integrations = ref<Integration[]>([]);
const selectedId = ref<number>();
const selectedIntegration = computed(() =>
  integrations.value.find(({ id }) => id === selectedId.value),
);
const rows = ref<IntegrationEndpoint[]>([]);
const loading = ref(false);
const error = ref('');
const editOpen = ref(false);
const editing = ref<IntegrationEndpoint>();
const loadingEditId = ref<number>();
const debugOpen = ref(false);
const debugging = ref<IntegrationEndpoint>();
const sequence = ref(0);

const columns = [
  { dataIndex: 'code', title: 'Code', width: 180 },
  { dataIndex: 'name', title: '名称', width: 180 },
  { dataIndex: 'method_path', title: '方法 / 路径', width: 300 },
  { dataIndex: 'pagination_mode', title: '分页', width: 120 },
  { dataIndex: 'status', title: '状态', width: 90 },
  { dataIndex: 'actions', title: '操作', width: 220 },
];

function newEndpoint() {
  if (selectedId.value !== undefined) void openEdit();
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
    const queryId = Number(route.query.integration_id);
    selectedId.value = integrations.value.some(({ id }) => id === queryId)
      ? queryId
      : integrations.value[0]?.id;
  } catch (error_) {
    integrations.value = [];
    error.value = integrationErrorMessage(error_);
  }
}

async function refresh() {
  const integrationId = selectedId.value;
  const current = ++sequence.value;
  rows.value = [];
  error.value = '';
  if (integrationId === undefined) return;
  loading.value = true;
  try {
    const data = await getIntegrationEndpointsApi(integrationId);
    if (current === sequence.value) rows.value = data;
  } catch (error_) {
    if (current === sequence.value)
      error.value = integrationErrorMessage(error_);
  } finally {
    if (current === sequence.value) loading.value = false;
  }
}

function selectIntegration(value: unknown) {
  selectedId.value = typeof value === 'number' ? value : undefined;
  const query = { ...route.query };
  if (selectedId.value === undefined) delete query.integration_id;
  else query.integration_id = String(selectedId.value);
  void router.replace({ query });
  void refresh();
}

async function openEdit(endpoint?: IntegrationEndpoint) {
  if (loadingEditId.value !== undefined) return;
  if (!endpoint) {
    editing.value = undefined;
    editOpen.value = true;
    return;
  }

  const { id, integration_id } = endpoint;
  loadingEditId.value = id;
  error.value = '';
  try {
    const detail = await getIntegrationEndpointApi(integration_id, id);
    if (selectedId.value === integration_id) {
      editing.value = detail;
      editOpen.value = true;
    }
  } catch (error_) {
    if (selectedId.value === integration_id)
      error.value = integrationErrorMessage(error_);
  } finally {
    loadingEditId.value = undefined;
  }
}

function closeEdit() {
  editOpen.value = false;
  editing.value = undefined;
}

function replaceIntegration(updated: Integration) {
  integrations.value = integrations.value.map((row) =>
    row.id === updated.id ? updated : row,
  );
}

function openDebug(endpoint: IntegrationEndpoint) {
  debugging.value = endpoint;
  debugOpen.value = true;
}

function closeDebug() {
  debugOpen.value = false;
  debugging.value = undefined;
}

function confirmDelete(endpoint: IntegrationEndpoint) {
  const integrationId = selectedId.value;
  if (integrationId === undefined) return;
  Modal.confirm({
    title: '删除端点？',
    content: `确定删除「${endpoint.name}」？`,
    okText: '删除',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      try {
        await deleteIntegrationEndpointApi(integrationId, endpoint.id);
        message.success('端点已删除');
        await refresh();
      } catch (error_) {
        error.value = integrationErrorMessage(error_);
      }
    },
  });
}

watch(selectedId, () => void refresh());
onMounted(async () => {
  if (!allowed.value) return;
  await loadIntegrations();
  await refresh();
});
</script>

<template>
  <Forbidden v-if="!allowed" />
  <Page v-else title="接入端点">
    <Card data-testid="integration-endpoints-page">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Select
          :value="selectedId"
          aria-label="接入定义"
          placeholder="选择接入定义"
          class="min-w-64"
          :options="
            integrations.map(({ id, name }) => ({ label: name, value: id }))
          "
          @change="selectIntegration"
        />
        <div class="flex gap-2">
          <template v-if="canManage && selectedId !== undefined">
            <Button
              type="primary"
              :disabled="loadingEditId !== undefined"
              @click="newEndpoint"
            >
              新建端点
            </Button>
          </template>
          <Button
            :disabled="loading || selectedId === undefined"
            @click="refresh"
          >
            刷新
          </Button>
        </div>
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
        data-testid="integration-endpoint-list"
        :columns="columns"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 1060 }"
      >
        <template #emptyText>
          <Empty
            v-if="!loading && !error"
            :description="
              selectedId === undefined ? '请选择接入定义' : '暂无端点'
            "
          />
          <span v-else>{{ error || '正在加载' }}</span>
        </template>
        <template #bodyCell="{ column, record }">
          <code v-if="column.dataIndex === 'code'">{{ record.code }}</code>
          <span v-else-if="column.dataIndex === 'name'">{{ record.name }}</span>
          <span v-else-if="column.dataIndex === 'method_path'">
            {{ record.method }} {{ record.path }}
          </span>
          <span v-else-if="column.dataIndex === 'pagination_mode'">{{
            record.pagination_mode === 'none' ? '无' : record.pagination_mode
          }}</span>
          <Tag
            v-else-if="column.dataIndex === 'status'"
            :color="record.status === 'active' ? 'green' : 'default'"
          >
            {{ record.status === 'active' ? '启用' : '停用' }}
          </Tag>
          <div
            v-else-if="column.dataIndex === 'actions'"
            class="flex flex-wrap gap-1"
          >
            <Button
              v-if="canManage || canDebug"
              size="small"
              :loading="loadingEditId === record.id"
              @click="openEdit(record as IntegrationEndpoint)"
            >
              编辑
            </Button>
            <Button
              v-if="canDebug"
              size="small"
              @click="openDebug(record as IntegrationEndpoint)"
            >
              调试
            </Button>
            <Button
              v-if="canManage"
              size="small"
              danger
              @click="confirmDelete(record as IntegrationEndpoint)"
            >
              删除
            </Button>
          </div>
        </template>
      </Table>
    </Card>
    <EndpointFormDrawer
      :open="editOpen"
      :can-debug="canDebug"
      :can-manage="canManage"
      :endpoint="editing"
      :integration="selectedIntegration"
      @close="closeEdit"
      @integration-updated="replaceIntegration"
      @saved="refresh"
    />
    <DebugDrawer
      :open="debugOpen"
      :can-manage="canManage"
      :endpoint="debugging"
      :integration-headers="selectedIntegration?.headers"
      @close="closeDebug"
      @sample-saved="refresh"
    />
  </Page>
</template>
