<script setup lang="ts">
import type {
  IntegrationDebugResult,
  IntegrationEndpoint,
  IntegrationHeaders,
  IntegrationParameter,
} from '#/api/model/integration';

import { computed, reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  message,
  Switch,
} from 'ant-design-vue';

import {
  debugIntegrationEndpointApi,
  getIntegrationEndpointApi,
  updateIntegrationEndpointApi,
} from '#/api/core/integration';

import { integrationErrorMessage } from '../shared/error';
import { endpointDebugValues } from '../shared/options';
import { prepareResponseSample } from './response-sample';

const props = defineProps<{
  canManage: boolean;
  endpoint?: IntegrationEndpoint;
  integrationHeaders?: IntegrationHeaders;
  integrationId?: number;
  open: boolean;
}>();
const emit = defineEmits<{ close: []; sampleSaved: [] }>();
const values = reactive<Record<string, boolean | number | string | undefined>>(
  Object.create(null),
);
const busy = ref(false);
const saving = ref(false);
const sampleSaved = ref(false);
const error = ref('');
const result = ref<IntegrationDebugResult>();
const sample = computed(() =>
  props.canManage && result.value
    ? prepareResponseSample(result.value)
    : undefined,
);
const requestHeaders = computed(() => {
  const configured = new Set(
    [
      ...Object.keys(props.integrationHeaders ?? {}),
      ...Object.keys(props.endpoint?.headers ?? {}),
    ].map((name) => name.toLowerCase()),
  );
  return Object.entries(result.value?.request.headers ?? {}).map(
    ([name, value]) => ({
      automatic: !configured.has(name.toLowerCase()),
      name,
      value,
    }),
  );
});
const responseText = computed(() => {
  if (result.value?.response_text !== undefined)
    return result.value.response_text;
  if (result.value?.response === undefined) return '';
  if (typeof result.value.response === 'string') return result.value.response;
  return JSON.stringify(result.value.response, null, 2) ?? 'null';
});

watch(
  () => [props.open, props.endpoint?.id] as const,
  ([open]) => {
    if (!open) return;
    for (const key of Object.keys(values)) values[key] = undefined;
    for (const parameter of props.endpoint?.parameters ?? []) {
      values[parameter.name] =
        parameter.type === 'boolean' && parameter.required ? false : undefined;
    }
    error.value = '';
    result.value = undefined;
    sampleSaved.value = false;
  },
  { immediate: true },
);

function isMissing(parameter: IntegrationParameter) {
  const value = values[parameter.name];
  return parameter.required && (value === undefined || value === '');
}

function inputText(name: string) {
  const value = values[name];
  return typeof value === 'string' ? value : undefined;
}

function inputNumber(name: string) {
  const value = values[name];
  return typeof value === 'number' ? value : undefined;
}

function setNumber(name: string, value: null | number) {
  values[name] = value ?? undefined;
}

function setText(name: string, event: Event) {
  const target = event.target;
  values[name] = target instanceof HTMLInputElement ? target.value : '';
}

async function send() {
  const endpoint = props.endpoint;
  const integrationId = props.integrationId;
  if (!endpoint || integrationId === undefined || busy.value || saving.value)
    return;
  error.value = '';
  result.value = undefined;
  sampleSaved.value = false;
  const missing = endpoint.parameters.find(isMissing);
  if (missing) {
    error.value = `请填写必填参数：${missing.name}`;
    return;
  }
  busy.value = true;
  try {
    result.value = await debugIntegrationEndpointApi(
      integrationId,
      endpoint.id,
      endpointDebugValues(endpoint.parameters, values),
    );
  } catch (error_) {
    error.value = integrationErrorMessage(error_);
  } finally {
    busy.value = false;
  }
}

async function saveSample() {
  const endpoint = props.endpoint;
  const integrationId = props.integrationId;
  const candidate = sample.value;
  if (
    !endpoint ||
    integrationId === undefined ||
    candidate?.kind !== 'ready' ||
    busy.value ||
    saving.value ||
    sampleSaved.value
  )
    return;

  saving.value = true;
  error.value = '';
  try {
    const {
      body_template,
      code,
      cursor_path,
      external_id_path,
      headers,
      items_path,
      method,
      name,
      offset_param,
      pagination_mode,
      parameters,
      path,
      resource,
      response_notes,
      status,
    } = await getIntegrationEndpointApi(integrationId, endpoint.id);
    await updateIntegrationEndpointApi(integrationId, endpoint.id, {
      body_template,
      code,
      cursor_path,
      external_id_path,
      headers,
      items_path,
      method,
      name,
      offset_param,
      pagination_mode,
      parameters,
      path,
      resource,
      response_notes,
      response_sample: candidate.value,
      status,
    });
    sampleSaved.value = true;
    const size = (candidate.bytes / 1024).toLocaleString('zh-CN', {
      maximumFractionDigits: 3,
    });
    message.success(`已保存为样例（${size} KB）`);
    emit('sampleSaved');
  } catch (error_) {
    error.value = integrationErrorMessage(error_);
  } finally {
    saving.value = false;
  }
}

