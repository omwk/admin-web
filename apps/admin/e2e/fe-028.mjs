import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  api,
  button,
  login,
  origin,
  pageURL,
  redact,
  setup,
} from './fe-idn-001-support.mjs';

const output = new URL('../../../docs/evidence/fe-028/', import.meta.url);
const marker = 'fe028-' + randomUUID().slice(0, 13);
const integrationName = '本地回显上游 ' + marker;
const routesPath = '/admin/api-routes';
const clientsPath = '/admin/api-clients';
const integrationsPath = '/admin/integrations';
const orderPath = '/open/v1/orders/:id/status';
const orderId = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const flags = { count: 0, dry_run: false, label: '001' };
const upstreamRequests = [];

function verifyDatabase(mode) {
  const worker = `
    const { integrationName, marker, mode } = JSON.parse(await Bun.stdin.text());
    const db = new Bun.SQL(process.env.CH_DB_DSN);
    try {
      const [database] = await db\`SELECT current_database() AS name\`;
      if (!database.name.endsWith('_test')) throw new Error('Expected a local test database');
      if (mode === 'cleanup') {
        const result = await db.begin(async (sql) => {
          await sql\`SELECT set_config('commercehub.audit_prune_before', now()::text, true)\`;
          const counts = { clients: 0, routes: 0, integrations: 0, endpoints: 0, audits: 0, sessions: 0, callRows: 0 };
          for (const { id, tenant_id } of await sql\`SELECT id, tenant_id FROM api_client WHERE name = \${marker}\`) {
            const grants = await sql\`DELETE FROM api_client_route WHERE tenant_id = \${tenant_id} AND client_id = \${id} RETURNING route_id\`;
            for (const { route_id } of grants) {
              counts.audits += (await sql\`DELETE FROM audit_log WHERE tenant_id = \${tenant_id}
                AND resource_type = 'api_client_route' AND resource_id = \${id + ':' + route_id} RETURNING id\`).length;
            }
            await sql\`DELETE FROM api_client_secret WHERE tenant_id = \${tenant_id} AND client_id = \${id}\`;
            await sql\`DELETE FROM api_quota WHERE tenant_id = \${tenant_id} AND client_id = \${id}\`;
            const metered = await sql\`DELETE FROM api_call_meter WHERE tenant_id = \${tenant_id} AND client_id = \${id} RETURNING call_id\`;
            if (metered.length) counts.metered = metered.length;
            counts.callRows += (await sql\`DELETE FROM api_call_log WHERE tenant_id = \${tenant_id} AND client_id = \${id} RETURNING id\`).length;
            counts.callRows += (await sql\`DELETE FROM api_call WHERE tenant_id = \${tenant_id} AND client_id = \${id} RETURNING call_id\`).length;
            counts.audits += (await sql\`DELETE FROM audit_log WHERE tenant_id = \${tenant_id}
              AND resource_type = 'api_client' AND resource_id = \${String(id)} RETURNING id\`).length;
            counts.clients += (await sql\`DELETE FROM api_client WHERE id = \${id} RETURNING id\`).length;
          }
          const names = [marker + ' GET', marker + ' POST', marker + ' order'];
          const routes = await sql\`DELETE FROM api_route WHERE name IN \${sql(names)} RETURNING id, tenant_id\`;
          counts.routes = routes.length;
          for (const { id, tenant_id } of routes) {
            counts.audits += (await sql\`DELETE FROM audit_log WHERE tenant_id = \${tenant_id}
              AND resource_type = 'api_route' AND resource_id = \${String(id)} AND action = 'gateway.route.save' RETURNING id\`).length;
          }
          for (const { id, tenant_id } of await sql\`SELECT id, tenant_id FROM integration WHERE name = \${integrationName}\`) {
            counts.callRows += (await sql\`DELETE FROM integration_call_log WHERE tenant_id = \${tenant_id} AND integration_id = \${id} RETURNING id\`).length;
            const endpoints = await sql\`DELETE FROM integration_endpoint WHERE integration_id = \${id} RETURNING id\`;
            counts.endpoints += endpoints.length;
            for (const endpoint of endpoints) {
              counts.audits += (await sql\`DELETE FROM audit_log WHERE tenant_id = \${tenant_id}
                AND resource_type = 'integration' AND resource_id = \${String(endpoint.id)}
                AND action LIKE 'integration.endpoint.%' RETURNING id\`).length;
            }
            counts.audits += (await sql\`DELETE FROM audit_log WHERE tenant_id = \${tenant_id}
              AND resource_type = 'integration' AND resource_id = \${String(id)}
              AND action = 'integration.create' RETURNING id\`).length;
            counts.integrations += (await sql\`DELETE FROM integration WHERE id = \${id} RETURNING id\`).length;
          }
          counts.audits += (await sql\`DELETE FROM audit_log WHERE action = 'identity.login' AND user_agent = \${marker} RETURNING id\`).length;
          counts.sessions = (await sql\`DELETE FROM sys_refresh_token WHERE user_agent = \${marker} RETURNING id\`).length;
          return counts;
        });
        console.log(JSON.stringify(result));
      }
    } finally {
      await db.close();
    }
  `;
  const run = spawnSync('bun', ['-e', worker], {
    encoding: 'utf8',
    input: JSON.stringify({ integrationName, marker, mode }),
    windowsHide: true,
  });
  if (run.error) throw run.error;
  assert.equal(
    run.status,
    0,
    redact(run.stderr.replaceAll(process.env.CH_DB_DSN, '[REDACTED]')),
  );
  return run.stdout ? JSON.parse(run.stdout) : undefined;
}

