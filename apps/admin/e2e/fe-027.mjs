import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  api,
  button,
  login,
  pageURL,
  redact,
  response,
  setup,
} from './fe-idn-001-support.mjs';

const output = new URL('../../../docs/evidence/fe-027/', import.meta.url);
const routePath = '/open-platform/routes';
const routesApi = '/admin/api-routes';
const marker = 'FE-027-' + randomUUID();
const routeName = 'FE-027 验收 ' + marker.slice(7, 15);
const integrationName = '遇见Api';
const endpointCode = 'jiexi';
const endpointLabel = 'jiexi · GET /api/jiexi.php';
const alternateEndpointLabel = 'kuaidi · GET /api/kuaidi.php';
const publicPath = '/open/v1/jiexi';
const conflictPath = '/open/v1/usage';
const conflictMessage = '路径 /open/v1/usage 已被路由 usage.read 使用';
const localHosts = ['127.0.0.1', 'localhost', '[::1]'];

// Gateway routes have no DELETE endpoint. Prune only this run's records in the
// local test database, using the same audit-prune cutoff as other acceptance tests.
const databaseWorker = `
  const { mode, marker, routeName, endpointCode } = JSON.parse(await Bun.stdin.text());
  const db = new Bun.SQL(process.env.CH_DB_DSN);
  try {
    const [database] = await db\`SELECT current_database() AS name\`;
    if (!/_test$/.test(database.name)) throw new Error('Expected a test database');
    const proxyCount = async (sql) => {
      const [count] = await sql\`SELECT count(*)::int AS total FROM api_route WHERE route_type = 'proxy'\`;
      return count.total;
    };
    let result = { proxyRows: await proxyCount(db) };
    if (mode === 'cleanup') {
      result = await db.begin(async (sql) => {
        const cutoff = new Date(Date.now() + 1000).toISOString();
        const routes = await sql\`DELETE FROM api_route
          WHERE route_type = 'proxy' AND code = \${endpointCode} AND name = \${routeName}
          RETURNING id, tenant_id\`;
        await sql\`SELECT set_config('commercehub.audit_prune_before', \${cutoff}, true)\`;
        let routeAudits = 0;
        for (const { id, tenant_id } of routes) {
          const audits = await sql\`DELETE FROM audit_log
            WHERE tenant_id = \${tenant_id} AND resource_type = 'api_route'
              AND resource_id = \${String(id)} AND action = 'gateway.route.save'
            RETURNING id\`;
          routeAudits += audits.length;
        }
        const loginAudits = await sql\`DELETE FROM audit_log
          WHERE action = 'identity.login' AND user_agent = \${marker} RETURNING id\`;
        const sessions = await sql\`DELETE FROM sys_refresh_token
          WHERE user_agent = \${marker} RETURNING id\`;
        return {
          proxyRows: await proxyCount(sql),
          routesRemoved: routes.length,
          auditsRemoved: routeAudits + loginAudits.length,
          sessionsRemoved: sessions.length,
        };
      });
    }
    console.log(JSON.stringify(result));
  } finally {
    await db.close();
  }
`;

function database(mode) {
  const result = spawnSync('bun', ['-e', databaseWorker], {
    encoding: 'utf8',
    input: JSON.stringify({ endpointCode, marker, mode, routeName }),
    windowsHide: true,
  });
  if (result.error) throw result.error;
  assert.equal(
    result.status,
    0,
    redact(result.stderr.replaceAll(process.env.CH_DB_DSN, '[REDACTED]')),
  );
  return JSON.parse(result.stdout);
}

async function screenshot(page, path) {
  await page.screenshot({
    path,
    animations: 'disabled',
    mask: [page.locator('input[type="password"]')],
  });
}

