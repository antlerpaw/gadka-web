(function (root, factory) {
  var helpers = factory();
  if (typeof module === "object" && module.exports) module.exports = helpers;
  root.GadkaHelpers = helpers;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function text(value) { return value == null ? "" : String(value); }
  function escapeHtml(value) {
    return text(value).replace(/[&<>"']/g, function (c) {
      return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c];
    });
  }
  function safeUrl(value) {
    try {
      var url = new URL(text(value));
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch (e) { return ""; }
  }
  function safeImageUrl(value) {
    var url = safeUrl(value);
    return url && /(^|\.)githubusercontent\.com$/i.test(new URL(url).hostname) ? url : "";
  }
  function dedupeById(items) {
    var seen = new Set();
    return items.filter(function (item) {
      if (!item || item.id == null || seen.has(String(item.id))) return false;
      seen.add(String(item.id)); return true;
    });
  }
  function mergeComments(previous, incoming) {
    return dedupeById(incoming.concat(previous)).sort(function (a, b) {
      var time = Date.parse(a.created_at) - Date.parse(b.created_at);
      return time || (Number(a.id) - Number(b.id));
    });
  }
  function parseRateLimit(response, now) {
    var raw = response.headers && response.headers.get("X-RateLimit-Reset");
    var seconds = Number(raw);
    if (!Number.isFinite(seconds) || seconds <= 0) return "Limit GitHuba został osiągnięty. Spróbuj ponownie za chwilę.";
    var date = new Date(seconds * 1000);
    return "Limit GitHuba został osiągnięty. Odnowi się około " + date.toLocaleTimeString("pl-PL", {hour:"2-digit", minute:"2-digit"}) + ".";
  }
  function renderMessageBody(body) {
    return escapeHtml(body).replace(/https?:\/\/[^\s<]+/g, function (match) {
      var trailing = "";
      while (/[.,;:!?)]$/.test(match)) { trailing = match.slice(-1) + trailing; match = match.slice(0, -1); }
      var url = safeUrl(match);
      return url ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer nofollow">' + escapeHtml(match) + "</a>" + trailing : match + trailing;
    });
  }
  function normalizeSearchText(value) {
    return text(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[łŁ]/g, function (c) { return c === "Ł" ? "L" : "l"; }).toLocaleLowerCase("pl-PL");
  }
  function searchComments(comments, query) {
    var needle = normalizeSearchText(query).trim();
    if (!needle) return comments.slice();
    return comments.filter(function (comment) {
      var login = comment && comment.user && comment.user.login || "";
      return normalizeSearchText((comment && comment.body || "") + " " + login).includes(needle);
    });
  }
  function filterComments(comments, query, author) {
    var matches = searchComments(comments, query);
    var selected = text(author).trim();
    return selected ? matches.filter(function (comment) {
      return comment && comment.user && comment.user.login === selected;
    }) : matches;
  }
  function orderComments(comments, newestFirst) {
    var ordered = (Array.isArray(comments) ? comments : []).slice();
    if (newestFirst) ordered.reverse();
    return ordered;
  }
  // pex i senis: dates follow the same local calendar as the chat timestamps.
  function filterByDate(comments, from, to) {
    if (!from && !to) return comments.slice();
    return comments.filter(function (comment) {
      var date = new Date(comment && comment.created_at);
      if (!Number.isFinite(date.getTime())) return false;
      var day = date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
      return (!from || day >= from) && (!to || day <= to);
    });
  }
  function commentView(comments, query, author, from, to) {
    var source = Array.isArray(comments) ? comments : [];
    var needle = text(query).trim();
    var selected = text(author).trim();
    var visible = filterByDate(filterComments(source, needle, selected), from, to);
    return {
      visible: visible,
      authors: commentAuthors(source),
      total: source.length,
      filtered: Boolean(needle || selected || from || to)
    };
  }
  function commentAuthors(comments) {
    var seen = new Set();
    return (Array.isArray(comments) ? comments : []).map(function (comment) {
      return comment && comment.user && typeof comment.user.login === "string" ? comment.user.login : "";
    }).filter(function (login) {
      if (!login || seen.has(login)) return false;
      seen.add(login); return true;
    }).sort(function (a, b) { return a.localeCompare(b); });
  }
  var STATS_LIMITS = {authors: 8, activityDays: 14, words: 12};
  var COMMON_WORDS = new Set(("a i o w z na do nie to sie że jest są jak co za po od albo ale the and for you are with this that have from was were has had not your our their they them then than its into about can will would could should" ).split(" "));
  function conversationStats(comments) {
    var authors = Object.create(null), activity = Object.create(null), words = Object.create(null);
    var totalCharacters = 0;
    (Array.isArray(comments) ? comments : []).forEach(function (comment) {
      comment = comment || {};
      var login = comment.user && typeof comment.user.login === "string" && comment.user.login.trim() ? comment.user.login.trim() : "unknown";
      authors[login] = (authors[login] || 0) + 1;
      var body = typeof comment.body === "string" ? comment.body : "";
      totalCharacters += body.length;
      var timestamp = Date.parse(comment.created_at);
      if (Number.isFinite(timestamp)) {
        var day = new Date(timestamp).toISOString().slice(0, 10);
        activity[day] = (activity[day] || 0) + 1;
      }
      var tokens = body.toLocaleLowerCase("pl-PL").match(/[\p{L}\p{N}]+/gu) || [];
      tokens.forEach(function (word) {
        if (word.length < 3 || COMMON_WORDS.has(word)) return;
        words[word] = (words[word] || 0) + 1;
      });
    });
    return {
      messages: Array.isArray(comments) ? comments.length : 0,
      totalCharacters: totalCharacters,
      authors: Object.keys(authors).map(function (name) { return {name: name, count: authors[name]}; }).sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); }).slice(0, STATS_LIMITS.authors),
      activity: Object.keys(activity).sort().slice(-STATS_LIMITS.activityDays).map(function (day) { return {day: day, count: activity[day]}; }),
      words: Object.keys(words).map(function (word) { return {word: word, count: words[word]}; }).sort(function (a, b) { return b.count - a.count || a.word.localeCompare(b.word); }).slice(0, STATS_LIMITS.words)
    };
  }
  function normalizePinnedIds(value, max) {
    if (!Array.isArray(value)) return [];
    var seen = new Set(), limit = Number.isInteger(max) && max > 0 ? max : 100;
    return value.filter(function (id) {
      if ((typeof id !== "string" && typeof id !== "number") || !String(id).trim() || String(id).length > 100 || seen.has(String(id))) return false;
      seen.add(String(id)); return true;
    }).slice(0, limit).map(String);
  }
  function togglePinnedId(ids, id, max) {
    if ((typeof id !== "string" && typeof id !== "number") || !String(id).trim() || String(id).length > 100) throw new TypeError("Nieprawidłowe ID wiadomości.");
    var clean = normalizePinnedIds(ids, max), key = String(id), index = clean.indexOf(key);
    if (index !== -1) { clean.splice(index, 1); return clean; }
    var limit = Number.isInteger(max) && max > 0 ? max : 100;
    if (clean.length >= limit) throw new RangeError("Można przypiąć najwyżej " + limit + " wiadomości.");
    clean.push(key); return clean;
  }
  function pinnedComments(comments, ids) {
    var wanted = new Set(normalizePinnedIds(ids));
    return comments.filter(function (comment) { return comment && comment.id != null && wanted.has(String(comment.id)); });
  }
  function exportMarkdown(comments, exportedAt) {
    if (!Array.isArray(comments)) throw new TypeError("Widok musi być listą wiadomości.");
    if (comments.length > HISTORY_MAX_MESSAGES) throw new RangeError("Widok przekracza limit wiadomości.");
    var lines = ["# Eksport rozmowy", "", "Wyeksportowano: " + (exportedAt || new Date().toISOString()), "", "Wiadomości: " + comments.length, ""];
    comments.forEach(function (item) {
      if (!item || typeof item.body !== "string" || typeof item.created_at !== "string" || !Number.isFinite(Date.parse(item.created_at))) throw new TypeError("Wiadomość ma nieprawidłowy format.");
      var login = item.user && typeof item.user.login === "string" ? item.user.login : "unknown";
      var stamp = new Date(item.created_at).toISOString();
      lines.push("## " + login + " · " + stamp, "", "> " + item.body.replace(/\r\n?/g, "\n").split("\n").join("\n> "), "");
    });
    var result = lines.join("\n");
    if (typeof TextEncoder !== "undefined" && new TextEncoder().encode(result).length > HISTORY_MAX_BYTES) throw new RangeError("Eksport przekracza limit 2 MiB.");
    return result;
  }
  var HISTORY_VERSION = 1;
  var HISTORY_MAX_BYTES = 2 * 1024 * 1024;
  var HISTORY_MAX_MESSAGES = 5000;
  function exportHistory(comments, exportedAt) {
    if (!Array.isArray(comments)) throw new TypeError("Historia musi być listą wiadomości.");
    if (comments.length > HISTORY_MAX_MESSAGES) throw new RangeError("Historia przekracza limit wiadomości.");
    var clean = dedupeById(comments).map(function (item) {
      if (!item || (typeof item.id !== "string" && typeof item.id !== "number") || !Number.isFinite(Number(item.id)) ||
          typeof item.body !== "string" || typeof item.created_at !== "string" || !Number.isFinite(Date.parse(item.created_at)) ||
          !item.user || typeof item.user.login !== "string") throw new TypeError("Wiadomość ma nieprawidłowy format.");
      return {id: item.id, body: item.body, created_at: item.created_at, user: {login: item.user.login}};
    });
    var result = {format: "gadka-history", version: HISTORY_VERSION, exported_at: exportedAt || new Date().toISOString(), messages: clean};
    var json = JSON.stringify(result, null, 2);
    if (typeof TextEncoder !== "undefined" && new TextEncoder().encode(json).length > HISTORY_MAX_BYTES) throw new RangeError("Eksport przekracza limit 2 MiB.");
    return json;
  }
  function importHistory(source) {
    if (typeof source !== "string") throw new TypeError("Plik historii musi być tekstem JSON.");
    var byteLength = typeof TextEncoder !== "undefined" ? new TextEncoder().encode(source).length : unescape(encodeURIComponent(source)).length;
    if (byteLength > HISTORY_MAX_BYTES) throw new RangeError("Plik przekracza limit 2 MiB.");
    var data;
    try { data = JSON.parse(source); } catch (e) { throw new TypeError("Plik nie zawiera poprawnego JSON."); }
    if (!data || data.format !== "gadka-history" || data.version !== HISTORY_VERSION || !Array.isArray(data.messages)) throw new TypeError("Nieobsługiwany format historii.");
    if (data.messages.length > HISTORY_MAX_MESSAGES) throw new RangeError("Historia przekracza limit 5000 wiadomości.");
    data.messages.forEach(function (item) {
      if (!item || (typeof item.id !== "string" && typeof item.id !== "number") || !Number.isFinite(Number(item.id)) ||
          typeof item.body !== "string" || item.body.length > 100000 || typeof item.created_at !== "string" || !Number.isFinite(Date.parse(item.created_at)) ||
          !item.user || typeof item.user.login !== "string" || item.user.login.length > 100) throw new TypeError("Wiadomość ma nieprawidłowy format.");
    });
    return dedupeById(data.messages).sort(function (a, b) { return Date.parse(a.created_at) - Date.parse(b.created_at) || Number(a.id) - Number(b.id); });
  }
  function highlightTextNode(parent, value, query, doc) {
    var source = text(value);
    var needle = normalizeSearchText(query).trim();
    if (!needle) { parent.appendChild(doc.createTextNode(source)); return; }
    // Match normalized text while retaining source offsets, including composed Polish characters.
    var normalized = "", offsets = [];
    for (var i = 0; i < source.length;) {
      var cp = source.codePointAt(i), chunk = String.fromCodePoint(cp), end = i + chunk.length;
      var folded = normalizeSearchText(chunk);
      for (var j = 0; j < folded.length; j++) offsets.push({start: i, end: end});
      normalized += folded; i = end;
    }
    // Build safe text and mark nodes from source ranges; no HTML parsing is involved.
    var ranges = [], at = 0, found;
    while ((found = normalized.indexOf(needle, at)) !== -1) {
      var rangeStart = offsets[found].start, rangeEnd = offsets[found + needle.length - 1].end;
      if (!ranges.length || rangeStart >= ranges[ranges.length - 1][1]) ranges.push([rangeStart, rangeEnd]);
      else ranges[ranges.length - 1][1] = Math.max(ranges[ranges.length - 1][1], rangeEnd);
      at = found + needle.length;
    }
    var position = 0;
    ranges.forEach(function (range) {
      if (range[0] > position) parent.appendChild(doc.createTextNode(source.slice(position, range[0])));
      var mark = doc.createElement("mark");
      mark.appendChild(doc.createTextNode(source.slice(range[0], range[1])));
      parent.appendChild(mark);
      position = range[1];
    });
    if (position < source.length) parent.appendChild(doc.createTextNode(source.slice(position)));
  }
  return {escapeHtml: escapeHtml, safeUrl: safeUrl, safeImageUrl: safeImageUrl, dedupeById: dedupeById, mergeComments: mergeComments, parseRateLimit: parseRateLimit, renderMessageBody: renderMessageBody, normalizeSearchText: normalizeSearchText, searchComments: searchComments, filterComments: filterComments, orderComments: orderComments, commentAuthors: commentAuthors, commentView: commentView, conversationStats: conversationStats, statsLimits: STATS_LIMITS, normalizePinnedIds: normalizePinnedIds, togglePinnedId: togglePinnedId, pinnedComments: pinnedComments, highlightTextNode: highlightTextNode, exportHistory: exportHistory, exportMarkdown: exportMarkdown, importHistory: importHistory, historyLimits: {maxBytes: HISTORY_MAX_BYTES, maxMessages: HISTORY_MAX_MESSAGES}, pinLimits: {maxPinned: 100}};
});