const upstream = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = chunks.length
    ? JSON.parse(Buffer.concat(chunks).toString())
    : null;
  const query = Object.fromEntries(url.searchParams);
  response.setHeader('Content-Type', 'application/json');
  if (query.page === 'fail') response.statusCode = 503;
  upstreamRequests.push({ body, query, status: response.statusCode });
  response.end(
    JSON.stringify({
      body,
      echo: query,
      upstream: 'FE-028 local echo',
      ...(query.page === 'large' ? { large: 'z'.repeat(300_000) } : {}),
    }),
  );
});

async function fixtures() {
  const { user } = await api('/auth/me');
  const { client } = await api(clientsPath, 'POST', {
    ip_whitelist: [],
    name: marker,
    owner_user_id: user.id,
  });
  const current = await api(routesPath);
  const createRoute = (fields) =>
    api(routesPath, 'POST', {
      billing_mode: 'free',
      currency: 'CNY',
      price_cents: 0,
      status: 'enabled',
      units_per_call: 1,
      visibility: 'public',
      ...fields,
    });
  const order =
    current.find(
      ({ path, status, visibility }) =>
        path === orderPath && status === 'enabled' && visibility === 'public',
    ) ??
    (await createRoute({
      capability: 'order.status',
      code: 'order.status',
      method: 'GET',
      name: marker + ' order',
      path: orderPath,
      route_group: 'orders',
      route_type: 'native',
    }));
  const integration = await api(integrationsPath, 'POST', {
    auth_type: 'none',
    base_url: 'http://127.0.0.1:' + upstream.address().port,
    name: integrationName,
    qps_limit: 0,
    retry_max: 0,
    status: 'active',
    timeout_ms: 5000,
  });
  async function proxy(method, parameters) {
    const code = marker + '-' + method.toLowerCase();
    const endpoint = await api(
      integrationsPath + '/' + integration.id + '/endpoints',
      'POST',
      {
        code,
        ...(method === 'POST'
          ? {
              body_template: {
                count: '{{count}}',
                dry_run: '{{dry_run}}',
                label: '{{label}}',
              },
            }
          : {}),
        method,
        name: code,
        pagination_mode: 'none',
        parameters,
        path: '/echo',
        status: 'active',
      },
    );
    return createRoute({
      capability: code,
      code,
      endpoint_id: endpoint.id,
      integration_id: integration.id,
      method,
      name: marker + ' ' + method,
      path: '/open/v1/' + code,
      route_group: 'fe028',
      route_type: 'proxy',
    });
  }
  const get = await proxy('GET', [
    {
      description: '当前页，必填',
      example: '1',
      in: 'query',
      name: 'page',
      required: true,
      type: 'string',
    },
    {
      description: '每页条数',
      example: '20',
      in: 'query',
      name: 'limit',
      required: false,
      type: 'integer',
    },
  ]);
  const post = await proxy('POST', [
    {
      example: '0',
      in: 'body',
      name: 'count',
      required: true,
      type: 'integer',
    },
    {
      example: 'false',
      in: 'body',
      name: 'dry_run',
      required: true,
      type: 'boolean',
    },
    {
      example: '001',
      in: 'body',
      name: 'label',
      required: true,
      type: 'string',
    },
  ]);
  for (const route of [order, get, post]) {
    await api(clientsPath + '/' + client.id + '/routes', 'POST', {
      quota_daily: 0,
      quota_monthly: 0,
      route_id: route.id,
      status: 'active',
    });
  }
  return { client, get, order, post };
}

