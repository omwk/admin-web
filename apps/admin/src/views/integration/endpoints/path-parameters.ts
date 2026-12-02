import type { IntegrationParameter } from '#/api/model/integration';

export function derivePathParameters(
  path: string,
  parameters: IntegrationParameter[],
) {
  const names = new Set<string>();
  for (const [, name] of path.matchAll(/\{([^{}/?#\\]+)\}/g)) {
    if (name) names.add(name);
  }
  const existingPathNames = new Set(
    parameters
      .filter((parameter) => parameter.in === 'path')
      .map(({ name }) => name),
  );
  const resolved = new Set<string>();
  const converted: string[] = [];
  const rows: IntegrationParameter[] = [];

  for (const parameter of parameters) {
    if (parameter.in === 'path') {
      if (names.has(parameter.name)) {
        rows.push({ ...parameter, required: true });
        resolved.add(parameter.name);
      }
      continue;
    }

    const name = parameter.name.trim();
    if (
      names.has(name) &&
      !existingPathNames.has(name) &&
      !resolved.has(name)
    ) {
      rows.push({ ...parameter, in: 'path', name, required: true });
      resolved.add(name);
      converted.push(name);
    } else {
      rows.push(parameter);
    }
  }

  for (const name of names) {
    if (!resolved.has(name)) {
      rows.push({ in: 'path', name, required: true, type: 'string' });
    }
  }
  return { converted, rows };
}
