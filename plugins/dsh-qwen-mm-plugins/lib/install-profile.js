const EMPTY_PATCH_ROOT = /^\[\]\s*(?:#.*)?$/;

export function selectPnpmRunner(commandExists) {
  if (commandExists('pnpm')) return { command: 'pnpm', prefixArgs: [] };
  if (commandExists('corepack')) return { command: 'corepack', prefixArgs: ['pnpm'] };
  return undefined;
}

function yamlSingleQuoted(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function namesPlugin(line, pluginName) {
  const value = line.trim();
  if (value.startsWith('#')) return false;
  return (
    value === `name: ${pluginName}` ||
    value === `name: '${pluginName.replaceAll("'", "''")}'` ||
    value === `name: "${pluginName.replaceAll('"', '\\"')}"`
  );
}

/**
 * Add one plugin entry to a DSH patch list while preserving comments and
 * existing entries. DSH initializes this file with comments followed by a
 * top-level `[]`; that marker must be removed before any list item is added.
 * The same normalization repairs files written by older installer versions
 * that appended `- insert:` after the marker.
 */
export function upsertPluginPatch(
  source,
  { pluginName, entryId, venvPath, installSource = '' },
) {
  const withoutEmptyRoot = source
    .replaceAll('\r\n', '\n')
    .split('\n')
    .filter((line) => !EMPTY_PATCH_ROOT.test(line))
    .join('\n')
    .trimEnd();

  if (withoutEmptyRoot.split('\n').some((line) => namesPlugin(line, pluginName))) {
    return `${withoutEmptyRoot}\n`;
  }

  const row = [
    '- insert:',
    `    - id: ${entryId}`,
    `      name: ${yamlSingleQuoted(pluginName)}`,
    '      config:',
    `        venvPath: ${yamlSingleQuoted(venvPath)}`,
    ...(installSource ? [`        installSource: ${yamlSingleQuoted(installSource)}`] : []),
  ].join('\n');
  return `${withoutEmptyRoot ? `${withoutEmptyRoot}\n` : ''}${row}\n`;
}
