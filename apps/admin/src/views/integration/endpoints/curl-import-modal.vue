<script setup lang="ts">
import type { CurlImport } from './curl-import';

import { computed, ref, watch } from 'vue';

import { Alert, Checkbox, Input, Modal } from 'ant-design-vue';

import { parseCurl } from './curl-import';

const props = defineProps<{ baseUrl: string; open: boolean }>();
const emit = defineEmits<{
  apply: [preview: CurlImport, updateBaseUrl: boolean];
  close: [];
}>();
const command = ref('');
const updateBaseUrl = ref(false);
const parsed = computed(() => {
  try {
    return { preview: parseCurl(command.value) };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : '无法解析 curl 命令',
    };
  }
});
const originDiffers = computed(() =>
  Boolean(
    parsed.value.preview &&
    parsed.value.preview.origin !== props.baseUrl.replace(/\/+$/, ''),
  ),
);

watch(
  () => props.open,
  () => {
    command.value = '';
  },
);
watch(command, () => {
  updateBaseUrl.value = false;
});

function apply() {
  const { preview } = parsed.value;
  if (preview)
    emit('apply', preview, originDiffers.value && updateBaseUrl.value);
}
</script>

<template>
  <Modal
    :open="open"
    title="从 curl 导入"
    :width="680"
    ok-text="应用到表单"
    cancel-text="取消"
    :ok-button-props="{ disabled: !parsed.preview }"
    :mask-closable="false"
    @cancel="emit('close')"
    @ok="apply"
  >
    <label for="integration-curl-command" class="mb-2 block">
      粘贴 curl 命令（支持多行续行）
    </label>
    <Input.TextArea
      id="integration-curl-command"
      v-model:value="command"
      autocomplete="off"
      :spellcheck="false"
      :rows="4"
    />
    <Alert
      v-if="parsed.error"
      :message="parsed.error"
      :type="command.trim() ? 'error' : 'info'"
      show-icon
      class="mt-3"
    />
    <section
      v-if="parsed.preview"
      aria-label="解析预览"
      class="mt-4 max-h-[45vh] space-y-3 overflow-auto"
    >
      <h3 class="font-medium">解析预览</h3>
      <p class="break-all">
        <strong>{{ parsed.preview.method }}</strong>
        <code>{{ parsed.preview.path }}</code>
      </p>
      <div v-if="originDiffers" class="rounded border border-amber-400 p-3">
        <p>基础地址与接入定义不同</p>
        <p class="break-all">
          当前 <code>{{ baseUrl }}</code>
        </p>
        <p class="break-all">
          curl <code>{{ parsed.preview.origin }}</code>
        </p>
        <Checkbox v-model:checked="updateBaseUrl">
          同时更新接入基础地址
        </Checkbox>
      </div>
      <ul
        v-if="parsed.preview.warnings.length"
        class="list-disc space-y-1 pl-5 text-amber-700 dark:text-amber-400"
      >
        <li v-for="warning in parsed.preview.warnings" :key="warning">
          {{ warning }}
        </li>
      </ul>
      <div v-if="parsed.preview.parameters.length">
        <h4 class="mb-1 font-medium">查询参数</h4>
        <ul class="space-y-1">
          <li
            v-for="parameter in parsed.preview.parameters"
            :key="parameter.name"
            class="break-all"
          >
            <code>{{ parameter.name }} = {{ parameter.example }}</code>
            <span class="ml-2 text-gray-500">{{ parameter.type }} · 选填</span>
          </li>
        </ul>
      </div>
      <div v-if="parsed.preview.headers.length">
        <h4 class="mb-1 font-medium">请求头</h4>
        <ul class="space-y-1">
          <li
            v-for="{ name, value } in parsed.preview.headers"
            :key="name"
            class="break-all"
          >
            <code>{{ name }}: {{ value }}</code>
          </li>
        </ul>
      </div>
      <div v-if="parsed.preview.bodyTemplate !== undefined">
        <h4 class="mb-1 font-medium">Body 模板（JSON）</h4>
        <pre class="whitespace-pre-wrap break-all rounded border p-2">{{
          parsed.preview.bodyTemplate
        }}</pre>
      </div>
    </section>
  </Modal>
</template>
