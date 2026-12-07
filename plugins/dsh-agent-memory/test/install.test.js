import test from 'node:test'; import assert from 'node:assert/strict'; import {addPatch} from '../install.js';
test('empty profile, preserved comment and idempotency',()=>{const s=addPatch('# header\n[]\n');assert.match(s,/^# header\n- insert:/);assert.equal(addPatch(s),s)});
test('preserves unrelated rows and does not overwrite existing options',()=>{const p='- id: other\n  config: {}\n';assert.ok(addPatch(p).startsWith(p));const q='- insert:\n    - id: custom\n      name: dsh-agent-memory\n      config: {enabled: false}\n';assert.equal(addPatch(q),q)});
test('refuses conflicting id or unknown document',()=>{assert.throws(()=>addPatch('- id: dsh-agent-memory\n  name: other'));assert.throws(()=>addPatch('{}'))});
