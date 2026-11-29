<script setup lang="ts">
import type {
  IntegrationEndpoint,
  IntegrationEndpointInput,
  IntegrationMethod,
  IntegrationParameter,
  IntegrationStatus,
} from '#/api/model/integration';

import { reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  Select,
} from 'ant-design-vue';

import {
  createIntegrationEndpointApi,
  updateIntegrationEndpointApi,
} from '#/api/core/integration';

import { integrationErrorMessage } from '../shared/error';
import {
  parseJsonTemplate,
  validateEndpointParameters,
} from '../shared/options';

const props = defineProps<{
  endpoint?: IntegrationEndpoint;
  integrationId?: number;
  open: boolean;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const draft = reactive({
  body_template: '',
  code: '',
  cursor_path: '',
  method: 'GET' as IntegrationMethod,
  name: '',
  offset_param: '',
  pagination_mode: 'none' as IntegrationEndpoint['pagination_mode'],
  parameters: [] as IntegrationParameter[],
  path: '',
  response_sample: '',
  status: 'active' as IntegrationStatus,
});
const busy = ref(false);
const error = ref('');

watch(
  () => [props.open, props.endpoint?.id] as const,
  ([open]) => {
    if (!open) return;
    Object.assign(
      draft,
      props.endpoint
        ? {
            ...props.endpoint,
            body_template: props.endpoint.body_template ?? '',
            cursor_path: props.endpoint.cursor_path ?? '',
            offset_param: props.endpoint.offset_param ?? '',
            parameters: props.endpoint.parameters.map((parameter) => ({
              ...parameter,
            })),
            response_sample:
              props.endpoint.response_sample === undefined ||
              props.endpoint.response_sample === null
                ? ''
                : JSON.stringify(props.endpoint.response_sample, null, 2),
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
            response_sample: '',
            status: 'active',
          },
    );
    error.value = '';
  },
  { immediate: true },
);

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

async function save() {
  if (!props.integrationId || busy.value) return;
  if (!draft.name.trim() || !draft.code.trim() || !draft.path.trim()) {
    error.value = '請填写 code、名称和路径';
    return;
  }
  error.value = validateEndpointParameters(draft.parameters);
  if (error.value) return;
  if (
    (draft.pagination_mode === 'cursor' && !draft.cursor_path.trim()) ||
    (draft.pagination_mode === 'offset' && !draft.offset_param.trim())
  ) {
    error.value = '请填写当前分页方式的必填字段';
    return;
  }
  let body_template: unknown = null;
  if (['PATCH', 'POST', 'PUT'].includes(draft.method)) {
    try {
      const bodyText = parseJsonTemplate(draft.body_template);
      body_template = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      error.value = 'Body 模板必须是合法 JSON';
      return;
    }
  }
  busy.value = true;
  try {
    const input: IntegrationEndpointInput = {
      ...(body_template === null ? {} : { body_template }),
      code: draft.code.trim(),
      cursor_path:
        draft.pagination_mode === 'cursor' ? draft.cursor_path.trim() : null,
      method: draft.method,
      name: draft.name.trim(),
      offset_param:
        draft.pagination_mode === 'offset' ? draft.offset_param.trim() : null,
      pagination_mode: draft.pagination_mode,
      parameters: draft.parameters.map((parameter) => ({
        ...parameter,
        name: parameter.name.trim(),
      })),
      path: draft.path.trim(),
      ...(draft.response_sample.trim()
        ? {
            response_sample: JSON.parse(
              parseJsonTemplate(draft.response_sample),
            ),
          }
        : {}),
      status: draft.status,
    };
    const saveRequest = props.endpoint
      ? updateIntegrationEndpointApi(
          props.integrationId,
          props.endpoint.id,
          input,
        )
      : createIntegrationEndpointApi(props.integrationId, input);
    await saveRequest;
    emit('saved');
    emit('close');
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
    :title="endpoint ? '编辑端点' : '新建端点'"
    :width="760"
    :closable="!busy"
    :mask-closable="false"
    @close="emit('close')"
  >
    <Alert v-if="error" :message="error" type="error" show-icon class="mb-4" />
    <Form layout="vertical" :disabled="busy" autocomplete="off">
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Form.Item label="Code" required>
          <Input
            v-model:value="draft.code"
            aria-label="端点 code"
            :disabled="Boolean(endpoint)"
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
              ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((value) => ({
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
      <div class="mb-2 flex items-center justify-between">
        <strong>参数</strong>
        <Button size="small" @click="addParameter">添加参数</Button>
      </div>
      <div
        v-for="(parameter, index) in draft.parameters"
        :key="index"
        class="mb-3 grid grid-cols-1 items-center gap-2 rounded border p-3 sm:grid-cols-6"
      >
        <Input
          v-model:value="parameter.name"
          aria-label="参数名称"
          placeholder="名称"
        />
        <Select
          v-model:value="parameter.in"
          aria-label="参数位置"
          :options="[
            { label: 'Path', value: 'path' },
            { label: 'Query', value: 'query' },
            { label: 'Body', value: 'body' },
          ]"
        />
        <Select
          v-model:value="parameter.type"
          aria-label="参数类型"
          :options="[
            { label: 'string', value: 'string' },
            { label: 'number', value: 'number' },
            { label: 'boolean', value: 'boolean' },
          ]"
        />
        <Input
          v-model:value="parameter.example"
          aria-label="参数示例"
          placeholder="示例"
        />
        <Checkbox v-model:checked="parameter.required">必填</Checkbox>
        <Button danger size="small" @click="removeParameter(index)">
          删除
        </Button>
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
        v-if="['POST', 'PUT', 'PATCH'].includes(draft.method)"
        label="Body 模板（JSON）"
      >
        <Input.TextArea
          v-model:value="draft.body_template"
          aria-label="Body 模板"
          :rows="7"
        />
      </Form.Item>
      <Form.Item label="响应样例（仅文档）">
        <Input.TextArea
          v-model:value="draft.response_sample"
          aria-label="响应样例"
          :rows="4"
        />
      </Form.Item>
    </Form>
    <template #footer>
      <div class="flex justify-end gap-2">
        <Button :disabled="busy" @click="emit('close')">取消</Button>
        <Button type="primary" :loading="busy" @click="save">保存</Button>
      </div>
    </template>
  </Drawer>
</template>
