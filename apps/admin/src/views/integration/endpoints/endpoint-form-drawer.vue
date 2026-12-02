<script setup lang="ts">
import type { HeaderRow } from '../shared/headers';
import type { CurlImport } from './curl-import';
import type { ResponseNoteRow } from './response-notes';

import type {
  Integration,
  IntegrationEndpoint,
  IntegrationEndpointInput,
  IntegrationMethod,
  IntegrationParameter,
  IntegrationStatus,
} from '#/api/model/integration';

import { computed, nextTick, reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  message,
  Modal,
  Select,
} from 'ant-design-vue';

import {
  createIntegrationEndpointApi,
  getIntegrationApi,
  updateIntegrationApi,
  updateIntegrationEndpointApi,
} from '#/api/core/integration';

import { integrationErrorMessage } from '../shared/error';
import { collectHeaders, headerRows } from '../shared/headers';
import HeadersEditor from '../shared/headers-editor.vue';
import {
  parseJsonTemplate,
  validateEndpointParameters,
} from '../shared/options';
import { bodyMethods, endpointMethods } from './curl-import';
import CurlImportModal from './curl-import-modal.vue';
import DebugPanel from './debug-panel.vue';
import { derivePathParameters } from './path-parameters';
import { responseNoteRows } from './response-notes';
import ResponseNotesEditor from './response-notes-editor.vue';

const props = defineProps<{
  canDebug: boolean;
  canManage: boolean;
  endpoint?: IntegrationEndpoint;
  integration?: Integration;
  open: boolean;
}>();
const emit = defineEmits<{
  close: [];
  integrationUpdated: [integration: Integration];
  saved: [];
}>();
const draft = reactive({
  body_template: '',
  code: '',
  cursor_path: '',
  headers: [] as HeaderRow[],
  method: 'GET' as IntegrationMethod,
  name: '',
  offset_param: '',
  pagination_mode: 'none' as IntegrationEndpoint['pagination_mode'],
  parameters: [] as IntegrationParameter[],
  path: '',
  response_notes: [] as ResponseNoteRow[],
  response_sample: '',
  status: 'active' as IntegrationStatus,
});
const busy = ref(false);
const debugBusy = ref(false);
const formBusy = computed(() => busy.value || debugBusy.value);
const debugAttempted = ref(false);
const error = ref('');
const errorAlert = ref<HTMLElement>();
const importOpen = ref(false);
const baseUrlUpdate = ref('');
const baseUrlPending = ref(false);
const currentEndpoint = ref<IntegrationEndpoint>();
const listChanged = ref(false);
let savedDraft = '';
let savedSample = '';
const parameters = computed(() =>
  draft.parameters.map((parameter) => ({
    ...parameter,
    name: parameter.in === 'path' ? parameter.name : parameter.name.trim(),
  })),
);

function draftSnapshot() {
  return JSON.stringify({ ...draft, response_sample: undefined });
}

function hasDraftChanges() {
  return (
    draftSnapshot() !== savedDraft || draft.response_sample !== savedSample
  );
}

