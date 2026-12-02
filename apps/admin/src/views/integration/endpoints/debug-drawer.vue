<script setup lang="ts">
import type {
  IntegrationEndpoint,
  IntegrationHeaders,
} from '#/api/model/integration';

import { ref } from 'vue';

import { Drawer } from 'ant-design-vue';

import DebugPanel from './debug-panel.vue';

defineProps<{
  canManage: boolean;
  endpoint?: IntegrationEndpoint;
  integrationHeaders?: IntegrationHeaders;
  open: boolean;
}>();
const emit = defineEmits<{ close: []; sampleSaved: [] }>();
const busy = ref(false);
</script>

<template>
  <Drawer
    :open="open"
    :title="endpoint ? `调试 · ${endpoint.code}` : '调试端点'"
    :width="720"
    :closable="!busy"
    :keyboard="!busy"
    :mask-closable="false"
    @close="emit('close')"
  >
    <DebugPanel
      v-if="open && endpoint"
      :key="endpoint.id"
      :can-manage="canManage"
      :endpoint="endpoint"
      :integration-headers="integrationHeaders"
      :method="endpoint.method"
      :parameters="endpoint.parameters"
      :path="endpoint.path"
      @busy="busy = $event"
      @sample-saved="emit('sampleSaved')"
    />
  </Drawer>
</template>
