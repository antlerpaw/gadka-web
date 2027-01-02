import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('var DRAFT_STORAGE_KEY'), html.indexOf('\nload();\npollTimer'));
const flush = () => new Promise(resolve => setImmediate(resolve));
function setup(initial = {}, fetch = async () => ({ok: true, json: async () => ({})}), broken = false) {
  const data = new Map(Object.entries(initial)), elements = {}, statuses = [];
  function element(id) { return elements[id] ||= {value: '', disabled: false, listeners: {}, addEventListener(name, fn) { this.listeners[name] = fn; }, select() {}}; }
  const storage = {getItem(key) { if (broken) throw Error(); return data.get(key) || null; }, setItem(key, value) { if (broken) throw Error(); data.set(key, value); }, removeItem(key) { if (broken) throw Error(); data.delete(key); }};
  const ctx = {draftEl: element('draft'), tokenEl: element('token'), localStorage: storage, document: {getElementById: element, execCommand() {}}, navigator: {}, window: {open() {}}, setStatus: text => statuses.push(text), fetch, API: 'https://api.example', CHANNEL: 'https://example.com', load() {}, etag: '', lastIds: ''};
  vm.createContext(ctx); vm.runInContext(code, ctx);
  return {ctx, data, statuses, elements};
}

test('draft survives reload, preserves whitespace, and clearing removes it', () => {
  const a = setup(); a.ctx.draftEl.value = '  tekst\n'; a.ctx.draftEl.listeners.input();
  const b = setup(Object.fromEntries(a.data)); assert.equal(b.ctx.draftEl.value, '  tekst\n');
  b.ctx.draftEl.value = ''; b.ctx.draftEl.listeners.input(); assert.equal(b.data.has('gadka-draft-v1'), false);
});

test('successful send clears an unchanged draft but failed send retains it', async () => {
  const a = setup({'gadka-token': 'token', 'gadka-draft-v1': 'tekst'});
  a.ctx.send(); await flush(); assert.equal(a.ctx.draftEl.value, ''); assert.equal(a.data.has('gadka-draft-v1'), false);
  const b = setup({'gadka-token': 'token', 'gadka-draft-v1': 'tekst'}, async () => ({ok: false, status: 500, json: async () => ({})}));
  b.ctx.send(); await flush(); assert.equal(b.ctx.draftEl.value, 'tekst'); assert.equal(b.data.get('gadka-draft-v1'), 'tekst');
});

test('editing during a send preserves the new draft and duplicate sends are blocked', async () => {
  let resolve, calls = 0;
  const a = setup({'gadka-token': 'token', 'gadka-draft-v1': 'pierwszy'}, () => { calls++; return new Promise(r => { resolve = r; }); });
  a.ctx.send(); a.ctx.draftEl.value = 'kolejny'; a.ctx.draftEl.listeners.input(); a.ctx.send();
  resolve({ok: true, json: async () => ({})}); await flush();
  assert.equal(calls, 1); assert.equal(a.ctx.draftEl.value, 'kolejny'); assert.equal(a.data.get('gadka-draft-v1'), 'kolejny');
});

test('unavailable storage leaves editing usable and reports failed persistence', () => {
  const a = setup({}, undefined, true); a.ctx.draftEl.value = 'tekst'; a.ctx.draftEl.listeners.input();
  assert.equal(a.ctx.draftEl.value, 'tekst'); assert.match(a.statuses.at(-1), /Nie udało się zapisać szkicu/);
});
