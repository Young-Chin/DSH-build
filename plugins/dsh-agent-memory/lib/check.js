import path from 'node:path';
import { constants as fs } from 'node:fs';
import { access, lstat, open, realpath, stat } from 'node:fs/promises';

// Checker resource limits; these are not the host's instruction-chain budget.
const MAX_INDEX = 2 * 1024 * 1024;
const MAX_ENTRY = 8192;
const MAX_ISSUES = 200;
const names = ['AGENTS.md', 'AGENTS.local.md'];
const hiddenPath = /(?:^|\/)notes\/local(?:\/|$)|(?:^|\/)AGENTS\.local\.md(?:\/|$)/i;
const privateMention = /\b(?:notes[/\\]local(?:[/\\]|\b)|AGENTS\.local\.md\b)/i;
const datePattern = /(?<![\d-])(\d{4}-\d\d-\d\d)(?![\d-])(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)?)?/;

function inside(base, target) {
  const rel = path.relative(base, target);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}
const relative = (base, target) => path.relative(base, target).split(path.sep).join('/');

async function scopes(root, cwd) {
  if (typeof root !== 'string' || !root || typeof cwd !== 'string' || !path.isAbsolute(cwd)) {
    throw new TypeError('检查需要工作区根目录及绝对的 cwd。');
  }
  const lexical = path.resolve(root);
  if (!inside(lexical, cwd)) throw new TypeError('cwd 不在工作区内。');
  try {
    const base = await realpath(lexical);
    const dest = path.join(base, path.relative(lexical, cwd));
    const dirs = [base];
    let dir = base;
    for (const part of path.relative(base, dest).split(path.sep).filter(Boolean)) {
      dir = path.join(dir, part);
      // An aliased directory does not unambiguously select an instruction scope.
      if (!(await lstat(dir)).isDirectory()) throw new Error();
      dirs.push(dir);
    }
    if (!(await stat(base)).isDirectory()) throw new Error();
    return dirs;
  } catch { throw new TypeError('根目录或 cwd 不存在、不可读或经过符号链接。'); }
}

// A deliberately small Markdown dialect: list entries, wrapped lines and fences.
function* entries(text, inspectOtherLine) {
  let item, fence;
  for (const [i, line] of text.split(/\r\n|[\n\r]/).entries()) {
    const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      inspectOtherLine(line, i + 1);
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      continue;
    }
    const bullet = /^ {0,3}[-*+]\s+(.*)$/.exec(line);
    if (!marker && !bullet && item && /^\s+\S/.test(line)) {
      if (item.body.length <= MAX_ENTRY) item.body += ' ' + line.trim();
      continue;
    }
    if (item) yield item;
    item = bullet ? {body: bullet[1], line: i + 1} : null;
    if (!bullet) inspectOtherLine(line, i + 1);
    if (marker) fence = marker[1];
  }
  if (item) yield item;
}

// Require a local inline Markdown link. Angle destinations may contain spaces;
// ordinary destinations may have balanced parentheses. Do not resolve references
// or follow links from the detail file itself.
function parseLinks(text) {
  const pattern = /\[[^\[\]\n]*\]\(/g;
  const targets = [];
  let visible = '', last = 0, match;
  while ((match = pattern.exec(text))) {
    const start = pattern.lastIndex;
    let end = start, depth = 1;
    for (; end < text.length; end++) {
      if (text[end] === '(') depth++;
      if (text[end] === ')' && --depth === 0) break;
    }
    if (depth) break;
    const dest = text.slice(start, end).trim();
    targets.push(dest.startsWith('<') && dest.endsWith('>') ? dest.slice(1, -1) : dest);
    visible += text.slice(last, match.index).replace(/\s*→\s*$/, '');
    last = pattern.lastIndex = end + 1;
  }
  return {targets, visible: visible + text.slice(last)};
}

function validDate(m) {
  const day = new Date(m[1] + 'T00:00:00Z');
  if (isNaN(day) || day.toISOString().slice(0, 10) !== m[1]) return false;
  if (m[2] === undefined) return true;
  if (+m[2] > 23 || +m[3] > 59 || +(m[4] || 0) > 59 || !m[5]) return false;
  return m[5] === 'Z' || (+m[5].slice(1, 3) <= 23 && +m[5].slice(-2) <= 59);
}

// Strip matched formatting, not arbitrary underscores/asterisks from source text.
function plain(s) {
  return s.replace(/(`+)([^`]+)\1/g, '$2')
    .replace(/(\*\*|__|~~)(.+?)\1/g, '$2')
    .replace(/\*([^*]+)\*/g, '$1').replace(/(?<!\w)_([^_]+)_(?!\w)/g, '$1').trim();
}

