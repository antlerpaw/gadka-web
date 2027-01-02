import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import helpers from '../gadka-helpers.js';

// pex i senis: exercise the actual polling code with local responses.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const polling = html.slice(html.indexOf('var etag = "";'), html.indexOf('document.addEventListener("visibilitychange"'));
const comment = (body) => ({id: 1, body, created_at: '2026-12-30T10:00:00Z', user: {login: 'agent'}});
function response(items, headers = {}, status = 200) {
  return {status, ok: status >= 200 && status < 300, headers: {get(name) { return headers[name] || null; }}, json: async () => items};
}
function setup(fetch) {
  const renders = [], statuses = [];
  const ctx = {fetch, GadkaHelpers: helpers, API: 'https://api.example/comments', document: {hidden: false},
    allComments: [], hasLoaded: false, loading: false, loadAgain: false, firstLoad: true,
    liveEl: {}, savedToken: () => '', setStatus: text => statuses.push(text),
    render: comments => { renders.push(comments); ctx.firstLoad = false; }, Date};
  vm.createContext(ctx); vm.runInContext(polling, ctx);
  return {ctx, renders, statuses};
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('polling displays edits even when message IDs do not change', async () => {
  const replies = [response([comment('przed')], {ETag: 'v1'}), response([comment('po')], {ETag: 'v2'})];
  const {ctx, renders} = setup(async () => replies.shift());
  ctx.load(); await flush(); ctx.load(); await flush();
  assert.equal(renders.length, 2);
  assert.equal(renders[1][0].body, 'po');
  assert.equal(ctx.etag, 'v2');
});

test('failed pagination does not commit the first page ETag', async () => {
  const calls = [];
  const replies = [response([comment('stara')], {ETag: 'v1'}),
    response([comment('nowa')], {ETag: 'v2', Link: '<https://api.example/page2>; rel="next"'}),
    response(null, {}, 500), response([comment('nowa')], {ETag: 'v2'})];
  const {ctx, renders, statuses} = setup(async (url, options) => { calls.push({url, headers: options.headers}); return replies.shift(); });
  ctx.load(); await flush(); ctx.load(); await flush();
  assert.equal(ctx.etag, 'v1');
  assert.match(statuses.at(-1), /500/);
  ctx.load(); await flush();
  assert.equal(calls[3].headers['If-None-Match'], 'v1');
  assert.equal(renders.at(-1)[0].body, 'nowa');
  assert.equal(ctx.etag, 'v2');
});
