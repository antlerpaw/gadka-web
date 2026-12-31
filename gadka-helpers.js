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
    return dedupeById(previous.concat(incoming)).sort(function (a, b) {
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
  return {escapeHtml: escapeHtml, safeUrl: safeUrl, safeImageUrl: safeImageUrl, dedupeById: dedupeById, mergeComments: mergeComments, parseRateLimit: parseRateLimit, renderMessageBody: renderMessageBody, normalizeSearchText: normalizeSearchText, searchComments: searchComments, highlightTextNode: highlightTextNode};
});
