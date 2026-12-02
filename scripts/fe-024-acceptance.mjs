import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

const origin = process.env.FE024_FRONTEND || 'http://127.0.0.1:5174';
const backend = process.env.FE024_BACKEND || 'http://127.0.0.1:18084';
const password = process.env.FE024_TEST_PASSWORD;
assert.ok(password, 'Set FE024_TEST_PASSWORD for the isolated seeded API');
const output = new URL('../docs/evidence/fe-024/', import.meta.url);
await mkdir(output, { recursive: true });
const echoHeaders = [];
const echo = createServer((request, response) => {
  echoHeaders.push({
    accept: request.headers.accept,
    contentType: request.headers['content-type'],
  });
  request.resume();
  response.setHeader('content-type', 'application/json');
  response.end('{"ok":true}');
});
echo.listen(0, '127.0.0.1');
await once(echo, 'listening');
const baseUrl = `http://127.0.0.1:${echo.address().port}`;
const browser = await chromium.launch({ channel: 'msedge' });
const context = await browser.newContext({
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  viewport: { height: 1100, width: 1440 },
});
const page = await context.newPage();
const report = {};
const requests = [];
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.name));
page.on('request', (request) => {
  if (['fetch', 'xhr'].includes(request.resourceType()))
    requests.push(new URL(request.url()).pathname);
});
await page.route('**/api/v1/**', async (route) => {
  const url = new URL(route.request().url());
  const response = await route.fetch({
    url: backend + url.pathname + url.search,
  });
  await route.fulfill({ response });
});
const button = (parent, name) =>
  parent.getByRole('button', {
    name: new RegExp(`^${[...name].join(String.raw`\s*`)}$`),
  });
const drawer = (name) =>
  page.locator('.ant-drawer-content').filter({
    has: page.locator('.ant-drawer-title').getByText(name, { exact: true }),
  });
const modal = page.getByRole('dialog', { name: '从 curl 导入', exact: true });
const curlInput = modal.locator('textarea');
const definitionsPath = '/api/v1/admin/integrations';
const fixtureName = `FE-024 验收接入 ${randomUUID().slice(0, 8)}`;
const endpointCode = 'fe024-acceptance';
const sample =
  "curl --location 'https://api.yujn.cn/api/jiexi.php?type=json&msg=https%3A%2F%2Fv.douyin.com%2Fn4lnSBG9ylw%2F'";
const formWarning = '请求体为表单编码，系统仅支持 JSON 模板，已跳过请求体导入';
let token;
let integrationId;
let endpointId;

async function observe(method, path, action) {
  const pending = page.waitForResponse(
    (response) =>
      response.request().method() === method &&
      new URL(response.url()).pathname === path,
  );
  await action();
  const response = await pending;
  return {
    body: response.status() === 204 ? {} : await response.json(),
    status: response.status(),
  };
}

async function api(method, path) {
  const response = await fetch(backend + path, {
    headers: { Authorization: `Bearer ${token}` },
    method,
  });
  assert.ok(response.ok, `${method} ${path} returned ${response.status}`);
  if (response.status === 204) return undefined;
  const body = await response.json();
  return body.data;
}

async function shot(name, target = page) {
  await target.screenshot({
    path: fileURLToPath(new URL(`${name}.png`, output)),
  });
}

async function preview(form, command) {
  await button(form, '从 curl 导入').click();
  await curlInput.fill(command);
}

async function applyPreview() {
  await button(modal, '应用到表单').click();
  await modal.waitFor({ state: 'hidden' });
}