watch(
  [() => props.open, () => props.integration?.id, () => props.endpoint?.id],
  ([open]) => {
    importOpen.value = false;
    baseUrlUpdate.value = '';
    baseUrlPending.value = false;
    listChanged.value = false;
    debugAttempted.value = false;
    currentEndpoint.value = open ? props.endpoint : undefined;
    draft.headers = headerRows(open ? props.endpoint?.headers : undefined);
    if (!open) return;
    Object.assign(
      draft,
      props.endpoint
        ? {
            body_template:
              props.endpoint.body_template === undefined ||
              props.endpoint.body_template === null
                ? ''
                : JSON.stringify(props.endpoint.body_template, null, 2),
            code: props.endpoint.code,
            cursor_path: props.endpoint.cursor_path ?? '',
            method: props.endpoint.method,
            name: props.endpoint.name,
            offset_param: props.endpoint.offset_param ?? '',
            pagination_mode: props.endpoint.pagination_mode,
            parameters: props.endpoint.parameters.map((parameter) => ({
              ...parameter,
            })),
            path: props.endpoint.path,
            response_notes: responseNoteRows(props.endpoint.response_notes),
            response_sample:
              props.endpoint.response_sample === undefined
                ? ''
                : JSON.stringify(props.endpoint.response_sample, null, 2),
            status: props.endpoint.status,
          }
        : {
            body_template: '',
            code: '',
            cursor_path: '',
            method: 'GET',
            name: '',
            offset_param: '',
            pagination_mode: 'none',
            parameters: [],
            path: '',
            response_notes: [],
            response_sample: '',
            status: 'active',
          },
    );
    syncPathParameters();
    savedDraft = draftSnapshot();
    savedSample = draft.response_sample;
    error.value = '';
  },
  { immediate: true },
);

watch([() => props.open, () => draft.path], ([open], _, onCleanup) => {
  if (!open) return;
  const timer = setTimeout(syncPathParameters, 300);
  onCleanup(() => clearTimeout(timer));
});

function syncPathParameters() {
  const { converted, rows } = derivePathParameters(
    draft.path,
    draft.parameters,
  );
  draft.parameters = rows;
  if (converted.length > 0) {
    message.info(`参数 ${converted.join('、')} 已转为路径参数`);
  }
}

function addParameter() {
  draft.parameters.push({
    in: 'query',
    name: '',
    required: false,
    type: 'string',
  });
}

function removeParameter(index: number) {
  draft.parameters.splice(index, 1);
}

function applyImport(preview: CurlImport, updateBaseUrl: boolean) {
  const previous = draft.parameters;
  const importedNames = new Set(preview.parameters.map(({ name }) => name));
  draft.parameters = [
    ...previous.filter(
      ({ in: location, name }) =>
        !importedNames.has(name) &&
        (location === 'path' ||
          (location === 'body' && preview.bodyTemplate === undefined)),
    ),
    ...preview.parameters.map((parameter) => ({
      ...parameter,
      description: previous.find(({ name }) => name === parameter.name)
        ?.description,
    })),
  ];
  draft.method = preview.method;
  draft.path = preview.path;
  syncPathParameters();
  if (preview.bodyTemplate !== undefined)
    draft.body_template = preview.bodyTemplate;
  if (preview.headers.length > 0) draft.headers = preview.headers;
  baseUrlUpdate.value = updateBaseUrl ? preview.origin : '';
  error.value = '';
  importOpen.value = false;
}

function close() {
  if (listChanged.value) emit('saved');
  emit('close');
}

function requestClose() {
  if (formBusy.value) return;
  if (debugAttempted.value && (hasDraftChanges() || baseUrlUpdate.value)) {
    Modal.confirm({
      title: '还有未保存的修改',
      content: '请先保存修改，或放弃修改并关闭抽屉。',
      okText: '放弃修改',
      cancelText: '继续编辑',
      onOk: close,
    });
    return;
  }
  close();
}

async function saveBaseUrl(integrationId: number) {
  const latest = await getIntegrationApi(integrationId);
  const { headers, name, qps_limit, retry_max, status, timeout_ms } = latest;
  const updated = await updateIntegrationApi(integrationId, {
    base_url: baseUrlUpdate.value,
    headers,
    name,
    qps_limit,
    retry_max,
    status,
    timeout_ms,
  });
  emit('integrationUpdated', updated);
}

