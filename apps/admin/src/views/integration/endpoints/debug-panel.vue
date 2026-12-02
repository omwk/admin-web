<script setup lang="ts">
import type {
  IntegrationDebugResult,
  IntegrationEndpoint,
  IntegrationHeaders,
  IntegrationMethod,
  IntegrationParameter,
} from '#/api/model/integration';

import { computed, h, nextTick, reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Empty,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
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
  disabled?: boolean;
  endpoint?: IntegrationEndpoint;
  getParameters?: () => IntegrationParameter[];
  integrationHeaders?: IntegrationHeaders;
  method: IntegrationMethod;
  parameters: IntegrationParameter[];
  path: string;
  prepareEndpoint?: () => Promise<IntegrationEndpoint | undefined>;
}>();
const emit = defineEmits<{
  busy: [busy: boolean];
  sampleSaved: [sample: unknown];
  sent: [];
}>();
type DebugValue = boolean | number | string | undefined;
const overrides = reactive(new Map<string, DebugValue>());
const busy = ref(false);
const saving = ref(false);
const sampleSaved = ref(false);
const error = ref('');
const result = ref<IntegrationDebugResult>();
const resultArea = ref<HTMLElement>();
const debuggedEndpoint = ref<IntegrationEndpoint>();
const sample = computed(() =>
  props.canManage && result.value
    ? prepareResponseSample(result.value)
    : undefined,
);
const requestHeaders = computed(() => {
  const configured = new Set(
    [
      ...Object.keys(props.integrationHeaders ?? {}),
      ...Object.keys(debuggedEndpoint.value?.headers ?? {}),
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
  () => new Map(props.parameters.map(({ name, type }) => [name, type])),
  (parameters, previous) => {
    for (const name of overrides.keys()) {
      if (
        !parameters.has(name) ||
        parameters.get(name) !== previous.get(name)
      ) {
        overrides.delete(name);
      }
    }
  },
);

function valueFor({ example, name, type }: IntegrationParameter): DebugValue {
  if (overrides.has(name)) return overrides.get(name);
  if (type === 'string') return example;
  const text = example?.trim();
  if (!text) return undefined;
  if (type === 'boolean') {
    const literal = text.toLowerCase();
    if (literal === 'true' || literal === 'false') return literal === 'true';
    return undefined;
  }
  const value = Number(text);
  const valid =
    type === 'integer' ? Number.isInteger(value) : Number.isFinite(value);
  return valid ? value : undefined;
}

function inputText(parameter: IntegrationParameter) {
  const value = valueFor(parameter);
  return typeof value === 'string' ? value : '';
}

function inputNumber(parameter: IntegrationParameter) {
  const value = valueFor(parameter);
  return typeof value === 'number' ? value : '';
}

function setText(name: string, event: Event) {
  const target = event.target;
  if (target instanceof HTMLInputElement) overrides.set(name, target.value);
}

function resetValues() {
  overrides.clear();
  error.value = '';
}

function confirmWrite(method: IntegrationMethod, path: string) {
  return new Promise<boolean>((resolve) => {
    Modal.confirm({
      title: '确认发送调试请求',
      content: h('div', [
        h('code', { class: 'break-all' }, `${method} ${path.trim()}`),
        h(
          'p',
          { class: 'mt-2' },
          '将使用当前调试参数发送请求，参数默认预填示例值。',
        ),
      ]),
      okText: '确认发送',
      cancelText: '取消',
      keyboard: true,
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}

async function send() {
  if (props.disabled || busy.value || saving.value) return;
  error.value = '';
  const parameters = props.getParameters?.() ?? props.parameters;
  const input = Object.fromEntries(
    parameters.map((parameter) => [parameter.name, valueFor(parameter)]),
  );
  const payload = endpointDebugValues(parameters, input);
  const missing = parameters.find(
    ({ name, required }) => required && payload[name] === undefined,
  );
  if (missing) {
    error.value = `请填写必填参数：${missing.name}`;
    return;
  }
  if (props.method !== 'GET' && !(await confirmWrite(props.method, props.path)))
    return;

  busy.value = true;
  emit('busy', true);
  try {
    result.value = undefined;
    sampleSaved.value = false;
    const endpoint = props.prepareEndpoint
      ? await props.prepareEndpoint()
      : props.endpoint;
    if (!endpoint) return;
    debuggedEndpoint.value = endpoint;
    emit('sent');
    result.value = await debugIntegrationEndpointApi(
      endpoint.integration_id,
      endpoint.id,
      endpointDebugValues(endpoint.parameters, payload),
    );
  } catch (error_) {
    error.value = integrationErrorMessage(error_);
  } finally {
    busy.value = false;
    emit('busy', false);
    if (props.prepareEndpoint && result.value) {
      await nextTick();
      resultArea.value?.scrollIntoView({ block: 'nearest' });
    }
  }
}

async function saveSample() {
  const endpoint = debuggedEndpoint.value;
  const candidate = sample.value;
  if (
    !endpoint ||
    props.disabled ||
    candidate?.kind !== 'ready' ||
    busy.value ||
    saving.value ||
    sampleSaved.value
  )
    return;

  saving.value = true;
  emit('busy', true);
  error.value = '';
  try {
    const integrationId = endpoint.integration_id;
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
    const updated = await updateIntegrationEndpointApi(
      integrationId,
      endpoint.id,
      {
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
      },
    );
    sampleSaved.value = true;
    const size = (candidate.bytes / 1024).toLocaleString('zh-CN', {
      maximumFractionDigits: 3,
    });
    message.success(`已保存为样例（${size} KB）`);
    emit('sampleSaved', updated.response_sample);
  } catch (error_) {
    error.value = integrationErrorMessage(error_);
  } finally {
    saving.value = false;
    emit('busy', false);
  }
}
</script>

<template>
  <div>
    <Alert
      message="真实调用外部 API，可能产生费用。"
      type="warning"
      show-icon
      class="mb-4"
    />
    <Alert v-if="error" :message="error" type="error" show-icon class="mb-4" />
    <Form
      :disabled="disabled || busy || saving"
      layout="vertical"
      autocomplete="off"
    >
      <Form.Item
        v-for="(parameter, index) in parameters"
        :key="`${index}:${parameter.name}:${parameter.type}`"
        :label="`${parameter.name} · ${parameter.in}${parameter.required ? ' · 必填' : ''}`"
        :required="parameter.required"
      >
        <p v-if="parameter.description" class="mb-2 text-xs text-gray-500">
          {{ parameter.description }}
        </p>
        <InputNumber
          v-if="parameter.type === 'number' || parameter.type === 'integer'"
          :aria-label="parameter.name"
          :value="inputNumber(parameter)"
          :precision="parameter.type === 'integer' ? 0 : undefined"
          class="w-full"
          @change="
            (value) =>
              overrides.set(
                parameter.name,
                typeof value === 'number' ? value : undefined,
              )
          "
        />
        <div
          v-else-if="parameter.type === 'boolean'"
          class="flex items-center gap-2"
        >
          <Switch
            :aria-label="parameter.name"
            :checked="valueFor(parameter) === true"
            @change="(checked) => overrides.set(parameter.name, checked)"
          />
          <small v-if="valueFor(parameter) === undefined">未填写</small>
        </div>
        <Input
          v-else
          :aria-label="parameter.name"
          :value="inputText(parameter)"
          @change="(event) => setText(parameter.name, event)"
        />
      </Form.Item>
      <Empty v-if="parameters.length === 0" description="此端点未声明参数" />
    </Form>
    <div class="flex flex-wrap gap-2">
      <Button
        v-if="parameters.length > 0"
        :disabled="disabled || busy || saving"
        @click="resetValues"
      >
        重置为示例值
      </Button>
      <Button
        type="primary"
        :loading="busy"
        :disabled="disabled || saving"
        @click="send"
      >
        发送调试请求
      </Button>
    </div>
    <div v-if="result" ref="resultArea" class="mt-6 border-t pt-4">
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
          :disabled="
            disabled || busy || sample?.kind !== 'ready' || sampleSaved
          "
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
  </div>
</template>
