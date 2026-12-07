<script lang="ts" setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useUserStore } from '@vben/stores';

import { Avatar, Dropdown, Menu } from 'ant-design-vue';

import { useAuthStore } from '#/store';

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const authStore = useAuthStore();
const activePath = computed(() => route.path);
const avatarText = computed(
  () =>
    userStore.userInfo?.realName?.slice(0, 1) ||
    userStore.userInfo?.username?.slice(0, 1) ||
    '用',
);
const navigation = [
  { label: '概览', path: '/portal/overview' },
  { label: '我的 Key', path: '/portal/keys' },
  { label: '用量', path: '/portal/usage' },
  { label: '钱包', path: '/portal/wallet' },
  { label: '文档', path: '/portal/docs' },
];

async function handleAccountMenu({ key }: { key?: number | string }) {
  if (key === 'profile') await router.push('/portal/profile');
  if (key === 'logout') await authStore.logout();
}
</script>

<template>
  <div class="min-h-screen bg-muted/30">
    <header class="border-b bg-background">
      <div
        class="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6"
      >
        <div class="flex min-w-0 items-center gap-8">
          <RouterLink
            to="/portal/overview"
            class="shrink-0 text-lg font-semibold text-foreground"
          >
            用户中心
          </RouterLink>
          <nav class="flex items-center gap-1 overflow-x-auto">
            <RouterLink
              v-for="item in navigation"
              :key="item.path"
              :to="item.path"
              class="whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors hover:bg-muted"
              :class="
                activePath === item.path
                  ? 'bg-muted font-medium text-foreground'
                  : 'text-muted-foreground'
              "
              :aria-current="activePath === item.path ? 'page' : undefined"
            >
              {{ item.label }}
            </RouterLink>
          </nav>
        </div>
        <Dropdown trigger="click">
          <button
            type="button"
            class="flex shrink-0 items-center gap-2 rounded-full p-1 pr-2 hover:bg-muted"
            aria-label="用户菜单"
          >
            <Avatar size="small">{{ avatarText }}</Avatar>
            <span class="hidden max-w-32 truncate text-sm sm:block">
              {{ userStore.userInfo?.realName || userStore.userInfo?.username }}
            </span>
          </button>
          <template #overlay>
            <Menu @click="handleAccountMenu">
              <Menu.Item key="profile">个人资料</Menu.Item>
              <Menu.Item key="logout">退出</Menu.Item>
            </Menu>
          </template>
        </Dropdown>
      </div>
    </header>
    <main class="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <RouterView />
    </main>
  </div>
</template>