async function persist(
  integrationId: number,
  input?: IntegrationEndpointInput,
) {
  busy.value = true;
  try {
    if (input) {
      const endpoint = currentEndpoint.value;
      currentEndpoint.value = endpoint
        ? await updateIntegrationEndpointApi(integrationId, endpoint.id, input)
        : await createIntegrationEndpointApi(integrationId, input);
      listChanged.value = true;
      savedDraft = draftSnapshot();
      savedSample = draft.response_sample;
    }
    if (baseUrlUpdate.value) {
      baseUrlPending.value = true;
      await saveBaseUrl(integrationId);
      baseUrlUpdate.value = '';
      baseUrlPending.value = false;
    }
    return currentEndpoint.value;
  } catch (error_) {
    const message = integrationErrorMessage(error_);
    error.value = baseUrlPending.value
      ? `端点已保存，基础地址更新失败：${message}`
      : message;
    return undefined;
  } finally {
    busy.value = false;
  }
}

async function save(forDebug: boolean) {
  const integrationId = props.integration?.id;
  if (!integrationId || busy.value) return;
  error.value = '';
  if (baseUrlPending.value) return persist(integrationId);
  if (!draft.name.trim() || !draft.code.trim() || !draft.path.trim()) {
    error.value = '请填写 code、名称和路径';
    return;
  }
  syncPathParameters();
  error.value = validateEndpointParameters(draft.parameters);
  if (error.value) return;
  const { headers, error: headersError } = collectHeaders(draft.headers);
  if (headersError) {
    error.value = headersError;
    return;
  }
  if (
    (draft.pagination_mode === 'cursor' && !draft.cursor_path.trim()) ||
    (draft.pagination_mode === 'offset' && !draft.offset_param.trim())
  ) {
    error.value = '请填写当前分页方式的必填字段';
    return;
  }
  const response_notes = Object.fromEntries(
    draft.response_notes.map(({ description, path }) => [path, description]),
  );
  if (Object.keys(response_notes).length !== draft.response_notes.length) {
    error.value = '响应字段路径不能重复';
    return;
  }
  let body_template: unknown = null;
  if (bodyMethods.includes(draft.method)) {
    try {
      const bodyText = parseJsonTemplate(draft.body_template);
      body_template = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      error.value = 'Body 模板必须是合法 JSON';
      return;
    }
  }
  try {
    const input: IntegrationEndpointInput = {
      ...(body_template === null ? {} : { body_template }),
      code: draft.code.trim(),
      cursor_path:
        draft.pagination_mode === 'cursor' ? draft.cursor_path.trim() : null,
      external_id_path: currentEndpoint.value?.external_id_path,
      headers,
      items_path: currentEndpoint.value?.items_path,
      method: draft.method,
      name: draft.name.trim(),
      offset_param:
        draft.pagination_mode === 'offset' ? draft.offset_param.trim() : null,
      pagination_mode: draft.pagination_mode,
      parameters: parameters.value,
      path: draft.path.trim(),
      resource: currentEndpoint.value?.resource,
      response_notes,
      ...(draft.response_sample.trim()
        ? {
            response_sample: JSON.parse(
              parseJsonTemplate(draft.response_sample),
            ),
          }
        : {}),
      status: draft.status,
    };
    if (forDebug && currentEndpoint.value && !hasDraftChanges()) {
      return baseUrlUpdate.value
        ? persist(integrationId)
        : currentEndpoint.value;
    }
    return persist(integrationId, input);
  } catch (error_) {
    error.value = integrationErrorMessage(error_);
  }
}

async function saveAndClose() {
  if (!props.canManage || formBusy.value) return;
  if (await save(false)) close();
}

function debugParameters() {
  syncPathParameters();
  return parameters.value;
}

async function prepareDebugEndpoint() {
  const endpoint = await save(true);
  if (!endpoint && error.value) {
    await nextTick();
    errorAlert.value?.scrollIntoView({ block: 'nearest' });
  }
  return endpoint;
}

function showSavedSample(sample: unknown) {
  savedSample = sample === undefined ? '' : JSON.stringify(sample, null, 2);
  draft.response_sample = savedSample;
  listChanged.value = true;
}
</script>