async function preserveFailure(page) {
  const directory = await mkdtemp(join(tmpdir(), 'fe-027-failure-'));
  const results = await Promise.allSettled([
    screenshot(page, join(directory, 'failure.png')),
    page
      .locator('body')
      .innerText({ timeout: 5000 })
      .then((content) =>
        writeFile(
          join(directory, 'page.txt'),
          redact(
            content.replaceAll(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[REDACTED]'),
          ),
        ),
      ),
  ]);
  process.stderr.write(`FE-027 failure evidence: ${directory}\n`);
  for (const result of results) {
    if (result.status === 'rejected')
      process.stderr.write(redact(result.reason.message) + '\n');
  }
}

async function shot(page, filename) {
  await screenshot(page, fileURLToPath(new URL(filename, output)));
}

async function run(page) {
  await login(page, { useForApi: true });
  const existing = await api(routesApi);
  assert.ok(
    existing.some(
      ({ method, path, route_type }) =>
        method === 'GET' && path === conflictPath && route_type === 'native',
    ),
    'Expected the built-in usage route',
  );
  assert.ok(
    existing.every(({ code }) => code !== endpointCode),
    'jiexi route already exists',
  );

  const menu = page.getByRole('menu');
  const routesMenu = menu.getByRole('menuitem', { name: '路由', exact: true });
  if (!(await routesMenu.isVisible())) {
    await menu.getByText('开放平台', { exact: true }).click();
  }
  await routesMenu.click();
  await page.waitForURL(pageURL(routePath));
  const table = page.getByTestId('gateway-route-list');
  await table.getByText('usage.read', { exact: true }).waitFor();
  await button('新建路由', page).click();
  const drawer = page.locator('.ant-drawer-content').filter({ visible: true });
  await drawer.getByText('代理上游', { exact: true }).click();

  const integrations = drawer.getByLabel('接入定义', { exact: true });
  const endpoints = drawer.getByLabel('代理端点', { exact: true });
  const dropdown = page.locator('.ant-select-dropdown:visible');
  const selectedEndpoint = endpoints.locator('.ant-select-selection-item');
  await integrations.click();
  await dropdown.getByText(integrationName, { exact: true }).click();
  await endpoints.click();
  await dropdown.getByText(endpointLabel, { exact: true }).click();

  const method = drawer.getByRole('textbox', { name: '代理方法' });
  const path = drawer.getByRole('textbox', { name: '对外路径' });
  assert.equal(await method.inputValue(), 'GET');
  assert.equal(await method.isEditable(), false);
  assert.notEqual(await method.getAttribute('readonly'), null);
  assert.equal(await path.inputValue(), publicPath);
  await drawer.getByRole('textbox', { name: '路由名称' }).fill(routeName);
  await drawer.getByRole('textbox', { name: '路由分组' }).fill('video');
  await drawer.getByLabel('路由可见性', { exact: true }).click();
  await dropdown.getByText('Private', { exact: true }).click();
  await drawer.getByLabel('路由状态', { exact: true }).click();
  await dropdown.getByText('停用', { exact: true }).click();

  const created = await response(page, routesApi, 'POST', () =>
    button('保存', drawer).click(),
  );
  assert.equal(created.status, 201, created.message);
  assert.equal(created.data.route_type, 'proxy');
  assert.equal(created.data.capability, endpointCode);
  assert.equal(created.data.code, endpointCode);
  const row = table.locator(`[data-row-key="${created.data.id}"]`);
  await row.getByText('代理', { exact: true }).waitFor();
  await row
    .getByRole('button', { name: '遇见Api / jiexi', exact: true })
    .waitFor();
  await shot(page, '05-create.png');
  process.stdout.write(
    'FE-027 #5: POST 201, readonly GET, suggested path and upstream columns verified\n',
  );

  await button('编辑', row).click();
  const routeType = drawer.getByRole('radio', { name: '代理上游' });
  await routeType.waitFor();
  assert.ok(await routeType.isChecked());
  assert.ok(await routeType.isDisabled());
  assert.ok(await drawer.getByRole('radio', { name: '内置接口' }).isDisabled());
  await selectedEndpoint.filter({ hasText: endpointLabel }).waitFor();
  assert.ok(await integrations.isEnabled());
  assert.ok(await endpoints.isEnabled());
  await endpoints.click();
  await dropdown.getByText(alternateEndpointLabel, { exact: true }).click();
  await selectedEndpoint.filter({ hasText: alternateEndpointLabel }).waitFor();
  await endpoints.click();
  await dropdown.getByText(endpointLabel, { exact: true }).click();
  await selectedEndpoint.filter({ hasText: endpointLabel }).waitFor();
  await shot(page, '06-edit.png');
  process.stdout.write(
    'FE-027 #6: both type radios disabled, upstream endpoint changed and restored in the form\n',
  );

  await path.fill(conflictPath);
  const conflict = await response(
    page,
    `${routesApi}/${created.data.id}`,
    'PUT',
    () => button('保存', drawer).click(),
  );
  assert.equal(conflict.status, 409, conflict.message);
  assert.equal(conflict.code, 10_004);
  assert.equal(conflict.message, conflictMessage);
  await drawer
    .getByText(conflict.message, { exact: true })
    .waitFor({ timeout: 5000 });
  await shot(page, '08-conflict.png');
  assert.equal(
    (await api(routesApi)).find(({ id }) => id === created.data.id)?.path,
    publicPath,
  );
  process.stdout.write(`FE-027 #8: PUT 409/10004, ${conflict.message}\n`);
}

assert.ok(process.env.CH_DB_DSN, 'Set CH_DB_DSN to the local test database');
for (const url of [
  process.env.CH_DB_DSN,
  process.env.FE_IDN_BACKEND || 'http://127.0.0.1:18080',
  pageURL(routePath),
]) {
  assert.ok(
    localHosts.includes(new URL(url).hostname),
    'FE-027 requires loopback services',
  );
}
assert.equal(
  database('baseline').proxyRows,
  0,
  'Expected no pre-existing proxy routes',
);

const browser = await setup({ apiLogin: false, outputDirectory: output });
let authenticated = false;
try {
  const page = await browser.newPage({
    userAgent: marker,
    viewport: { width: 1680, height: 1050 },
  });
  page.setDefaultTimeout(10_000);
  // Detect a successful login even if the subsequent page navigation fails.
  page.on('response', (item) => {
    if (
      new URL(item.url()).pathname === '/api/v1/auth/login' &&
      item.status() === 200
    )
      authenticated = true;
  });
  try {
    await run(page);
  } catch (error) {
    await preserveFailure(page);
    throw new Error(redact(error.message));
  }
} finally {
  try {
    if (authenticated) await api('/auth/logout', 'POST');
  } finally {
    try {
      const cleanup = database('cleanup');
      process.stdout.write(`FE-027 cleanup: ${JSON.stringify(cleanup)}\n`);
      assert.equal(cleanup.proxyRows, 0, 'Proxy routes remain in api_route');
    } finally {
      await browser.close();
    }
  }
}
