import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

// eslint-disable-next-line n/no-extraneous-import -- Shared workspace test tooling.
import { chromium } from 'playwright';

const origin = process.env.FE034_ORIGIN || 'http://127.0.0.1:5668';
const tenant = process.env.FE034_TENANT || 'default';
const adminPassword = process.env.FE_IDN_ADMIN_PASSWORD;
const portalAccount = process.env.FE034_PORTAL_ACCOUNT;
const portalPassword = process.env.FE034_PORTAL_PASSWORD;
const evidence = new URL('../../../docs/evidence/fe-034/', import.meta.url);

assert.ok(adminPassword, 'FE_IDN_ADMIN_PASSWORD is required');
assert.ok(portalAccount, 'FE034_PORTAL_ACCOUNT is required');
assert.ok(portalPassword, 'FE034_PORTAL_PASSWORD is required');

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function verifyLanding({ account, password, path, verifyPage }) {
  const page = await browser.newPage({
    locale: 'zh-CN',
    userAgent: process.env.FE034_USER_AGENT,
    viewport: { height: 960, width: 1440 },
  });
  let accessToken;
  try {
    await page.goto(new URL('/auth/login', origin).href);
    await page.getByLabel('企业代码', { exact: true }).fill(tenant);
    await page.getByLabel('账号', { exact: true }).fill(account);
    await page.getByPlaceholder('密码', { exact: true }).fill(password);

    const [login] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/api/v1/auth/login' &&
          response.request().method() === 'POST',
      ),
      page.getByRole('button', { exact: true, name: 'login' }).click(),
    ]);
    assert.equal(login.status(), 200, 'Browser login must succeed');
    accessToken = (await login.json()).data.access_token;
    assert.ok(accessToken, 'Login must return an access token');

    await page.waitForURL((url) => url.pathname === path);
    await verifyPage(page, accessToken);
  } finally {
    try {
      if (accessToken) {
        const logout = await page.request.post(
          new URL('/api/v1/auth/logout', origin).href,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          },
        );
        assert.equal(logout.status(), 204, 'Test session must be revoked');
      }
    } finally {
      await page.close();
    }
  }
}

try {
  await verifyLanding({
    account: 'admin',
    password: adminPassword,
    path: '/home',
    async verifyPage(page) {
      await page.getByTestId('home-welcome').waitFor();
      const sidebar = page.locator('[data-layout-region="sidebar"]');
      const billing = sidebar.getByText('计费管理', { exact: true });
      await billing.waitFor();
      await billing.scrollIntoViewIfNeeded();
      await mkdir(evidence, { recursive: true });
      await page.screenshot({
        animations: 'disabled',
        path: fileURLToPath(new URL('01-admin-home.png', evidence)),
      });
    },
  });
  console.log('PASS admin: /home，侧栏显示「计费管理」');

  await verifyLanding({
    account: portalAccount,
    password: portalPassword,
    path: '/portal/overview',
    async verifyPage(page, accessToken) {
      await page.getByTestId('portal-overview').waitFor();
      const menus = await page.request.get(
        new URL('/api/v1/auth/menus', origin).href,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      assert.equal(menus.status(), 200, 'Menu request must succeed');
      assert.equal(
        (await menus.json()).data.menus.length,
        0,
        'Ordinary user must have no backend menus',
      );
    },
  });
  console.log('PASS ordinary user: /portal/overview，后台菜单数为 0');
} finally {
  await browser.close();
}
