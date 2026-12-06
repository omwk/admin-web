<script lang="ts" setup>
import type { PortalMeta } from '#/api/model/portal';

import { onMounted, ref } from 'vue';

import { Alert, Button, Card, Empty, Typography } from 'ant-design-vue';

import { getPortalMetaApi } from '#/api/core/portal';
import { gatewayErrorMessage } from '#/views/open-platform/shared/gateway-error';

defineOptions({ name: 'PortalDocs' });
const meta = ref<PortalMeta>();
const loading = ref(false);
const error = ref('');
const sample = `curl -X GET "BASE_URL_PLACEHOLDER/open/v1/example" \\
  -H "X-App-Id: <APP_ID>" \\
  -H "X-Timestamp: <TIMESTAMP>" \\
  -H "X-Nonce: <NONCE>" \\
  -H "X-Signature: <SIGNATURE_V2>"`;

async function load() {
  loading.value = true;
  error.value = '';
  try {
    meta.value = await getPortalMetaApi();
  } catch (error_) {
    meta.value = undefined;
    error.value = gatewayErrorMessage(error_);
  } finally {
    loading.value = false;
  }
}

async function copyBaseUrl() {
  if (!meta.value) return;
  try {
    await navigator.clipboard.writeText(meta.value.public_base_url);
  } catch (error_) {
    error.value = gatewayErrorMessage(error_);
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-6" data-testid="portal-docs">
    <div>
      <h1 class="text-2xl font-semibold">接入文档</h1>
      <p class="mt-1 text-sm text-muted-foreground">
        通过 API 网关安全调用已授权接口。
      </p>
    </div>
    <Alert v-if="error" :message="error" type="error" show-icon>
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>
    <Card title="接入地址">
      <Empty
        v-if="!meta && !loading && !error"
        description="暂时没有可用的接入地址"
      />
      <div v-else class="flex flex-wrap items-center justify-between gap-3">
        <span class="break-all font-mono" data-testid="portal-base-url">
          {{ loading ? '正在加载…' : meta?.public_base_url }}
        </span>
        <Button :disabled="!meta" @click="copyBaseUrl">复制地址</Button>
      </div>
    </Card>
    <Card title="请求鉴权">
      <p class="mb-3 text-sm leading-6">
        请求需要携带 AppID、Timestamp、Nonce 和 v{{
          meta?.signature_version ?? '2'
        }}
        Signature。请使用个人 Key 对应的密钥在服务端生成签名，并妥善保管密钥。
      </p>
      <Typography.Paragraph copyable>
        <pre class="whitespace-pre-wrap text-sm">{{
          sample.replaceAll(
            'BASE_URL_PLACEHOLDER',
            meta?.public_base_url ?? 'BASE_URL',
          )
        }}</pre>
      </Typography.Paragraph>
    </Card>
    <Card title="用量统计">
      <p class="text-sm leading-6">
        <code>/open/v1/usage</code> 等元接口不计入调用明细，也不计费。
      </p>
    </Card>
  </div>
</template>
