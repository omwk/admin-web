<script setup lang="ts">
import type { HeaderRow } from '../shared/headers';

import type {
  Integration,
  IntegrationAuthType,
  IntegrationInput,
  IntegrationStatus,
} from '#/api/model/integration';

import { reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Select,
} from 'ant-design-vue';

import {
  createIntegrationApi,
  updateIntegrationApi,
} from '#/api/core/integration';

import { integrationErrorMessage } from '../shared/error';
import { collectHeaders, headerRows } from '../shared/headers';
import HeadersEditor from '../shared/headers-editor.vue';
import {
  authOptions,
  emptyCredentials,
  validateCredentials,
} from '../shared/options';

const props = defineProps<{ integration?: Integration; open: boolean }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const draft = reactive({
  auth_type: 'none' as IntegrationAuthType,
  base_url: '',
  credentials: emptyCredentials('none'),
  headers: [] as HeaderRow[],
  name: '',
  qps_limit: 0,
  retry_max: 0,
  status: 'active' as IntegrationStatus,
  timeout_ms: 10_000,
});
const busy = ref(false);
const error = ref('');

watch(
  () => [props.open, props.integration?.id] as const,
  ([open]) => {
    if (!open) {
      draft.credentials = {};
      draft.headers = [];
      return;
    }
    const integration = props.integration;
    draft.auth_type = integration?.auth_type ?? 'none';
    draft.base_url = integration?.base_url ?? '';
    draft.credentials = emptyCredentials(draft.auth_type);
    draft.headers = headerRows(integration?.headers);
    draft.name = integration?.name ?? '';
    draft.qps_limit = integration?.qps_limit ?? 0;
    draft.retry_max = integration?.retry_max ?? 0;
    draft.status = integration?.status ?? 'active';
    draft.timeout_ms = integration?.timeout_ms ?? 10_000;
    error.value = '';
  },
  { immediate: true },
);

function changeAuthType(value: unknown) {
  if (typeof value !== 'string') return;
  draft.auth_type = value as IntegrationAuthType;
  draft.credentials = emptyCredentials(draft.auth_type);
}

function close() {
  draft.credentials = {};
  emit('close');
}

async function save() {
  if (busy.value) return;
  error.value = '';
  if (!draft.name.trim() || !draft.base_url.trim()) {
    error.value = '请填写名称和基础地址';
    return;
  }
  const credentialError = validateCredentials(
    draft.auth_type,
    draft.credentials,
  );
  const authTypeChanged = props.integration?.auth_type !== draft.auth_type;
  if ((!props.integration || authTypeChanged) && credentialError) {
    error.value = credentialError;
    return;
  }
  const { headers, error: headersError } = collectHeaders(draft.headers);
  if (headersError) {
    error.value = headersError;
    return;
  }
  busy.value = true;
  try {
    const common = {
      base_url: draft.base_url.trim(),
      headers,
      name: draft.name.trim(),
      qps_limit: draft.qps_limit,
      retry_max: draft.retry_max,
      status: draft.status,
      timeout_ms: draft.timeout_ms,
    };
    if (props.integration) {
      await updateIntegrationApi(props.integration.id, {
        ...common,
        ...(authTypeChanged
          ? {
              auth_type: draft.auth_type,
              ...(draft.auth_type === 'none'
                ? {}
                : { credentials: { ...draft.credentials } }),
            }
          : {}),
      });
    } else {
      const input: IntegrationInput = {
        ...common,
        auth_type: draft.auth_type,
        ...(draft.auth_type === 'none'
          ? {}
          : { credentials: { ...draft.credentials } }),
      };
      await createIntegrationApi(input);
    }
    emit('saved');
    close();
  } catch (error_) {
    error.value = integrationErrorMessage(error_);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Drawer
    :open="open"
    :title="integration ? '编辑接入定义' : '新建接入定义'"
    :width="640"
    :closable="!busy"
    :mask-closable="false"
    @close="close"
  >
    <Alert v-if="error" :message="error" type="error" show-icon class="mb-4" />
    <Form layout="vertical" :disabled="busy" autocomplete="off">
      <Form.Item label="名称" required>
        <Input
          v-model:value="draft.name"
          aria-label="接入名称"
          :maxlength="120"
        />
      </Form.Item>
      <Form.Item label="基础地址" required>
        <Input v-model:value="draft.base_url" aria-label="基础地址" />
      </Form.Item>
      <Form.Item label="认证方式" required>
        <Select
          :value="draft.auth_type"
          aria-label="认证方式"
          :options="authOptions"
          @change="changeAuthType"
        />
      </Form.Item>
      <HeadersEditor
        v-model="draft.headers"
        title="请求头（可选，所有端点通用）"
      />
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Form.Item label="状态" required>
          <Select
            v-model:value="draft.status"
            aria-label="接入状态"
            :options="[
              { label: '启用', value: 'active' },
              { label: '停用', value: 'disabled' },
            ]"
          />
        </Form.Item>
        <Form.Item label="超时（毫秒）" required>
          <InputNumber
            v-model:value="draft.timeout_ms"
            aria-label="超时毫秒"
            :min="1"
            class="w-full"
          />
        </Form.Item>
        <Form.Item label="最大重试次数" required>
          <InputNumber
            v-model:value="draft.retry_max"
            aria-label="最大重试次数"
            :min="0"
            class="w-full"
          />
        </Form.Item>
        <Form.Item label="QPS 限流" required>
          <InputNumber
            v-model:value="draft.qps_limit"
            aria-label="QPS 限流"
            :min="0"
            class="w-full"
          />
        </Form.Item>
      </div>
      <template
        v-if="
          draft.auth_type !== 'none' &&
          (!integration || draft.auth_type !== integration.auth_type)
        "
      >
        <Alert
          message="凭据仅在当前表单内存中处理，不会保存到浏览器存储。"
          type="info"
          show-icon
          class="mb-4"
        />
        <Form.Item
          v-for="field in Object.keys(draft.credentials)"
          :key="field"
          :label="field"
          required
        >
          <Select
            v-if="field === 'location'"
            v-model:value="draft.credentials[field]"
            :options="[
              { label: 'Header', value: 'header' },
              { label: 'Query', value: 'query' },
            ]"
          />
          <Input.Password
            v-else-if="
              field.includes('secret') ||
              field === 'password' ||
              field === 'token' ||
              field === 'value'
            "
            v-model:value="draft.credentials[field]"
          />
          <Input v-else v-model:value="draft.credentials[field]" />
        </Form.Item>
      </template>
      <Alert
        v-if="integration && integration.credentials?.configured"
        :message="`凭据已配置 ${integration.credentials.hint || ''}`"
        type="info"
        show-icon
      />
    </Form>
    <template #footer>
      <div class="flex justify-end gap-2">
        <Button :disabled="busy" @click="close">取消</Button>
        <Button type="primary" :loading="busy" @click="save">保存</Button>
      </div>
    </template>
  </Drawer>
</template>
