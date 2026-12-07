import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile, stat, readdir } from 'node:fs/promises';
import { checkMemory } from '../lib/check.js';

async function fixture(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'memory-check-'));
  t.after(() => rm(home, {recursive:true, force:true}));
  const root = path.join(home, 'project');
  await mkdir(root);
  async function put(rel, text = 'detail') {
    const file = path.join(root, rel);
    await mkdir(path.dirname(file), {recursive:true});
    await writeFile(file, text);
  }
  return {home, root, put};
}
const codes = r => r.issues.map(i => i.code);
const entry = (title, target, body='可用。', date='2024-02-29') =>
  '- `[P1]` **' + title + '**（' + date + '）：' + body + ' → [详情](<' + target + '>)';

test('Unicode boundary includes title and body punctuation, not timestamp, markup or link', async t => {
  const {root, put} = await fixture(t);
  await put('notes/a (b).md');
  for (const [n, expected] of [[198, []], [199, ['summary-too-long']]]) {
    await put('AGENTS.md', entry('题', 'notes/a (b).md#section', '`' + '🌿'.repeat(n) + '`。', '2026-12-07T12:01:59+08:00'));
    const report = await checkMemory(root);
    assert.deepEqual(codes(report), expected);
    if (n === 199) assert.match(report.issues[0].message, /201/);
  }
});

test('checks priorities, actual calendar dates, legacy qualifier, ISO timezone, missing detail and wrapped entries', async t => {
  const {root, put} = await fixture(t);
  for (const base of ['a', 'b', 'c', 'd']) await put(base);
  const content = ['# 我的索引', entry('日期含来源', 'a', '结论', '2026-12-05 用户指定'),
    '- `[P8]` **缺等级与日期**：结论。',
    entry('日期错误', 'b', '结论', '2025-02-29'), entry('缺时区', 'c', '结论', '2024-02-29T03:00'),
    '~~~markdown', '- 示例：不作为条目', '~~~', '- [P0] 2024-02-29', '  **分行**：' + '中'.repeat(201) + ' → [详情](d)'].join('\r\n');
  await put('AGENTS.md', content);
  const r = await checkMemory(root);
  assert.deepEqual(r.issues.map(i => [i.line, i.code]), [[3, 'invalid-priority'],[3,'missing-date'],[3,'missing-link'],[4,'invalid-date'],[5,'invalid-date'],[9,'summary-too-long']]);
  assert.ok(r.issues.every(i => i.file === 'AGENTS.md' && i.severity === 'error' && i.message));
  assert.equal(r.files[0].bytes, Buffer.byteLength(content));
  assert.equal(r.files[0].entries, 5);
});

test('only requested scope ancestors, sorted root to leaf; statistics are not host loading evidence', async t => {
  const {root, put} = await fixture(t);
  const indexes = ['AGENTS.md','AGENTS.local.md','scope/AGENTS.md','scope/leaf/AGENTS.local.md'];
  for (const [i, f] of indexes.entries()) {
    const target = 'notes/' + i + '.md';
    await put(path.join(path.dirname(f),target));
    await put(f, entry('范围' + i, target));
  }
  await put('unrelated/AGENTS.md', '- malformed');
  const base = await checkMemory(root);
  assert.deepEqual(base.files.map(f=>f.file), indexes.slice(0,2));
  assert.deepEqual(base.chain, {enabled:null, budgetBytes:null, indexBytes:base.files.reduce((n,f)=>n+f.bytes,0), truncated:null});
  const r = await checkMemory(root, {cwd:path.join(root,'scope/leaf'), chainEnabled:false, budgetBytes:base.chain.indexBytes});
  assert.deepEqual(r.files.map(f=>f.file), indexes);
  assert.deepEqual(r.files.map(f=>f.kind), ['shared','local','shared','local']);
  assert.deepEqual(r.issues.map(i=>[i.code,i.file]), [['over-budget','scope/AGENTS.md'],['chain-disabled','AGENTS.md']]);
  assert.ok(r.issues.every(i=>i.severity === 'warning'));
  assert.equal(r.chain.truncated, null);
  const observed = await checkMemory(root,{truncated:true});
  assert.equal(observed.chain.truncated,true);
  assert.deepEqual(codes(observed),['chain-truncated']);
});

test('rejects invalid or ambiguous scopes; empty workspace is not initialized', async t => {
  const {home,root} = await fixture(t);
  assert.deepEqual((await checkMemory(root)).files, []);
  assert.deepEqual(await readdir(root), []);
  const alias = path.join(root, 'outside');
  await symlink(home, alias, 'dir');
  for (const cwd of [home, alias, path.join(root, 'absent'), '.']) await assert.rejects(checkMemory(root,{cwd}), TypeError);
  await assert.rejects(checkMemory(root,{budgetBytes:-1}), TypeError);
  await assert.rejects(checkMemory(root,{chainEnabled:'yes'}), TypeError);
});

