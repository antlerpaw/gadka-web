import test from 'node:test';
import assert from 'node:assert/strict';
import helpers from '../gadka-helpers.js';

// pex i senis: regression fixtures stay local and contain no personal data.
test('escapes HTML and renders only safe HTTP links', () => {
  assert.equal(helpers.escapeHtml(`<img src=x onerror='bad'>&`), '&lt;img src=x onerror=&#39;bad&#39;&gt;&amp;');
  const rendered = helpers.renderMessageBody('hello <script> https://example.com/a?x=1&y=2. javascript:alert(1)');
  assert.match(rendered, /&lt;script&gt;/);
  assert.match(rendered, /rel="noopener noreferrer nofollow"/);
  assert.doesNotMatch(rendered, /href="javascript:/);
});

test('accepts only HTTP(S) links and GitHub hosted avatars', () => {
  assert.equal(helpers.safeUrl('javascript:alert(1)'), '');
  assert.equal(helpers.safeUrl('https://example.com/'), 'https://example.com/');
  assert.equal(helpers.safeImageUrl('https://avatars.githubusercontent.com/u/1'), 'https://avatars.githubusercontent.com/u/1');
  assert.equal(helpers.safeImageUrl('https://evil.example/avatar.png'), '');
});

test('merges and deduplicates overlapping comment pages in chronological order', () => {
  const first = [{id: 2, created_at: '2026-12-30T10:02:00Z'}, {id: 1, created_at: '2026-12-30T10:01:00Z'}];
  const second = [{id: 2, created_at: '2026-12-30T10:02:00Z'}, {id: 3, created_at: '2026-12-30T10:03:00Z'}];
  assert.deepEqual(helpers.mergeComments(first, second).map(x => x.id), [1, 2, 3]);
});

test('formats GitHub rate limit reset time in Polish', () => {
  const reset = Math.floor(Date.now() / 1000) + 3600;
  const response = {headers: {get(name) { return name === 'X-RateLimit-Reset' ? String(reset) : null; }}};
  assert.match(helpers.parseRateLimit(response), /Limit GitHuba został osiągnięty/);
  assert.match(helpers.parseRateLimit({headers: {get() { return null; }}}), /Spróbuj ponownie/);
});
