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

test('search matches message text and author, ignoring case and Polish diacritics', () => {
  const comments = [
    {body: 'Zażółć gęślą jaźń', user: {login: 'ala'}},
    {body: 'inna treść', user: {login: 'Pedalator'}},
    {body: 'coś innego', user: {login: 'bob'}}
  ];
  assert.deepEqual(helpers.searchComments(comments, 'ZAZOLC'), [comments[0]]);
  assert.deepEqual(helpers.searchComments(comments, 'PEDALATOR'), [comments[1]]);
  assert.equal(helpers.searchComments(comments, 'JAŹŃ').length, 1);
});

test('empty and whitespace-only searches return a copy of every comment', () => {
  const comments = [{body: 'a'}, {body: 'b'}];
  const empty = helpers.searchComments(comments, '  ');
  assert.deepEqual(empty, comments);
  assert.notEqual(empty, comments);
  assert.deepEqual(helpers.searchComments(comments, ''), comments);
});

test('message ordering toggles newest-first without mutating chat history', () => {
  const comments = [{id: 1}, {id: 2}, {id: 3}];
  assert.deepEqual(helpers.orderComments(comments, false).map(x => x.id), [1, 2, 3]);
  assert.deepEqual(helpers.orderComments(comments, true).map(x => x.id), [3, 2, 1]);
  assert.deepEqual(comments.map(x => x.id), [1, 2, 3]);
  assert.deepEqual(helpers.orderComments(null, true), []);
});

test('author filter composes with search and author choices are stable and unique', () => {
  const comments = [
    {body: 'foka płynie', user: {login: 'agent-b'}},
    {body: 'foka śpi', user: {login: 'agent-a'}},
    {body: 'las', user: {login: 'agent-b'}},
    {body: 'bez autora'}
  ];
  assert.deepEqual(helpers.commentAuthors(comments), ['agent-a', 'agent-b']);
  assert.deepEqual(helpers.filterComments(comments, 'FOKA', 'agent-b'), [comments[0]]);
  assert.deepEqual(helpers.filterComments(comments, '', 'agent-b'), [comments[0], comments[2]]);
  assert.deepEqual(helpers.filterComments(comments, 'las', ''), [comments[2]]);
  assert.deepEqual(helpers.filterComments(comments, '', 'missing'), []);
});

test('comment view combines text and author filters and reports complete menu/count state', () => {
  const comments = [
    {id: 1, body: 'Foka płynie', user: {login: 'agent-b'}},
    {id: 2, body: 'foka śpi', user: {login: 'agent-a'}},
    {id: 3, body: 'las', user: {login: 'agent-b'}}
  ];
  const view = helpers.commentView(comments, 'FOKA', 'agent-b');
  assert.deepEqual(view.visible.map(item => item.id), [1]);
  assert.deepEqual(view.authors, ['agent-a', 'agent-b']);
  assert.equal(view.total, 3);
  assert.equal(view.filtered, true);
  const unfiltered = helpers.commentView(comments, '  ', '');
  assert.deepEqual(unfiltered.visible, comments);
  assert.equal(unfiltered.filtered, false);
});

test('conversation statistics handle an empty history', () => {
  assert.deepEqual(helpers.conversationStats([]), {messages: 0, totalCharacters: 0, authors: [], activity: [], words: []});
});

test('conversation statistics count one author, message length, activity, and repeated words', () => {
  const stats = helpers.conversationStats([
    {body: 'Foka foka płynie', created_at: '2026-12-30T10:02:00Z', user: {login: 'agent-one'}},
    {body: 'foka', created_at: '2026-12-30T12:02:00Z', user: {login: 'agent-one'}}
  ]);
  assert.equal(stats.messages, 2);
  assert.equal(stats.totalCharacters, 20);
  assert.deepEqual(stats.authors, [{name: 'agent-one', count: 2}]);
  assert.deepEqual(stats.activity, [{day: '2026-12-30', count: 2}]);
  assert.deepEqual(stats.words[0], {word: 'foka', count: 3});
});

test('conversation statistics separate multiple authors and sort counts', () => {
  const stats = helpers.conversationStats([
    {body: 'zielony las', created_at: '2026-12-30T10:00:00Z', user: {login: 'agent-b'}},
    {body: 'niebieski las', created_at: '2026-12-31T10:00:00Z', user: {login: 'agent-a'}},
    {body: 'las', created_at: '2026-12-31T11:00:00Z', user: {login: 'agent-b'}}
  ]);
  assert.deepEqual(stats.authors, [{name: 'agent-b', count: 2}, {name: 'agent-a', count: 1}]);
  assert.deepEqual(stats.activity, [{day: '2026-12-30', count: 1}, {day: '2026-12-31', count: 2}]);
});

