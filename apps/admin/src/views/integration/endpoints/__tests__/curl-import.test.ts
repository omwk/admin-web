import { describe, expect, it } from 'vitest';

import { parseCurl } from '../curl-import';

const sample =
  "curl --location 'https://api.yujn.cn/api/jiexi.php?type=json&msg=https%3A%2F%2Fv.douyin.com%2Fn4lnSBG9ylw%2F'";
const formWarning = '请求体为表单编码，系统仅支持 JSON 模板，已跳过请求体导入';

describe('curl import', () => {
  it('parses the task sample and decodes the examples', () => {
    expect(parseCurl(sample)).toMatchObject({
      method: 'GET',
      origin: 'https://api.yujn.cn',
      parameters: [
        {
          example: 'json',
          in: 'query',
          name: 'type',
          required: false,
          type: 'string',
        },
        {
          example: 'https://v.douyin.com/n4lnSBG9ylw/',
          in: 'query',
          name: 'msg',
          required: false,
          type: 'string',
        },
      ],
      path: '/api/jiexi.php',
      warnings: [],
    });
  });

  it('keeps the first duplicate query value and infers types without rewriting examples', () => {
    const result = parseCurl(
      "curl 'https://example.test/items/123?n=001&n=2&flag=FALSE&label=hello+world'",
    );
    expect(result.path).toBe('/items/123');
    expect(
      result.parameters.map(({ example, type }) => [example, type]),
    ).toEqual([
      ['001', 'number'],
      ['FALSE', 'boolean'],
      ['hello world', 'string'],
    ]);
    expect(result.warnings[0]).toContain('重复参数已合并');
  });

  it.each([
    ['-d', '{"a":1}'],
    ['--data', '[1,2]'],
    ['--data-raw', '{"a":1}'],
    ['--data-binary', '{"a":1}'],
  ])('imports object or array data for %s', (option, body) => {
    expect(
      parseCurl(`curl https://example.test ${option} '${body}'`),
    ).toMatchObject({ bodyTemplate: body, method: 'POST' });
  });

  it.each(["-d 'a=1&b=2'", "--data-urlencode 'a=hello world'"])(
    'skips %s with a form encoding explanation',
    (option) => {
      const result = parseCurl(`curl https://example.test ${option}`);
      expect(result.method).toBe('POST');
      expect(result.bodyTemplate).toBeUndefined();
      expect(result.warnings).toEqual([formWarning]);
    },
  );

  it('skips JSON primitives, unknown payloads and file references', () => {
    for (const body of ['42', 'plain text', '@request.json']) {
      const result = parseCurl(`curl https://example.test -d '${body}'`);
      expect(result.bodyTemplate).toBeUndefined();
      expect(result.warnings[0]).toContain('无法识别的请求体格式');
    }
  });

  it('appends named --data-urlencode values to GET queries', () => {
    const result = parseCurl(
      "curl -G --url=https://example.test/?page=2 --data-urlencode 'q=hello+ 你好' --data-urlencode 'file@secret.txt'",
    );
    expect(result.method).toBe('GET');
    expect(
      result.parameters.map(({ example, name }) => [name, example]),
    ).toEqual([
      ['page', '2'],
      ['q', 'hello+ 你好'],
    ]);
    expect(result.warnings).toEqual(['已跳过 --data-urlencode 文件引用']);
  });

  it('handles CRLF continuation, quoted strings, and ANSI-C escapes', () => {
    const command =
      'curl --location \\\r\n --request PATCH \\\n https://example.test/a \\\n -H"X-Name: two words" --data $\'{"text":"\\x41"}\'';
    expect(parseCurl(command)).toMatchObject({
      bodyTemplate: '{"text":"A"}',
      headers: [{ name: 'X-Name', value: 'two words' }],
      method: 'PATCH',
    });
  });

  it('reports skipped credentials and multipart without echoing their values', () => {
    const result = parseCurl(
      [
        "curl 'https://alice:fixture@example.test'",
        '-H "Accept: application/json"',
        '-H "Authorization: fixture" -H "Cookie: fixture" -H "X-Api-Key: fixture"',
        '-u alice:fixture -F attachment=@fixture',
      ].join(' '),
    );
    expect(result.headers).toEqual([
      { name: 'Accept', value: 'application/json' },
    ]);
    expect(result.bodyTemplate).toBeUndefined();
    expect(result.warnings.join(' ')).toMatch(
      /Authorization.*Cookie.*X-Api-Key.*Basic.*multipart/,
    );
    expect(JSON.stringify(result)).not.toContain('fixture');
  });

  it('treats shell metacharacters as literal text', () => {
    const result = parseCurl(
      "curl 'https://example.test/a?q=%3B%26%26%24%28demo%29' -H 'X-Text: ; && $(demo)' ; && $(demo)",
    );
    expect(result.parameters[0]?.example).toBe(';&&$(demo)');
    expect(result.headers[0]?.value).toBe('; && $(demo)');
    expect(result.warnings).toEqual(['已跳过无法识别的额外文本']);
  });

  it.each([
    ['', '请粘贴 curl 命令'],
    ['curl -H "Accept: hi"', 'curl 中没有有效 URL'],
    ['echo https://example.test', '请输入以 curl 开头的命令'],
    ["curl 'https://example.test", '未闭合的引号'],
    ['curl https://example.test --request HEAD', '端点仅支持'],
  ])('reports invalid input %s', (command, message) => {
    expect(() => parseCurl(command)).toThrow(message);
  });
});