async function checkTarget(root, dir, raw, local, issue) {
  let name;
  try { name = decodeURIComponent(raw.split('#')[0]); } catch { name = ''; }
  if (!name || /[\\\p{Cc}]/u.test(name) || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(name)) {
    issue('invalid-link', '详情必须使用相对于索引的本地文件路径。'); return;
  }
  // With a symlink before '..', lexical and OS traversal can disagree. Leading
  // '../' from the already-verified index directory remains unambiguous.
  if (name.replace(/^(?:(?:\.|\.\.)\/)+/, '').split('/').includes('..')) {
    issue('invalid-link', '详情路径含有含义不明确的中段上级跳转。'); return;
  }
  const target = path.resolve(dir, name);
  if (!inside(root, target)) { issue('outside-root', '详情路径超出工作区。'); return; }
  if (!local && hiddenPath.test(relative(root, target))) { issue('private-link', '共享索引引用了私有入口。'); return; }
  try {
    const resolved = await realpath(target);
    if (!inside(root, resolved)) { issue('outside-root', '详情实际路径超出工作区。'); return; }
    if (!local && hiddenPath.test(relative(root, resolved))) { issue('private-link', '详情实际指向私有入口。'); return; }
    if (!(await stat(resolved)).isFile()) throw new Error();
    await access(resolved, fs.R_OK); // Do not open, read, or return any detail body.
    return resolved;
  } catch { issue('unreadable-link', '详情不存在、不可读或不是普通文件。'); }
}

async function checkEntry(root, dir, item, local, seen, issue) {
  if (item.body.length > MAX_ENTRY) { issue('entry-too-large', '条目太大，未解析；请精简后再检查。'); return; }
  const {targets, visible} = parseLinks(item.body);
  const priority = /^`?\[(P[012])\]`?(?=\s|$)/.exec(visible);
  if (!priority) issue('invalid-priority', '条目须以 P0、P1 或 P2 等级标签开头。');
  let summary = visible.slice(priority?.[0].length || 0).trim();
  const date = datePattern.exec(summary);
  if (!date) issue('missing-date', '缺少核实日期（YYYY-MM-DD）。');
  else {
    if (!validDate(date)) issue('invalid-date', '核实日期或带时区的时间戳无效。');
    let start = date.index, end = start + date[0].length;
    const brackets = {'（':'）', '(' : ')', '[':']', '`':'`'};
    if (start > 0 && end < summary.length && brackets[summary[start-1]] === summary[end]) { start--; end++; }
    summary = (summary.slice(0, start) + summary.slice(end)).trim();
  }
  // Only the colon separating a marked-up title and its body is scaffolding;
  // punctuation inside the title or body still counts toward the 200 code points.
  summary = summary.replace(/^(\*\*[^*]+\*\*|__[^_]+__)\s*[:：]\s*/u, '$1');
  const count = [...plain(summary)].length;
  if (!count) issue('empty-summary', '缺少主题和结论。');
  if (count > 200) issue('summary-too-long', '主题与摘要共 ' + count + ' 个 Unicode 字符，上限为 200。');
  if (!targets.length) issue('missing-link', '缺少指向详情的 Markdown 相对链接。');
  const linkKeys = [];
  const privateRef = !local && privateMention.test(item.body);
  let reportedPrivate = false;
  const targetIssue = (code, message) => {
    if (code === 'private-link') { if (reportedPrivate) return; reportedPrivate = true; }
    issue(code, message);
  };
  if (privateRef) targetIssue('private-link', '共享条目包含私有路径。');
  for (const target of targets) {
    const resolved = await checkTarget(root, dir, target, local, targetIssue);
    if (resolved) linkKeys.push('link:' + resolved);
  }
  const title = /\*\*([^*]+)\*\*/.exec(summary)?.[1] || plain(summary);
  const keys = ['title:' + title.normalize('NFC').toLowerCase().replace(/\s+/g,' ').trim(), ...linkKeys];
  if (keys.some(k => seen.has(k))) issue('duplicate-candidate', '已出现相同主题或详情入口；请复核，不自动合并。', 'warning');
  for (const k of keys) seen.add(k);
}

