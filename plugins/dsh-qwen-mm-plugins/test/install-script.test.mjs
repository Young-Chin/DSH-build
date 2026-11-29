import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform === 'win32') {
  console.log('installer subprocess regression skipped on Windows');
  process.exit(0);
}

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const root = await mkdtemp(join(tmpdir(), 'dsh-qwen-installer-'));
const dshHome = join(root, 'dsh home');
const profileDir = join(dshHome, 'profiles', 'web');
const fakeBin = join(root, 'bin');
const pnpmLog = join(root, 'pnpm.log');

try {
  await mkdir(profileDir, { recursive: true });
  await mkdir(fakeBin);
  await writeFile(
    join(profileDir, 'package.json'),
    JSON.stringify({
      name: 'dsh-profile-web',
      private: true,
      dependencies: {},
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } },
    }),
  );
  await writeFile(
    join(profileDir, 'cordis.patch.yml'),
    '# profile patch\n# entries follow\n[]\n',
  );
  await writeFile(join(profileDir, 'package-lock.json'), '{}\n');

  const uv = join(fakeBin, 'uv');
  const corepack = join(fakeBin, 'corepack');
  await writeFile(uv, `#!${process.execPath}\n`);
  await writeFile(
    corepack,
    `#!${process.execPath}\n` +
      `const fs = require('node:fs');\n` +
      `fs.appendFileSync(process.env.FAKE_PNPM_LOG, JSON.stringify(process.argv.slice(2)) + '\\n');\n`,
  );
  await chmod(uv, 0o755);
  await chmod(corepack, 0o755);

  const env = {
    ...process.env,
    DSH_HOME: dshHome,
    FAKE_PNPM_LOG: pnpmLog,
    PATH: `${fakeBin}:/usr/bin:/bin`,
  };
  const run = () =>
    spawnSync(process.execPath, [join(repoRoot, 'install.js'), '--skip-venv'], {
      cwd: repoRoot,
      env,
      encoding: 'utf8',
    });

  const first = run();
  assert.equal(first.status, 0, first.stderr || first.stdout);
  const firstPatch = await readFile(join(profileDir, 'cordis.patch.yml'), 'utf8');
  assert.ok(!firstPatch.split('\n').includes('[]'));
  assert.equal((firstPatch.match(/name: 'dsh-qwen-mm-plugins'/g) ?? []).length, 1);
  await assert.rejects(readFile(join(profileDir, 'package-lock.json')));

  const second = run();
  assert.equal(second.status, 0, second.stderr || second.stdout);
  assert.equal(await readFile(join(profileDir, 'cordis.patch.yml'), 'utf8'), firstPatch);

  const calls = (await readFile(pnpmLog, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(calls.length, 2, 'pnpm reconciliation runs on every installer invocation');
  for (const args of calls) {
    assert.deepEqual(args.slice(0, 2), ['pnpm', 'add']);
    assert.equal(args[2], `file:${repoRoot}`);
  }

  console.log('installer subprocess repair and idempotency OK');
} finally {
  await rm(root, { recursive: true, force: true });
}