function close() {
  result.value = undefined;
  error.value = '';
  emit('close');
}
</script>

<template>
  <Drawer
    :open="open"
    :title="endpoint ? `调试 · ${endpoint.code}` : '调试端点'"
    :width="720"
    :closable="!busy && !saving"
    :keyboard="!busy && !saving"
    :mask-closable="false"
    @close="close"
  >
    <Alert
      message="真实调用外部 API，可能产生费用。"
      type="warning"
      show-icon
      class="mb-4"
    />
    <Alert v-if="error" :message="error" type="error" show-icon class="mb-4" />
    <Form layout="vertical" autocomplete="off">
      <Form.Item
        v-for="parameter in endpoint?.parameters ?? []"
        :key="parameter.name"
        :label="`${parameter.name} · ${parameter.in}${parameter.required ? ' · 必填' : ''}`"
        :required="parameter.required"
      >
        <p v-if="parameter.description" class="mb-2 text-xs text-gray-500">
          {{ parameter.description }}
        </p>
        <InputNumber
          v-if="parameter.type === 'number' || parameter.type === 'integer'"
          :value="inputNumber(parameter.name)"
          :precision="parameter.type === 'integer' ? 0 : undefined"
          :placeholder="parameter.example"
          class="w-full"
          @change="
            (value) =>
              setNumber(
                parameter.name,
                typeof value === 'number' ? value : null,
              )
          "
        />
        <Switch
          v-else-if="parameter.type === 'boolean'"
          :checked="values[parameter.name] === true"
          @change="
            (checked) => {
              values[parameter.name] = checked;
            }
          "
        />
        <Input
          v-else
          :value="inputText(parameter.name)"
          :placeholder="parameter.example"
          @change="(event) => setText(parameter.name, event)"
        />
      </Form.Item>
      <Empty
        v-if="endpoint && endpoint.parameters.length === 0"
        description="此端点未声明参数"
      />
    </Form>
    <Button
      type="primary"
      :loading="busy"
      :disabled="!endpoint || saving"
      @click="send"
    >
      发送调试请求
    </Button>
    <div v-if="result" class="mt-6 border-t pt-4">
      <div class="mb-3 flex flex-wrap gap-3 text-sm">
        <span>HTTP {{ result.status_code }}</span>
        <span>{{ result.latency_ms }} ms</span>
        <code>{{ result.request.method }} {{ result.request.path }}</code>
      </div>
      <section v-if="requestHeaders.length" class="mb-4" aria-label="请求头">
        <h3 class="mb-1 text-sm font-medium">请求头</h3>
        <ul class="space-y-1">
          <li
            v-for="{ automatic, name, value } in requestHeaders"
            :key="name"
            class="break-all"
          >
            <code>{{ name }}: {{ value }}</code>
            <span v-if="automatic">
              <span class="ml-2 text-xs text-gray-500">自动</span>
            </span>
          </li>
        </ul>
      </section>
      <Alert
        v-if="result.truncated"
        message="响应已截断"
        type="warning"
        show-icon
        class="mb-3"
      />
      <div v-if="canManage" class="mb-3 space-y-2">
        <Button
          :disabled="sample?.kind !== 'ready' || sampleSaved"
          :loading="saving"
          @click="saveSample"
        >
          保存为响应样例
        </Button>
        <p class="text-xs text-gray-500">
          样例只用于文档与占位提示，不参与同步。
        </p>
        <Alert
          v-if="sample?.kind === 'too-large'"
          message="响应过大，请手工精简"
          type="warning"
          show-icon
        />
        <Alert
          v-else-if="sample?.kind === 'ready' && sample.truncated"
          message="响应样例超过 32 KB，保存时将截断，仅保留开头可组成合法 JSON 的部分。"
          type="warning"
          show-icon
        />
      </div>
      <pre
        class="max-h-[45vh] overflow-auto whitespace-pre-wrap break-all rounded border p-3"
        >{{ responseText || '（空响应）' }}</pre>
    </div>
  </Drawer>
</template>