/** Read-only diagnostic. Host facts are optional; raw file bytes are not prompt bytes. */
export async function checkMemory(root, options = {}) {
  const {chainEnabled: enabled = null, budgetBytes = null, truncated = null} = options;
  if ((enabled !== null && typeof enabled !== 'boolean') || (truncated !== null && typeof truncated !== 'boolean') ||
      (budgetBytes !== null && (!Number.isSafeInteger(budgetBytes) || budgetBytes < 0))) throw new TypeError('指令链选项无效。');
  const dirs = await scopes(root, options.cwd === undefined && typeof root === 'string' ? path.resolve(root) : options.cwd);
  const files = [], issues = [], seen = new Set();
  let omittedIssues = 0, indexBytes = 0, overBudget = false;
  function add(file, line, code, message, severity = 'error') {
    if (issues.length < MAX_ISSUES) issues.push({file, line, code, message, severity});
    else omittedIssues++;
  }
  for (const dir of dirs) for (const name of names) {
    const filename = path.join(dir, name), local = name === names[1];
    const file = relative(dirs[0], filename).replace(/[\p{Cc}\p{Cf}]/gu, '�');
    let handle;
    try {
      let info;
      try { info = await lstat(filename); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      if (!info.isFile() || await realpath(filename) !== filename) {
        add(file, 1, 'unsafe-index', '索引不是普通文件或经过符号链接；未读取。'); continue;
      }
      handle = await open(filename, fs.O_RDONLY | (fs.O_NOFOLLOW || 0) | (fs.O_NONBLOCK || 0));
      const opened = await handle.stat();
      if (!opened.isFile() || info.dev !== opened.dev || info.ino !== opened.ino || await realpath(filename) !== filename) {
        add(file, 1, 'unsafe-index', '索引在打开时发生变化；未读取。'); continue;
      }
      const record = {file, kind: local ? 'local' : 'shared', bytes: opened.size, entries: 0};
      files.push(record);
      indexBytes += opened.size;
      if (!overBudget && budgetBytes !== null && indexBytes > budgetBytes) {
        add(file, 1, 'over-budget', '作用域内索引原始字节累计已超过已知预算；字节数不代表实际加载状态。', 'warning'); overBudget = true;
      }
      if (opened.size > MAX_INDEX) { add(file, 1, 'index-too-large', '索引超过只读检查大小上限；未解析。'); continue; }
      // Bounded positional reads, even if another program appends to the file.
      const data = Buffer.alloc(opened.size);
      let offset = 0;
      while (offset < data.length) {
        const {bytesRead} = await handle.read(data, offset, data.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      if (offset !== opened.size || (await handle.stat()).mtimeMs !== opened.mtimeMs) {
        add(file, 1, 'index-changed', '索引在读取期间发生变化；请重试。'); continue;
      }
      const text = new TextDecoder('utf-8', {fatal:true}).decode(data);
      for (const item of entries(text, (line, num) => {
        if (!local && privateMention.test(line)) add(file, num, 'private-link', '共享索引包含私有路径。');
      })) {
        record.entries++;
        await checkEntry(dirs[0], dir, item, local, seen, (code, message, severity) => add(file, item.line, code, message, severity));
      }
    } catch { add(file, 1, 'unreadable-index', '无法作为 UTF-8 普通文件读取索引。'); }
    finally { await handle?.close(); }
  }
  if (enabled === false) add(names[0], 1, 'chain-disabled', '宿主已禁用指令链；不能依赖自动加载。', 'warning');
  if (truncated === true) add(names[0], 1, 'chain-truncated', '宿主报告指令链有截断；不能依赖完整加载。', 'warning');
  return {files, issues, chain: {enabled, budgetBytes, indexBytes, truncated}, omittedIssues};
}