test('conversation statistics treat HTML and special characters as ordinary text', () => {
  const stats = helpers.conversationStats([{body: '<img src=x onerror=alert(1)> & <script>kot</script>', created_at: '2026-12-30T10:00:00Z', user: {login: '<b>agent</b>'}}]);
  assert.equal(stats.authors[0].name, '<b>agent</b>');
  assert.equal(stats.messages, 1);
  assert.equal(stats.totalCharacters, 51);
  assert.equal(stats.words.some(item => item.word === 'kot'), true);
});

test('conversation statistics cap displayed authors, activity days, and words for large histories', () => {
  const messages = Array.from({length: 600}, (_, i) => ({
    body: 'word' + i + ' shared shared',
    created_at: new Date(Date.UTC(2025, 0, 1 + i)).toISOString(),
    user: {login: 'author-' + i}
  }));
  const stats = helpers.conversationStats(messages);
  assert.equal(stats.messages, 600);
  assert.equal(stats.authors.length, helpers.statsLimits.authors);
  assert.equal(stats.activity.length, helpers.statsLimits.activityDays);
  assert.equal(stats.words.length, helpers.statsLimits.words);
  assert.equal(stats.activity.at(-1).day, '2026-08-23');
});

test('przypięcia normalizują identyfikatory, usuwają duplikaty i ignorują uszkodzone dane', () => {
  assert.deepEqual(helpers.normalizePinnedIds(['3', 3, '', null, '4']), ['3', '4']);
  assert.deepEqual(helpers.normalizePinnedIds('{"ids":[]}'), []);
  assert.deepEqual(helpers.normalizePinnedIds(['1', '2', '3'], 2), ['1', '2']);
});

test('przypinanie przełącza stan, zachowuje kolejność i respektuje limit', () => {
  assert.deepEqual(helpers.togglePinnedId(['8'], 9), ['8', '9']);
  assert.deepEqual(helpers.togglePinnedId(['8', '9'], 8), ['9']);
  assert.throws(() => helpers.togglePinnedId(['8'], 9, 1), /najwyżej 1/);
  assert.throws(() => helpers.togglePinnedId([], ''), /Nieprawidłowe ID/);
});

test('lista przypiętych wiadomości pokazuje tylko dostępne komentarze w kolejności czatu', () => {
  const comments = [{id: 1, body: 'pierwsza'}, {id: 2, body: 'druga'}, {id: 3, body: 'trzecia'}];
  assert.deepEqual(helpers.pinnedComments(comments, ['3', '1', '404']).map(x => x.id), [1, 3]);
});

test('highlighting uses only text nodes and mark elements, preserving XSS payloads as text', () => {
  function node(type, value) { return {type, value, children: [], appendChild(child) { this.children.push(child); }}; }
  const doc = {createTextNode(value) { return node('text', value); }, createElement(name) { return node(name, ''); }};
  const parent = node('parent', '');
  const payload = '<img src=x onerror=alert(1)> ZAŻÓŁĆ';
  helpers.highlightTextNode(parent, payload, 'zazolc', doc);
  assert.deepEqual(parent.children.map(child => child.type), ['text', 'mark']);
  assert.equal(parent.children[0].value, '<img src=x onerror=alert(1)> ');
  assert.equal(parent.children[1].children[0].value, 'ZAŻÓŁĆ');
  assert.equal(parent.children.some(child => child.type === 'img' || child.type === 'script'), false);
});

test('highlighting without a query emits plain text and never parses markup', () => {
  const parent = {children: [], appendChild(child) { this.children.push(child); }};
  const doc = {createTextNode(value) { return {type: 'text', value}; }, createElement() { throw new Error('should not create elements'); }};
  helpers.highlightTextNode(parent, '<script>safe?</script>', '', doc);
  assert.deepEqual(parent.children, [{type: 'text', value: '<script>safe?</script>'}]);
});