test('private/missing/escaping targets are diagnosed without returning paths, titles, or detail bodies', async t => {
  const {home,root,put} = await fixture(t);
  await put('notes/local/SECRET-PATH.md', 'SECRET-BODY');
  await put('notes/public.md');
  await writeFile(path.join(home,'SECRET-OUTSIDE.md'),'SECRET-OUTSIDE-BODY');
  await symlink(path.join(root,'notes/local'), path.join(root,'notes/aliased'), 'dir');
  await symlink(path.join(home,'SECRET-OUTSIDE.md'), path.join(root,'notes/out.md'));
  const refs = ['notes/local/SECRET-PATH.md','notes/aliased/SECRET-PATH.md','notes/out.md','../SECRET-OUTSIDE.md','notes/missing.md','notes','https://invalid.example','/absolute.md','%2e%2e/SECRET-OUTSIDE.md','notes/%6cocal/SECRET-PATH.md'];
  await put('AGENTS.md', refs.map((s,i)=>entry('SECRET-TITLE-'+i,s)).join('\n') + '\n' + entry('普通引用','notes/public.md','路径 notes/local/SECRET-PATH.md 不应公开'));
  await put('AGENTS.local.md', entry('SECRET-PRIVATE-TITLE','notes/local/SECRET-PATH.md','SECRET-DESCRIPTION'));
  const r = await checkMemory(root);
  assert.deepEqual(codes(r), ['private-link','private-link','outside-root','outside-root','unreadable-link','unreadable-link','invalid-link','invalid-link','outside-root','private-link','private-link']);
  assert.ok(r.issues.every(i=>i.file==='AGENTS.md'));
  assert.doesNotMatch(JSON.stringify(r), /SECRET|absent|invalid\.example|notes\//);
});

test('also checks exposed private paths outside bullets and rejects ambiguous dot traversal', async t => {
  const {home,root,put} = await fixture(t);
  await put('public.md');
  await symlink(home,path.join(root,'alias'),'dir');
  await put('AGENTS.md','# workspace\nprivate notes/local/SENSITIVE\n' + entry('topic','alias/../public.md'));
  const r = await checkMemory(root);
  assert.deepEqual(r.issues.map(i=>[i.line,i.code]),[[2,'private-link'],[3,'invalid-link']]);
  assert.doesNotMatch(JSON.stringify(r), /SENSITIVE/);
});

test('symlinked indexes never get read, including shared aliases to private content', async t => {
  const {home,root,put} = await fixture(t);
  await put('notes/local/secret', entry('SECRET','SECRET'));
  await symlink(path.join(root,'notes/local/secret'),path.join(root,'AGENTS.md'));
  await writeFile(path.join(home,'outside'),'- SECRET');
  await symlink(path.join(home,'outside'),path.join(root,'AGENTS.local.md'));
  const report = await checkMemory(root);
  assert.deepEqual(codes(report),['unsafe-index','unsafe-index']);
  assert.deepEqual(report.files,[]);
  assert.doesNotMatch(JSON.stringify(report), /SECRET|secret|outside/);
});

test('duplicate candidates are advisory only; preserve exact user bytes and mtimes', async t => {
  const {root,put} = await fixture(t);
  await put('detail.md','private note body');
  await put('other.md');
  const index = [entry('一','detail.md'),entry('一','other.md'),entry('三','detail.md#x')].join('\n');
  await put('AGENTS.md',index);
  const files = ['AGENTS.md','detail.md','other.md'].map(name=>path.join(root,name));
  async function snapshot() {
    return Promise.all(files.map(async f=>[(await stat(f)).mtimeMs,await readFile(f)]));
  }
  const before = await snapshot();
  const r = await checkMemory(root);
  assert.deepEqual(r.issues.map(i=>[i.code,i.severity,i.line]),[2,3].map(i=>['duplicate-candidate','warning',i]));
  assert.deepEqual(await snapshot(),before);
  assert.deepEqual((await readdir(root)).sort(), ['AGENTS.md','detail.md','other.md']);
});

test('bounded diagnostics, oversized indexes and invalid UTF-8 are explicit', async t => {
  const {root,put} = await fixture(t);
  await put('AGENTS.md',Array.from({length:350},(_,i)=>'- bad ' + i).join('\n'));
  const noisy = await checkMemory(root);
  assert.equal(noisy.issues.length,200);
  assert.ok(noisy.omittedIssues > 0);
  await put('AGENTS.md',Buffer.alloc(2*1024*1024+1));
  await put('AGENTS.local.md',Buffer.from([0xff]));
  const r = await checkMemory(root);
  assert.deepEqual(codes(r),['index-too-large','unreadable-index']);
  assert.equal(r.chain.indexBytes,2*1024*1024+2);
});