async function accept(page) {
  await login(page, { useForApi: true });
  const { client, get, order, post } = await fixtures();
  const tryPath = '/api/v1' + clientsPath + '/' + client.id + '/try';
  const isTrial = (request) =>
    request.method() === 'POST' && new URL(request.url()).pathname === tryPath;
  let trialCount = 0;
  page.on('request', (request) => {
    if (isTrial(request)) trialCount++;
  });

  const menu = page.getByRole('menu');
  const clients = menu.getByRole('menuitem', {
    name: 'API 客户端',
    exact: true,
  });
  if (!(await clients.isVisible())) {
    await menu.getByText('开放平台', { exact: true }).click();
  }
  await clients.click();
  await page.waitForURL(pageURL('/open-platform/clients'));
  const row = page
    .getByTestId('gateway-client-list')
    .locator('[data-row-key="' + client.id + '"]');
  await button('试调', row).click();
  const drawer = page.locator('.ant-drawer-content').filter({ visible: true });
  const routeInfo = drawer.getByRole('region', { name: '路由信息' });
  const result = drawer.getByTestId('gateway-try-result');
  const send = button('发送试调', drawer);
  const resend = button('重发', drawer);
  const pageValue = drawer.getByRole('textbox', {
    name: 'Query 值 page',
    exact: true,
  });
  const shot = (name, region = drawer) =>
    region.screenshot({
      animations: 'disabled',
      path: fileURLToPath(new URL(name + '.png', output)),
    });
  async function select(route) {
    await drawer.getByLabel('试调路由').click();
    await page
      .locator('.ant-select-dropdown:visible')
      .getByText(route.method + ' ' + route.path + ' · ' + route.name, {
        exact: true,
      })
      .click();
  }
  async function trial(action, expected, status) {
    const pending = page.waitForResponse((response) =>
      isTrial(response.request()),
    );
    await action.click();
    const response = await pending;
    assert.deepEqual(response.request().postDataJSON(), expected);
    assert.equal(response.status(), 200);
    const outcome = (await response.json()).data;
    assert.equal(
      outcome.status_code,
      status,
      JSON.stringify(outcome.response).slice(0, 320),
    );
    await result.getByText(String(status), { exact: true }).waitFor();
    return outcome;
  }
  async function verifyCopy(name, expected) {
    await button(name, drawer).click();
    const contents = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(contents.replaceAll('\r\n', '\n'), expected);
  }

  await select(order);
  await routeInfo.getByText('内置', { exact: true }).waitFor();
  await routeInfo.getByText(orderPath, { exact: true }).waitFor();
  await shot('01-builtin', routeInfo);
  await send.click();
  await drawer.getByText('请填写路径参数：id', { exact: true }).waitFor();
  assert.equal(trialCount, 0);
  await drawer.getByRole('textbox', { name: 'id', exact: true }).fill(orderId);
  const resolvedPath = orderPath.replace(':id', orderId);
  await trial(send, { path: resolvedPath, route_id: order.id }, 404);
  console.log(
    '#2 路径参数未填时阻止发送。填入后请求使用替换后的路径，网关返回未授权订单的 404。',
  );

  const add = button('添加参数', drawer);
  await add.click();
  await add.click();
  await drawer
    .getByRole('textbox', { name: 'Query 名称 1', exact: true })
    .fill('mode');
  const mode = drawer.getByRole('textbox', { name: 'Query 值 mode' });
  await mode.fill('draft');
  await mode.fill('final');
  await button('删除', drawer).last().click();
  assert.equal(
    await drawer.getByPlaceholder('名称', { exact: true }).count(),
    1,
  );
  const custom = await trial(
    send,
    { path: resolvedPath, query: { mode: 'final' }, route_id: order.id },
    400,
  );
  console.log(
    '#5 Query 新增、改值、删除后实际请求为 mode=final，订单状态接口按契约返回 400。',
  );
  await result
    .locator('.ant-tag-orange')
    .getByText('400', { exact: true })
    .waitFor();
  await page
    .getByText('登录成功', { exact: true })
    .waitFor({ state: 'hidden' });
  await shot('08-result-4xx');
  await verifyCopy('复制 error_code', String(custom.error_code));

  await drawer.getByRole('textbox', { name: 'id', exact: true }).fill('a?b');
  const rejected = page.waitForResponse((response) =>
    isTrial(response.request()),
  );
  await send.click();
  const response = await rejected;
  assert.equal(response.status(), 400);
  assert.equal(
    response.request().postDataJSON().path,
    orderPath.replace(':id', 'a%3Fb'),
  );
  const failure = await response.json();
  assert.ok(failure.trace_id);
  await drawer
    .getByText(failure.message + '（Trace ID：' + failure.trace_id + '）', {
      exact: true,
    })
    .waitFor();
  await page.getByText('已复制', { exact: true }).waitFor({ state: 'hidden' });

  await select(get);
  await routeInfo
    .getByText('代理上游 · ' + integrationName + ' / ' + get.code)
    .waitFor();
  await routeInfo.getByText('代理', { exact: true }).waitFor();
  await pageValue.waitFor();
  await shot('01-proxy', routeInfo);
  assert.equal(await pageValue.inputValue(), '1');
  assert.equal(
    await drawer.getByRole('textbox', { name: 'Query 值 limit' }).inputValue(),
    '20',
  );
  assert.equal(
    await drawer.getByRole('textbox', { name: 'Query 名称 1' }).isEditable(),
    false,
  );
  assert.equal(await pageValue.getAttribute('aria-required'), 'true');
  await drawer.getByText('当前页，必填', { exact: true }).waitFor();
  await drawer.getByText('*', { exact: true }).waitFor();
  assert.equal(await drawer.getByLabel('Body JSON').count(), 0);
  await shot('03-proxy-query');
  console.log(
    '#1/#3/#4 代理/内置信息、只读参数名称、Query 样例、说明与必填标记已验证。',
  );
  const beforeRequired = trialCount;
  await pageValue.fill(' ');
  await send.click();
  await drawer
    .getByText('请填写必填 Query 参数：page', { exact: true })
    .waitFor();
  assert.equal(trialCount, beforeRequired);
  await pageValue.fill('1');

  const getRequest = (page) => ({
    path: get.path,
    query: { limit: '20', page },
    route_id: get.id,
  });
  const success = await trial(send, getRequest('1'), 200);
  assert.deepEqual(success.response.echo, { limit: '20', page: '1' });
  assert.deepEqual(upstreamRequests.at(-1).query, { limit: '20', page: '1' });
  const pretty = JSON.stringify(success.response, null, 2);
  assert.equal(await result.locator('pre').textContent(), pretty);
  await result
    .locator('.ant-tag-green')
    .getByText('200', { exact: true })
    .waitFor();
  await result.getByText('不计费', { exact: true }).waitFor();
  await shot('08-result-200');
  await verifyCopy('复制响应', pretty);
  await verifyCopy('复制 call_id', success.call_id);
  await page
    .getByText('已复制', { exact: true })
    .first()
    .waitFor({ state: 'hidden' });

  await pageValue.fill('2');
  const repeated = await trial(resend, getRequest('2'), 200);
  assert.notEqual(repeated.call_id, success.call_id);
  assert.equal(repeated.response.echo.page, '2');
  assert.equal(upstreamRequests.at(-1).query.page, '2');
  console.log('#9 重发使用修改后的 page=2，上游收到新值且 call_id 更新。');

  await pageValue.fill('fail');
  const fail = await trial(resend, getRequest('fail'), 502);
  assert.equal(fail.error_code, 80_201);
  assert.equal(fail.response.data.upstream_status, 503);
  assert.equal(upstreamRequests.at(-1).status, 503);
  await result
    .locator('.ant-tag-red')
    .getByText('502', { exact: true })
    .waitFor();
  await shot('08-result-5xx');
  console.log(
    '#8 实际响应 200/400/502 分别显示绿/橙/红，复制内容与响应、call_id 和 error_code 一致。',
  );

  await pageValue.fill('large');
  const truncated = await trial(resend, getRequest('large'), 200);
  assert.equal(truncated.truncated, true);
  assert.equal(Buffer.byteLength(truncated.response), 256 * 1024);
  await result
    .getByText('响应体过长，已由服务端截断。', { exact: true })
    .waitFor();
  console.log(
    '#10 上游返回 300000 字符，试调响应截断至 262144 字节并显示提示。',
  );

  await select(post);
  const editor = drawer.getByLabel('Body JSON', { exact: true });
  const format = button('格式化', drawer);
  await editor.waitFor();
  assert.deepEqual(JSON.parse(await editor.inputValue()), flags);
  console.log(
    '#7 代理 POST Body 按声明生成 count=0、dry_run=false、label="001"。',
  );
  const beforeInvalidJson = trialCount;
  await editor.fill('{\n  "count" 0\n}');
  await drawer.getByText(/Body 必须是有效 JSON.*第 2 行/).waitFor();
  assert.equal(await send.isDisabled(), true);
  assert.equal(await format.isDisabled(), true);
  assert.equal(trialCount, beforeInvalidJson);
  await editor.fill(JSON.stringify(flags));
  await format.click();
  assert.equal(await editor.inputValue(), JSON.stringify(flags, null, 2));
  await trial(send, { body: flags, path: post.path, route_id: post.id }, 200);
  assert.deepEqual(upstreamRequests.at(-1).body, flags);
  console.log(
    '#6 无效 JSON 提示第 2 行并禁发，格式化后的 JSON 已原样到达上游。',
  );
}

for (const url of [
  process.env.CH_DB_DSN,
  process.env.FE_IDN_BACKEND || 'http://127.0.0.1:18080',
  origin,
]) {
  assert.ok(
    url && new URL(url).hostname === '127.0.0.1',
    'FE-028 uses loopback services and CH_DB_DSN',
  );
}
assert.equal(origin, 'http://127.0.0.1:5668');
verifyDatabase('check');

const browser = await setup({ apiLogin: false, outputDirectory: output });
let authenticated = false;
try {
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const context = await browser.newContext({
    userAgent: marker,
    viewport: { width: 1440, height: 1050 },
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on('response', (item) => {
    if (
      new URL(item.url()).pathname === '/api/v1/auth/login' &&
      item.status() === 200
    )
      authenticated = true;
  });
  await accept(page);
} finally {
  try {
    if (authenticated) await api('/auth/logout', 'POST');
  } finally {
    try {
      const cleanup = verifyDatabase('cleanup');
      console.log('FE-028 cleanup ' + JSON.stringify(cleanup));
      assert.equal(
        cleanup.metered,
        undefined,
        'Trial calls must not produce meter records',
      );
    } finally {
      await browser.close();
      await new Promise((resolve) => upstream.close(resolve));
    }
  }
}