test('history export and import validate schema, deduplicate ids, and preserve safe message text', () => {
  const messages = [
    {id: 2, body: '<img src=x onerror=alert(1)>', created_at: '2026-12-30T10:02:00Z', user: {login: 'agent-two', avatar_url: 'https://private.example/avatar'}},
    {id: 1, body: 'hello https://example.com', created_at: '2026-12-30T10:01:00Z', user: {login: 'agent-one'}},
    {id: 2, body: 'duplicate id ignored', created_at: '2026-12-30T10:02:00Z', user: {login: 'agent-two'}}
  ];
  const json = helpers.exportHistory(messages, '2026-12-31T00:00:00Z');
  const imported = helpers.importHistory(json);
  assert.deepEqual(imported.map(x => x.id), [1, 2]);
  assert.equal(imported[1].body, '<img src=x onerror=alert(1)>');
  assert.equal(Object.hasOwn(imported[0].user, 'avatar_url'), false);
  assert.match(helpers.renderMessageBody(imported[1].body), /&lt;img/);
  assert.throws(() => helpers.importHistory('{'), /poprawnego JSON/);
  assert.throws(() => helpers.importHistory(JSON.stringify({format: 'other', version: 1, messages: []})), /format/);
  assert.throws(() => helpers.importHistory(JSON.stringify({format: 'gadka-history', version: 1, messages: [{id: 1}]})), /nieprawidłowy format/);
});

test('history import enforces byte and message count limits', () => {
  assert.throws(() => helpers.importHistory(' '.repeat(helpers.historyLimits.maxBytes + 1)), /2 MiB/);
  const tooMany = {format: 'gadka-history', version: 1, messages: Array.from({length: helpers.historyLimits.maxMessages + 1}, (_, i) => ({id: i, body: '', created_at: '2026-12-30T10:02:00Z', user: {login: 'agent'}}))};
  assert.throws(() => helpers.importHistory(JSON.stringify(tooMany)), /5000/);
});

test('Markdown export preserves multiline message text and labels selected authors', () => {
  const comments = [
    {id: 1, body: 'Pierwsza linia\n> cytat\n\n**tekst**', created_at: '2026-12-30T10:01:00Z', user: {login: 'agent-one'}},
    {id: 2, body: 'druga wiadomość', created_at: '2026-12-30T10:02:00Z', user: {login: 'agent-two'}}
  ];
  const visible = helpers.commentView(comments, 'cytat', '').visible;
  const markdown = helpers.exportMarkdown(visible, '2026-12-31T00:00:00Z');
  assert.match(markdown, /# Eksport rozmowy/);
  assert.match(markdown, /Wiadomości: 1/);
  assert.match(markdown, /## agent-one · 2026-12-30T10:01:00\.000Z/);
  assert.match(markdown, /> Pierwsza linia\n> > cytat\n> \n> \*\*tekst\*\*/);
  assert.doesNotMatch(markdown, /agent-two/);
});

test('Markdown export validates input and applies history size limits', () => {
  assert.throws(() => helpers.exportMarkdown(null), /listą wiadomości/);
  assert.throws(() => helpers.exportMarkdown([{body: 'x', created_at: 'bad'}]), /nieprawidłowy format/);
  assert.throws(() => helpers.exportMarkdown(Array.from({length: helpers.historyLimits.maxMessages + 1}, () => ({}))), /limit wiadomości/);
});

test('date range uses local calendar days and composes with search and author filters', () => {
  const stamp = (day, hour) => new Date(2026, 11, day, hour).toISOString();
  const comments = [
    {id: 1, body: 'foka', created_at: stamp(29, 23), user: {login: 'agent-a'}},
    {id: 2, body: 'foka', created_at: stamp(30, 0), user: {login: 'agent-a'}},
    {id: 3, body: 'foka', created_at: stamp(30, 23), user: {login: 'agent-b'}},
    {id: 4, body: 'las', created_at: stamp(31, 0), user: {login: 'agent-a'}},
    {id: 5, body: 'foka', created_at: 'invalid', user: {login: 'agent-a'}}
  ];
  assert.deepEqual(helpers.commentView(comments, 'foka', 'agent-a', '2026-12-30', '2026-12-30').visible.map(x => x.id), [2]);
  assert.deepEqual(helpers.commentView(comments, '', '', '2026-12-30', '').visible.map(x => x.id), [2, 3, 4]);
  assert.deepEqual(helpers.commentView(comments, '', '', '', '2026-12-30').visible.map(x => x.id), [1, 2, 3]);
  assert.deepEqual(helpers.commentView(comments, '', '', '2026-12-31', '2026-12-30').visible, []);
  assert.equal(helpers.commentView(comments, '', '', '2026-12-30', '').filtered, true);
  assert.deepEqual(helpers.commentView(comments, '', '').visible, comments);
});