try {
  await page.goto(`${origin}/auth/login`);
  await page.getByLabel('企业代码', { exact: true }).fill('default');
  await page.getByLabel('账号', { exact: true }).fill('admin');
  await page.getByLabel('密码', { exact: true }).fill(password);
  const login = await observe('POST', '/api/v1/auth/login', () =>
    button(page, 'login').click(),
  );
  assert.equal(login.status, 200);
  token = login.body.data.access_token;
  await page.waitForURL((url) => url.pathname !== '/auth/login');
  await page.goto(`${origin}/integration/definitions`);

  await button(page, '新建接入').click();
  const newDefinition = drawer('新建接入定义');
  await newDefinition.getByLabel('接入名称').fill(fixtureName);
  await newDefinition.getByLabel('基础地址').fill(baseUrl);
  await button(newDefinition, '添加请求头').click();
  await button(newDefinition, '添加请求头').click();
  await button(newDefinition, '添加请求头').click();
  await newDefinition.getByLabel('请求头名称 1').fill(' Accept ');
  await newDefinition.getByLabel('请求头值 1').fill('application/text');
  await newDefinition.getByLabel('请求头名称 2').fill('X-API-Version');
  await newDefinition.getByLabel('请求头值 2').fill('2');
  const definition = await observe('POST', definitionsPath, () =>
    button(newDefinition, '保存').click(),
  );
  assert.equal(definition.status, 201);
  integrationId = definition.body.data.id;
  assert.deepEqual(definition.body.data.headers, {
    Accept: 'application/text',
    'X-Api-Version': '2',
  });
  await newDefinition.waitFor({ state: 'hidden' });
  await button(
    page.getByRole('row', { name: new RegExp(fixtureName) }),
    '编辑',
  ).click();
  const editDefinition = drawer('编辑接入定义');
  assert.equal(
    await editDefinition.getByLabel('请求头名称 1').inputValue(),
    'Accept',
  );
  assert.equal(
    await editDefinition.getByLabel('请求头值 1').inputValue(),
    'application/text',
  );
  assert.equal(
    await editDefinition.getByLabel('请求头名称 2').inputValue(),
    'X-Api-Version',
  );
  assert.equal(await editDefinition.getByLabel('请求头值 2').inputValue(), '2');
  await shot('11-definition-headers');
  report[11] = {
    headers: definition.body.data.headers,
    reopened: true,
    status: 201,
  };
  await button(editDefinition, '取消').click();

  const endpointList = `${definitionsPath}/${integrationId}/endpoints`;
  await page.goto(
    `${origin}/integration/endpoints?integration_id=${integrationId}`,
  );
  await button(page, '新建端点').click();
  const form = drawer('新建端点');
  await form.getByText('接入已配置的头名：Accept、X-Api-Version').waitFor();
  await form.getByLabel('端点 code').fill(endpointCode);
  await form.getByLabel('端点名称').fill('FE-024 验收端点');

  await preview(form, '');
  await modal.getByText('请粘贴 curl 命令', { exact: true }).waitFor();
  assert.ok(await button(modal, '应用到表单').isDisabled());
  await curlInput.fill('curl -L');
  await modal.getByText('curl 中没有有效 URL', { exact: true }).waitFor();
  await curlInput.fill('echo hello');
  await modal.getByText('请输入以 curl 开头的命令', { exact: true }).waitFor();
  report[9] = [
    '请粘贴 curl 命令',
    'curl 中没有有效 URL',
    '请输入以 curl 开头的命令',
  ];

  const networkStart = requests.length;
  await curlInput.fill(
    "curl 'https://example.test/a?q=%3B%26%26%24%28demo%29' -H 'X-Text: ; && $(demo)' ; && $(demo)",
  );
  await modal.getByText('X-Text: ; && $(demo)', { exact: true }).waitFor();
  await applyPreview();
  assert.equal(
    await form.getByLabel('请求头值 1').inputValue(),
    '; && $(demo)',
  );
  assert.equal(await form.getByLabel('参数示例').inputValue(), ';&&$(demo)');
  assert.deepEqual(requests.slice(networkStart), []);
  assert.equal(echoHeaders.length, 0);
  report[10] = {
    header: '; && $(demo)',
    networkRequests: 0,
    query: ';&&$(demo)',
  };

  await preview(form, sample);
  await modal.getByText('基础地址与接入定义不同', { exact: true }).waitFor();
  const updateBaseCheckbox = modal.getByRole('checkbox');
  assert.equal(await updateBaseCheckbox.isChecked(), false);
  await button(modal, '应用到表单').click({ trial: true });
  await shot('07-origin-difference', modal.locator('.ant-modal-content'));
  await shot(
    '02-decoded-query',
    modal.getByRole('region', { name: '解析预览' }),
  );
  await applyPreview();
  assert.equal(
    await form.getByLabel('端点路径').inputValue(),
    '/api/jiexi.php',
  );
  assert.deepEqual(
    await form
      .getByLabel('参数名称')
      .evaluateAll((fields) => fields.map((field) => field.value)),
    ['type', 'msg'],
  );
  const examples = await form
    .getByLabel('参数示例')
    .evaluateAll((fields) => fields.map((field) => field.value));
  assert.deepEqual(examples, ['json', 'https://v.douyin.com/n4lnSBG9ylw/']);
  assert.equal(
    await form.getByLabel('HTTP 方法').getAttribute('aria-label'),
    'HTTP 方法',
  );
  await form.getByText('GET', { exact: true }).waitFor();
  report[1] = {
    examples,
    method: 'GET',
    names: ['type', 'msg'],
    path: '/api/jiexi.php',
  };
  report[2] = examples[1];
  report[7] = {
    checked: false,
    curlOrigin: 'https://api.yujn.cn',
    existingBaseUrl: baseUrl,
    path: '/api/jiexi.php',
  };

  const continued = [
    'curl --location',
    `  '${baseUrl}/echo?count=2'`,
    '  -H "Accept: application/json" -H "Authorization: fixture"',
    '  -d \'{"a":1}\'',
  ].join(' \\\r\n');
  await preview(form, continued);
  await modal.getByText('POST', { exact: true }).waitFor();
  await modal.getByText('/echo', { exact: true }).waitFor();
  await modal
    .getByText('跳过保留请求头 Authorization，认证信息请使用接入的认证配置', {
      exact: true,
    })
    .waitFor();
  assert.equal(await modal.getByText('fixture', { exact: true }).count(), 0);
  await applyPreview();
  assert.equal(await form.getByLabel('Body 模板').inputValue(), '{"a":1}');
  assert.equal(await form.getByLabel('请求头名称 1').inputValue(), 'Accept');
  assert.equal(
    await form.getByLabel('请求头值 1').inputValue(),
    'application/json',
  );
  report[3] = { body: '{"a":1}', method: 'POST' };
  report['4.1'] = report[3];
  report[5] = { continuation: 'CRLF', path: '/echo' };
  report[6] = {
    imported: { Accept: 'application/json' },
    skipped: ['Authorization'],
    warning: '跳过保留请求头 Authorization，认证信息请使用接入的认证配置',
  };

  await form.getByLabel('Body 模板').fill('{"keep":true}');
  const checkedBodies = [];
  for (const data of ["-d 'a=1&b=2'", "--data-urlencode 'a=hello world'"]) {
    await preview(form, `curl "${baseUrl}/echo?count=2" ${data}`);
    await modal.getByText(formWarning, { exact: true }).waitFor();
    await applyPreview();
    const body = await form.getByLabel('Body 模板').inputValue();
    assert.equal(body, '{"keep":true}');
    checkedBodies.push({ body, data });
  }
  report[4] = { bodyUnchangedAfterApply: checkedBodies, preview: formWarning };

  await form.getByLabel('参数名称').fill('quantity');
  await form.getByLabel('参数示例').fill('007');
  await form.getByLabel('参数说明').fill('验收用数量');
  const created = await observe('POST', endpointList, () =>
    button(form, '保存').click(),
  );
  assert.equal(created.status, 201);
  endpointId = created.body.data.id;
  assert.deepEqual(created.body.data.parameters, [
    {
      description: '验收用数量',
      example: '007',
      in: 'query',
      name: 'quantity',
      required: false,
      type: 'number',
    },
  ]);
  assert.deepEqual(created.body.data.body_template, { keep: true });
  const savedDefinition = await api(
    'GET',
    `${definitionsPath}/${integrationId}`,
  );
  assert.equal(savedDefinition.base_url, baseUrl);
  await form.waitFor({ state: 'hidden' });
  report[8] = {
    body: created.body.data.body_template,
    parameters: created.body.data.parameters,
    status: 201,
  };

  const endpointRow = page.getByRole('row', { name: new RegExp(endpointCode) });
  await button(endpointRow, '调试').click();
  const debugDrawer = drawer(`调试 · ${endpointCode}`);
  const debug = await observe(
    'POST',
    `${endpointList}/${endpointId}/debug`,
    () => button(debugDrawer, '发送调试请求').click(),
  );
  assert.equal(debug.status, 200);
  assert.equal(debug.body.data.status_code, 200);
  assert.deepEqual(debug.body.data.request.headers, {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Api-Version': '2',
  });
  assert.deepEqual(echoHeaders, [
    { accept: 'application/json', contentType: 'application/json' },
  ]);
  const debugHeaders = debugDrawer.getByRole('region', { name: '请求头' });
  await debugHeaders
    .getByText('Accept: application/json', { exact: true })
    .waitFor();
  await debugHeaders
    .getByRole('listitem')
    .filter({ hasText: 'Content-Type: application/json' })
    .getByText('自动', { exact: true })
    .waitFor();
  assert.equal(
    await debugHeaders.getByText('自动', { exact: true }).count(),
    1,
  );
  await shot('12-debug-headers');
  report[12] = {
    automatic: 'Content-Type',
    echo: echoHeaders[0],
    headers: debug.body.data.request.headers,
  };
  await debugDrawer.getByRole('button', { name: 'Close' }).click();

  await button(endpointRow, '编辑').click();
  const edit = drawer('编辑端点');
  assert.equal(await edit.getByLabel('参数说明').inputValue(), '验收用数量');
  assert.deepEqual(
    JSON.parse(await edit.getByLabel('Body 模板').inputValue()),
    { keep: true },
  );
  await button(edit, '添加请求头').click();
  await edit.getByLabel('请求头名称 2').fill('aCcEpT');
  await edit.getByLabel('请求头值 2').fill('duplicate');
  const beforeDuplicate = requests.length;
  await button(edit, '保存').click();
  const duplicate = '请求头 aCcEpT 名称重复（忽略大小写）';
  await edit.getByText(duplicate, { exact: true }).waitFor();
  assert.deepEqual(requests.slice(beforeDuplicate), []);
  report[13] = { message: duplicate, networkRequests: 0 };
  await edit.getByLabel('请求头名称 2').fill('Authorization');
  await edit.getByLabel('请求头值 2').fill('fixture');
  const reserved = await observe('PUT', `${endpointList}/${endpointId}`, () =>
    button(edit, '保存').click(),
  );
  assert.equal(reserved.status, 400);
  assert.match(reserved.body.message, /Authorization/);
  await edit.getByText(reserved.body.message, { exact: true }).waitFor();
  report[14] = { message: reserved.body.message, status: reserved.status };
  await button(edit, '取消').click();

  await button(endpointRow, '编辑').click();
  const alternateBase = 'http://127.0.0.1:18085';
  await preview(edit, `curl ${alternateBase}/updated`);
  await modal.getByRole('checkbox', { name: '同时更新接入基础地址' }).check();
  const beforeApply = requests.length;
  await applyPreview();
  assert.deepEqual(requests.slice(beforeApply), []);
  const definitionBeforeSave = await api(
    'GET',
    `${definitionsPath}/${integrationId}`,
  );
  assert.equal(definitionBeforeSave.base_url, baseUrl);
  const changedBase = await observe(
    'PUT',
    `${definitionsPath}/${integrationId}`,
    () => button(edit, '保存').click(),
  );
  assert.equal(changedBase.status, 200);
  assert.equal(changedBase.body.data.base_url, alternateBase);
  assert.deepEqual(changedBase.body.data.headers, definition.body.data.headers);
  await edit.waitFor({ state: 'hidden' });
  report[7].checkedSave = { baseUrl: alternateBase, status: 200 };
  assert.deepEqual(pageErrors, []);
} finally {
  try {
    if (endpointId)
      await api(
        'DELETE',
        `${definitionsPath}/${integrationId}/endpoints/${endpointId}`,
      );
    if (integrationId)
      await api('DELETE', `${definitionsPath}/${integrationId}`);
    if (token) {
      const remaining = await api(
        'GET',
        `${definitionsPath}?page=1&page_size=100`,
      );
      assert.equal(
        remaining.list.some((row) => row.id === integrationId),
        false,
      );
      report.cleanup = {
        definitions: integrationId ? 1 : 0,
        endpoints: endpointId ? 1 : 0,
        recordVisibleAfterDelete: false,
      };
    }
  } finally {
    await browser.close();
    echo.close();
    await writeFile(
      new URL('browser.json', output),
      `${JSON.stringify(report, null, 2)}\n`,
    );
  }
}