<template>
  <Drawer
    :open="open"
    :title="currentEndpoint ? '编辑端点' : '新建端点'"
    width="min(1000px, 100vw)"
    :closable="!formBusy"
    :keyboard="!formBusy"
    :mask-closable="false"
    @close="requestClose"
  >
    <template #extra>
      <Button
        :disabled="formBusy || baseUrlPending || !integration"
        @click="importOpen = true"
      >
        从 curl 导入
      </Button>
    </template>
    <div v-if="error" ref="errorAlert" class="mb-4">
      <Alert :message="error" type="error" show-icon />
    </div>
    <Alert
      v-if="baseUrlUpdate"
      type="warning"
      :message="`保存端点时将更新接入基础地址为 ${baseUrlUpdate}`"
      show-icon
      class="mb-4"
    />
    <Form
      layout="vertical"
      :disabled="formBusy || baseUrlPending"
      autocomplete="off"
    >
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Form.Item label="Code" required>
          <Input
            v-model:value="draft.code"
            aria-label="端点 code"
            :disabled="Boolean(currentEndpoint)"
          />
        </Form.Item>
        <Form.Item label="名称" required>
          <Input v-model:value="draft.name" aria-label="端点名称" />
        </Form.Item>
        <Form.Item label="方法" required>
          <Select
            v-model:value="draft.method"
            aria-label="HTTP 方法"
            :options="
              endpointMethods.map((value) => ({
                label: value,
                value,
              }))
            "
          />
        </Form.Item>
        <Form.Item label="路径" required>
          <Input v-model:value="draft.path" aria-label="端点路径" />
        </Form.Item>
        <Form.Item label="状态" required>
          <Select
            v-model:value="draft.status"
            aria-label="端点状态"
            :options="[
              { label: '启用', value: 'active' },
              { label: '停用', value: 'disabled' },
            ]"
          />
        </Form.Item>
      </div>
      <HeadersEditor v-model="draft.headers" title="请求头（覆盖接入定义）">
        <p class="mt-2 break-all text-xs text-gray-500">
          接入已配置的头名：{{
            Object.keys(integration?.headers ?? {}).join('、') || '无'
          }}
        </p>
      </HeadersEditor>
      <div class="mb-2 flex items-center justify-between">
        <strong>参数</strong>
        <Button size="small" @click="addParameter">添加参数</Button>
      </div>
      <div class="mb-4 overflow-x-auto">
        <table
          class="w-full min-w-[720px] table-fixed text-sm"
          aria-label="参数"
        >
          <thead>
            <tr class="border-b text-left">
              <th scope="col" class="w-[16%] px-1 py-2">名称</th>
              <th scope="col" class="w-[16%] px-1 py-2">位置</th>
              <th scope="col" class="w-[13%] px-1 py-2">类型</th>
              <th scope="col" class="w-12 px-1 py-2">必填</th>
              <th scope="col" class="w-[15%] px-1 py-2">示例</th>
              <th scope="col" class="px-1 py-2">说明</th>
              <th scope="col" class="w-16 px-1 py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="draft.parameters.length === 0">
              <td colspan="7" class="px-1 py-3 text-center text-gray-500">
                暂无参数
              </td>
            </tr>
            <tr
              v-for="(parameter, index) in draft.parameters"
              :key="index"
              class="border-b"
            >
              <td class="px-1 py-2">
                <Input
                  v-model:value="parameter.name"
                  :readonly="parameter.in === 'path'"
                  aria-label="参数名称"
                  placeholder="名称"
                />
              </td>
              <td class="px-1 py-2">
                <span v-if="parameter.in === 'path'">Path（来自路径）</span>
                <Select
                  v-else
                  v-model:value="parameter.in"
                  aria-label="参数位置"
                  class="w-full"
                  :options="[
                    { label: 'Query', value: 'query' },
                    { label: 'Body', value: 'body' },
                  ]"
                />
              </td>
              <td class="px-1 py-2">
                <Select
                  v-model:value="parameter.type"
                  aria-label="参数类型"
                  class="w-full"
                  :options="[
                    { label: 'string', value: 'string' },
                    { label: 'number', value: 'number' },
                    { label: 'integer', value: 'integer' },
                    { label: 'boolean', value: 'boolean' },
                  ]"
                />
              </td>
              <td class="px-1 py-2">
                <Checkbox
                  v-model:checked="parameter.required"
                  :disabled="parameter.in === 'path'"
                  aria-label="必填"
                />
              </td>
              <td class="px-1 py-2">
                <Input
                  v-model:value="parameter.example"
                  aria-label="参数示例"
                  placeholder="示例"
                  :maxlength="500"
                />
              </td>
              <td class="px-1 py-2">
                <Input
                  v-model:value="parameter.description"
                  aria-label="参数说明"
                  placeholder="例如：要解析的分享链接"
                  :maxlength="200"
                />
              </td>
              <td class="px-1 py-2">
                <Button
                  v-if="parameter.in !== 'path'"
                  danger
                  size="small"
                  @click="removeParameter(index)"
                >
                  删除
                </Button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Form.Item label="分页方式" required>
          <Select
            v-model:value="draft.pagination_mode"
            aria-label="分页方式"
            :options="[
              { label: '无', value: 'none' },
              { label: 'Cursor', value: 'cursor' },
              { label: 'Offset', value: 'offset' },
            ]"
          />
        </Form.Item>
        <Form.Item
          v-if="draft.pagination_mode === 'cursor'"
          label="Cursor 路径"
          required
        >
          <Input v-model:value="draft.cursor_path" aria-label="Cursor 路径" />
        </Form.Item>
        <Form.Item
          v-if="draft.pagination_mode === 'offset'"
          label="Offset 参数"
          required
        >
          <Input v-model:value="draft.offset_param" aria-label="Offset 参数" />
        </Form.Item>
      </div>
      <Form.Item
        v-if="bodyMethods.includes(draft.method)"
        label="Body 模板（JSON）"
      >
        <Input.TextArea
          v-model:value="draft.body_template"
          aria-label="Body 模板"
          :rows="7"
        />
      </Form.Item>
      <Form.Item
        label="响应样例"
        extra="样例只用于文档与占位提示，不参与同步。"
      >
        <Input.TextArea
          v-model:value="draft.response_sample"
          aria-label="响应样例"
          :rows="4"
        />
      </Form.Item>
      <ResponseNotesEditor
        v-model="draft.response_notes"
        :sample="draft.response_sample"
      />
    </Form>
    <section
      v-if="open && canDebug"
      aria-labelledby="integration-endpoint-debug"
      class="mt-6 border-t pt-4"
    >
      <h3 id="integration-endpoint-debug" class="mb-2 font-medium">调试</h3>
      <p v-if="!currentEndpoint" class="mb-2 text-sm text-gray-500">
        发送调试请求前会先保存端点。
      </p>
      <DebugPanel
        :can-manage="canManage"
        :disabled="busy"
        :get-parameters="debugParameters"
        :integration-headers="integration?.headers"
        :method="draft.method"
        :parameters="parameters"
        :path="draft.path"
        :prepare-endpoint="prepareDebugEndpoint"
        @busy="debugBusy = $event"
        @sample-saved="showSavedSample"
        @sent="debugAttempted = true"
      />
    </section>
    <template #footer>
      <div class="flex justify-end gap-2">
        <Button :disabled="formBusy" @click="requestClose">取消</Button>
        <Button
          type="primary"
          :disabled="!canManage || debugBusy"
          :loading="busy && !debugBusy"
          @click="saveAndClose"
        >
          {{ baseUrlPending ? '重试更新基础地址' : '保存' }}
        </Button>
      </div>
    </template>
  </Drawer>
  <CurlImportModal
    :open="importOpen"
    :base-url="integration?.base_url || ''"
    @apply="applyImport"
    @close="importOpen = false"
  />
</template>
