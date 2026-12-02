<script setup lang="ts">
import type { HeaderRow } from './headers';

import { Button, Input } from 'ant-design-vue';

import { MAX_HEADER_ROWS } from './headers';

defineProps<{ title: string }>();
const rows = defineModel<HeaderRow[]>({ required: true });
</script>

<template>
  <fieldset class="mb-5 min-w-0">
    <legend class="mb-2 text-sm font-medium">{{ title }}</legend>
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]"
    >
      <Input
        v-model:value="row.name"
        :aria-label="`请求头名称 ${index + 1}`"
        placeholder="头名"
        class="col-span-2 sm:col-span-1"
      />
      <Input
        v-model:value="row.value"
        :aria-label="`请求头值 ${index + 1}`"
        placeholder="头值"
      />
      <Button danger @click="rows.splice(index, 1)">删除</Button>
    </div>
    <Button
      size="small"
      :disabled="rows.length >= MAX_HEADER_ROWS"
      @click="rows.push({ name: '', value: '' })"
    >
      添加请求头
    </Button>
    <p class="mt-2 text-xs text-gray-500">
      需要密钥的请求头请使用接入的认证配置。
    </p>
    <slot></slot>
  </fieldset>
</template>
