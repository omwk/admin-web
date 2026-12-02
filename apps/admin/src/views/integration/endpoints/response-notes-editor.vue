<script setup lang="ts">
import type { ResponseNoteRow } from './response-notes';

import { Button, Input, message } from 'ant-design-vue';

import { extractResponseNoteRows } from './response-notes';

const props = defineProps<{ sample: string }>();
const rows = defineModel<ResponseNoteRow[]>({ required: true });

function addNote() {
  rows.value = [...rows.value, { description: '', path: '' }];
}

function removeNote(index: number) {
  rows.value = rows.value.filter((_, position) => position !== index);
}

function extractNotes() {
  let sample: unknown;
  try {
    const text = props.sample.trim();
    sample = text ? JSON.parse(text) : undefined;
  } catch {
    message.warning('响应样例必须是合法 JSON');
    return;
  }

  const extracted = extractResponseNoteRows(sample, rows.value);
  if (extracted.length === 0) {
    message.info('没有新的顶层字段可提取');
    return;
  }
  rows.value = [...rows.value, ...extracted];
}
</script>

<template>
  <div class="mb-4">
    <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
      <strong v-if="rows.length">字段说明</strong>
      <div class="ml-auto flex flex-wrap gap-2">
        <Button size="small" @click="addNote">添加说明</Button>
        <Button size="small" @click="extractNotes">从样例提取顶层字段</Button>
      </div>
    </div>
    <template v-if="rows.length">
      <table class="w-full table-fixed text-sm" aria-label="字段说明">
        <thead>
          <tr class="border-b text-left">
            <th scope="col" class="w-[35%] px-1 py-2">路径</th>
            <th scope="col" class="px-1 py-2">说明</th>
            <th scope="col" class="w-16 px-1 py-2">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in rows" :key="index" class="border-b">
            <td class="px-1 py-2">
              <Input
                v-model:value="row.path"
                aria-label="响应字段路径"
                placeholder="例如：data.items[].title"
              />
            </td>
            <td class="px-1 py-2">
              <Input
                v-model:value="row.description"
                aria-label="响应字段说明"
                placeholder="例如：商品标题"
              />
            </td>
            <td class="px-1 py-2">
              <Button danger size="small" @click="removeNote(index)">
                删除
              </Button>
            </td>
          </tr>
        </tbody>
      </table>
      <p class="mt-2 text-xs text-gray-500">
        最多 100 条，路径和说明各最多 300 字符。字段说明只用于文档。
      </p>
    </template>
  </div>
</template>
