/* AI and Law in India: Research Repository (all sources, test build).
   Data: Supabase (read-only public view). Search: engine.js in the browser, one index per source type. */
(function () {
  "use strict";
  const E = window.SearchEngine;
  const RS = window.RepositorySearch;

  const TYPE_ORDER = ["journal_article", "news", "government_report", "judgment", "video", "judicial_statement"];
  const LABEL = { journal_article: "Journal articles", news: "News", government_report: "Government reports",
    judgment: "Judgments and orders", video: "Judges' talks", judicial_statement: "Judicial statements" };
  const ONE = { journal_article: "article", news: "news item", government_report: "report", judgment: "judgment or order",
    video: "talk", judicial_statement: "statement" };
  const FILTER_LABEL = { journal_article: "Journal", news: "Outlet", government_report: "Department", judgment: "Court",
    video: "Speaker", judicial_statement: "Speaker" };
  const LINK_TEXT = { journal_article: "Link to paper", news: "Read article", government_report: "Open report",
    judgment: "Read judgment", video: "Watch video", judicial_statement: "View source" };
  const TIERS = ["A1", "A2", "B", "C", "D", "P"];
  const TIERVAR = { A1: "--t-a1", A2: "--t-a2", B: "--t-b", C: "--t-c", D: "--t-d", P: "--t-p" };
  const TIERNAME = { A1: "Indexed journal, top half", A2: "Indexed journal, lower half", B: "Established peer-reviewed",
    C: "Review unclear or student-run", D: "Low reliability", P: "Preprint, not peer reviewed" };
  const TIERSHORT = { A1: "Top indexed journal", A2: "Indexed journal", B: "Peer-reviewed journal", C: "Review unclear", D: "Low reliability", P: "Preprint" };
  const BARS = { A1: 5, A2: 4, B: 3, C: 2, P: 2, D: 1 };
  const SUGGEST = ["deepfakes", "fake AI citations", "personality rights", "facial recognition", "copyright and AI training", "AI in courts"];
  const PAGE = 25;

  let repo = null;
  const state = { q: "", types: new Set(TYPE_ORDER), active: "journal_article", per: {} };
  for (const t of TYPE_ORDER) state.per[t] = freshFilters();
  function freshFilters() { return { yFrom: null, yTo: null, names: new Set(), authors: new Set(), tiers: new Set(), sort: "auto", limit: PAGE, find: "" }; }

  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tierStyle = (t) => `--tier:var(${TIERVAR[t] || "--t-p"})`;

  // ---------------------------------------------------------------- small helpers
  function meter(t) {
    const n = BARS[t] || 0;
    return `<span class="meter" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i${i <= n ? ' class="on"' : ""}></i>`).join("")}</span>`;
  }
  function badge(t, full) {
    if (!t) return "";
    return `<span class="rely" style="${tierStyle(t)}" title="Tier ${t}: ${esc(TIERNAME[t])}">${meter(t)}${esc(full ? TIERNAME[t] : TIERSHORT[t])}</span>`;
  }
  function tierOf(row) { return row.type === "journal_article" ? (repo.journalById[row.journal_id] || {}).tier : null; }
  function linkOf(row) { return row.link || (row.doi ? "https://doi.org/" + row.doi : ""); }
  function snippetText(row) { return row.type === "journal_article" ? row.abstract : row.summary; }
  function highlighter(concepts) {
    const words = new Set();
    for (const c of concepts || []) if (!c.excluded) for (const v of c.all || c.variants) for (const t of v.seq) words.add(t);
    return function (text, maxLen) {
      let t = text || "";
      if (maxLen && t.length > maxLen) {
        let pos = 0, at = -1;
        for (const w of t.split(/(\s+)/)) { const s = E.tokens(w).seq[0]; if (s && words.has(s)) { at = pos; break; } pos += w.length; }
        const start = Math.max(0, Math.min(at < 0 ? 0 : at - 90, t.length - maxLen));
        t = (start > 0 ? "…" : "") + t.slice(start, start + maxLen).trim() + (start + maxLen < t.length ? "…" : "");
      }
      if (!words.size) return esc(t);
      return t.split(/(\s+)/).map((w) => {
        if (!E.tokens(w.replace(/-/g, " ")).seq.some((x) => words.has(x))) return esc(w);
        const m = w.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u);
        return esc(m[1]) + "<mark>" + esc(m[2]) + "</mark>" + esc(m[3]);
      }).join("");
    };
  }
  function authorsLine(row, max) {
    const list = (repo.paperAuthors[row.id] || []).map((a) => esc(a.name_as_printed));
    if (max && list.length > max) return list.slice(0, max - 1).join(", ") + ` and ${list.length - max + 1} others`;
    return list.length > 1 ? list.slice(0, -1).join(", ") + " and " + list.at(-1) : list.join("");
  }
  function when(row) {
    if (row.date_precision === "day" && row.date_sort) {
      try { return new Date(row.date_sort + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { /* fall through */ }
    }
    return row.year ? String(row.year) : (row.publication_date || "");
  }
  // one line under the title, different per type
  function metaLine(row) {
    const d = row.details || {}, w = when(row);
    const parts = {
      journal_article: () => { const a = authorsLine(row, 3); return (a ? a + ", in " : "In ") + `<i>${esc(row.source_name)}</i>` + (w ? ", " + esc(w) : ""); },
      news: () => [`<i>${esc(row.source_name)}</i>`, row.author_text ? esc(row.author_text) : "", esc(w)].filter(Boolean).join(" · "),
      government_report: () => [esc(row.source_name), esc(w)].filter(Boolean).join(" · "),
      judgment: () => [esc(row.source_name), d.citation ? esc(String(d.citation).split("\n")[0].slice(0, 120)) : "", esc(w)].filter(Boolean).join(" · "),
      video: () => [esc(row.source_name), esc(w)].filter(Boolean).join(" · "),
      judicial_statement: () => [esc(row.source_name), esc(w)].filter(Boolean).join(" · "),
    };
    return (parts[row.type] || parts.video)();
  }

  // ---------------------------------------------------------------- search
  function filtersFor(type) {
    const f = state.per[type];
    return { yearFrom: f.yFrom, yearTo: f.yTo, sourceNames: [...f.names], authorIds: [...f.authors], tiers: [...f.tiers] };
  }
  function sortFor(type) {
    const s = state.per[type].sort;
    return s === "auto" ? (state.q.trim() ? "relevance" : "newest") : s;
  }
  function runType(type) {
    const f = state.per[type];
    const res = repo.search(type, state.q, filtersFor(type), sortFor(type));
    if (type === "journal_article" && f.sort === "tier")
      res.results = res.results.slice().sort((a, b) => TIERS.indexOf(tierOf(a.row)) - TIERS.indexOf(tierOf(b.row)) || b.score - a.score);
    return res;
  }
  // counts for a filter list: search with every filter except that one
  function facetCounts(type) {
    const base = filtersFor(type);
    const tally = (filters, key) => {
      const out = {};
      for (const r of repo.search(type, state.q, filters).results) for (const k of key(r.row)) out[k] = (out[k] || 0) + 1;
      return out;
    };
    const res = { names: tally(Object.assign({}, base, { sourceNames: [] }), (row) => row.source_name ? [row.source_name] : []) };
    if (type === "journal_article") {
      res.tiers = tally(Object.assign({}, base, { tiers: [] }), (row) => [tierOf(row)]);
      res.authors = tally(Object.assign({}, base, { authorIds: [] }), (row) => repo.authorIdsOf(row.id));
    }
    return res;
  }

  // ---------------------------------------------------------------- views
  function searchView() {
    const total = Object.values(repo.indexes).reduce((s, i) => s + i.N, 0);
    $("#view").innerHTML = `
      <section class="hero${state.q ? " compact" : ""}" id="hero">
        <h1>Find Indian research, reporting and rulings on AI and law.</h1>
        <p class="lede">${total.toLocaleString("en-IN")} sources in one place: journal articles graded for reliability, news, government reports, judgments, and judges' talks and statements on AI.</p>
        <form class="searchbox" id="searchForm" role="search">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" id="q" placeholder="Try a topic, a case, a statute or an author" aria-label="Search the repository" autocomplete="off" value="${esc(state.q)}">
          <button class="btn primary" type="submit">Search</button>
        </form>
        <div class="try"><span>Try</span>${SUGGEST.map((x) => `<button class="chip" type="button" data-suggest="${esc(x)}">${esc(x)}</button>`).join("")}</div>
        <details class="tips"><summary>Search tips</summary><ul>
          <li><code>"facial recognition"</code> finds the exact phrase, and <code>deepfake -election</code> leaves out a word.</li>
          <li><code>title:copyright</code> searches titles only. <code>author:Ghosh</code> searches journal authors; <code>court:Bombay</code>, <code>outlet:LiveLaw</code> and <code>speaker:Chandrachud</code> work in their own tabs.</li>
          <li>Abbreviations such as HC, SC, CJI, DPDP, FRT and MSME, and spellings such as judgement, are understood.</li></ul></details>
      </section>
      <fieldset class="typepick" id="typepick">
        <legend>Show results from</legend>
        <div class="typeboxes" id="typeboxes"></div>
      </fieldset>
      <div class="tabs" role="tablist" aria-label="Results by source type" id="tablist"></div>
      <div id="panels"></div>`;
    let timer = null;
    const go = () => { state.q = $("#q").value; for (const t of TYPE_ORDER) state.per[t].limit = PAGE; refresh(); syncUrl(); };
    $("#q").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(go, 160); });
    $("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(timer); go(); });
    $("#hero").addEventListener("click", (e) => { const b = e.target.closest("[data-suggest]"); if (!b) return; $("#q").value = b.dataset.suggest; go(); });
    $("#typeboxes").addEventListener("change", (e) => {
      const t = e.target.dataset.type; if (!t) return;
      e.target.checked ? state.types.add(t) : state.types.delete(t);
      if (!state.types.has(state.active)) state.active = TYPE_ORDER.find((x) => state.types.has(x)) || state.active;
      refresh();
    });
    $("#tablist").addEventListener("click", (e) => { const b = e.target.closest("[role=tab]"); if (b) selectTab(b.dataset.type, false); });
    $("#tablist").addEventListener("keydown", (e) => {
      const tabs = [...document.querySelectorAll("#tablist [role=tab]")];
      const i = tabs.indexOf(document.activeElement); if (i < 0) return;
      let j = null;
      if (e.key === "ArrowRight") j = (i + 1) % tabs.length;
      if (e.key === "ArrowLeft") j = (i - 1 + tabs.length) % tabs.length;
      if (e.key === "Home") j = 0;
      if (e.key === "End") j = tabs.length - 1;
      if (j !== null) { e.preventDefault(); selectTab(tabs[j].dataset.type, true); }
    });
    $("#panels").addEventListener("change", panelChange);
    $("#panels").addEventListener("input", panelInput);
    $("#panels").addEventListener("click", panelClick);
    refresh();
  }

  function selectTab(type, focus) {
    state.active = type;
    for (const b of document.querySelectorAll("#tablist [role=tab]")) {
      const on = b.dataset.type === type;
      b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    }
    for (const p of document.querySelectorAll("#panels [role=tabpanel]")) p.hidden = p.dataset.type !== type;
  }

  function refresh() {
    const q = state.q.trim();
    $("#hero").classList.toggle("compact", !!q);
    const counts = {};
    for (const t of TYPE_ORDER) counts[t] = repo.search(t, state.q, filtersFor(t)).total;
    const unfiltered = repo.counts(state.q);
    $("#typeboxes").innerHTML = TYPE_ORDER.map((t) => `<label class="typebox${unfiltered[t] ? "" : " zero"}"><input type="checkbox" data-type="${t}" ${state.types.has(t) ? "checked" : ""}><span>${esc(LABEL[t])}</span><span class="count">${unfiltered[t]}</span></label>`).join("");
    const shown = TYPE_ORDER.filter((t) => state.types.has(t));
    if (!shown.includes(state.active)) state.active = shown[0];
    // keep each panel's scroll position across refreshes
    const scrolls = {};
    for (const p of document.querySelectorAll("#panels .pane")) scrolls[p.dataset.type] = p.scrollTop;
    $("#tablist").innerHTML = shown.map((t) => `<button role="tab" type="button" id="tab-${t}" data-type="${t}" aria-controls="panel-${t}" aria-selected="${t === state.active}" tabindex="${t === state.active ? 0 : -1}">${esc(LABEL[t])} <span class="count">${counts[t]}</span></button>`).join("");
    $("#panels").innerHTML = shown.length ? shown.map((t) => panelHtml(t)).join("")
      : `<p class="empty">Choose at least one source type above to see results.</p>`;
    for (const p of document.querySelectorAll("#panels .pane")) if (scrolls[p.dataset.type]) p.scrollTop = scrolls[p.dataset.type];
    $("#status").textContent = q ? `${shown.map((t) => `${counts[t]} ${LABEL[t].toLowerCase()}`).join(", ")} for ${q}` : "";
  }

  function panelHtml(type) {
    const f = state.per[type];
    const res = runType(type);
    const fc = facetCounts(type);
    const hl = highlighter(res.concepts);
    const q = state.q.trim();
    const n = res.total;
    const showRel = !!q && sortFor(type) === "relevance" && f.sort !== "tier";
    // filter lists: entries with results first, then alphabetical; checked ones always kept
    const nameList = Object.keys(Object.assign({}, fc.names, Object.fromEntries([...f.names].map((x) => [x, 0]))))
      .filter((x) => !f.find || x.toLowerCase().includes(f.find.toLowerCase()) || f.names.has(x))
      .sort((a, b) => (fc.names[b] || 0) - (fc.names[a] || 0) || a.localeCompare(b));
    let authorFacet = "";
    if (type === "journal_article") {
      const ids = Object.keys(Object.assign({}, fc.authors, Object.fromEntries([...f.authors].map((x) => [x, 0]))))
        .filter((id) => !f.afind || (repo.authorName[id] || "").toLowerCase().includes(f.afind.toLowerCase()) || f.authors.has(id))
        .sort((a, b) => (fc.authors[b] || 0) - (fc.authors[a] || 0) || (repo.authorName[a] || "").localeCompare(repo.authorName[b] || ""))
        .slice(0, 200);
      authorFacet = `<div class="facet"><h3 id="h-au-${type}">Author</h3>
        <input type="search" data-afind="1" placeholder="Find an author" aria-labelledby="h-au-${type}" value="${esc(f.afind || "")}">
        <div class="jlist">${ids.map((id) => `<label class="row"><input type="checkbox" data-author="${esc(id)}" ${f.authors.has(id) ? "checked" : ""}><span>${esc(repo.authorName[id])}</span><span class="count">${fc.authors[id] || 0}</span></label>`).join("") || `<p class="note">No author matches.</p>`}</div></div>`;
    }
    const tierFacet = type === "journal_article" ? `<div class="facet"><h3>Journal reliability</h3>${TIERS.map((t) => `<label class="row${fc.tiers[t] ? "" : " zero"}"><input type="checkbox" data-tier="${t}" ${f.tiers.has(t) ? "checked" : ""}><span>${badge(t)}</span><span class="count">${fc.tiers[t] || 0}</span></label>`).join("")}<p class="note"><a href="#about">How reliability is rated</a></p></div>` : "";
    const pills = [...f.names].map((x) => `<button class="pill" type="button" data-rm-name="${esc(x)}" aria-label="Remove filter ${esc(x)}">${esc(x)} ×</button>`)
      .concat([...f.authors].map((id) => `<button class="pill" type="button" data-rm-author="${esc(id)}" aria-label="Remove filter ${esc(repo.authorName[id])}">${esc(repo.authorName[id])} ×</button>`))
      .concat([...f.tiers].map((t) => `<button class="pill" type="button" data-rm-tier="${t}" aria-label="Remove filter ${esc(TIERSHORT[t])}">${esc(TIERSHORT[t])} ×</button>`));
    if (f.yFrom || f.yTo) pills.push(`<button class="pill" type="button" data-rm-years="1">${f.yFrom || "…"} to ${f.yTo || "…"} ×</button>`);
    if (pills.length > 1) pills.push(`<button class="pill" type="button" data-clear="1">Clear all</button>`);
    const list = res.results.slice(0, f.limit).map((r) => entryHtml(r, hl, showRel)).join("");
    return `<section role="tabpanel" id="panel-${type}" data-type="${type}" aria-labelledby="tab-${type}" ${type === state.active ? "" : "hidden"}>
      <div class="layout">
        <aside class="rail" id="rail-${type}" aria-label="Filters for ${esc(LABEL[type].toLowerCase())}">
          <div class="facet"><h3>Year</h3><div class="years"><input type="number" data-year="from" placeholder="From" aria-label="From year" value="${f.yFrom || ""}"> to <input type="number" data-year="to" placeholder="To" aria-label="To year" value="${f.yTo || ""}"></div></div>
          ${tierFacet}
          ${authorFacet}
          <div class="facet"><h3 id="h-src-${type}">${esc(FILTER_LABEL[type])}</h3>
            ${nameList.length > 8 ? `<input type="search" data-find="1" placeholder="Find a ${esc(FILTER_LABEL[type].toLowerCase())}" aria-labelledby="h-src-${type}" value="${esc(f.find)}">` : ""}
            <div class="jlist">${nameList.map((x) => `<label class="row${fc.names[x] ? "" : " zero"}"><input type="checkbox" data-name="${esc(x)}" ${f.names.has(x) ? "checked" : ""}><span>${esc(x)}</span><span class="count">${fc.names[x] || 0}</span></label>`).join("") || `<p class="note">None for this search.</p>`}</div></div>
        </aside>
        <div class="results">
          <div class="resultshead">
            <div class="n"><b>${n}</b> ${n === 1 ? ONE[type] : esc(LABEL[type].toLowerCase())}${q ? ` for “${esc(q)}”` : pills.length ? " with these filters" : ""}
              ${showRel && type === "journal_article" && n > 1 ? `<div class="note">Close matches are listed with the more reliable journal first.</div>` : ""}</div>
            <div class="tools">
              <button class="btn filtertoggle" type="button" data-toggle-rail="${type}" aria-expanded="false" aria-controls="rail-${type}">Filters</button>
              <select data-sort="1" aria-label="Sort ${esc(LABEL[type].toLowerCase())}">
                <option value="auto"${f.sort === "auto" ? " selected" : ""}>${q ? "Best match" : "Newest first"}</option>
                ${q ? `<option value="newest"${f.sort === "newest" ? " selected" : ""}>Newest first</option>` : ""}
                <option value="oldest"${f.sort === "oldest" ? " selected" : ""}>Oldest first</option>
                ${type === "journal_article" ? `<option value="tier"${f.sort === "tier" ? " selected" : ""}>Most reliable first</option>` : ""}
              </select>
            </div>
          </div>
          <div class="active">${pills.join("")}</div>
          <div class="pane" data-type="${type}" tabindex="0" aria-label="${esc(LABEL[type])} results">
            <ol class="entries">${list || `<li class="empty">No ${esc(LABEL[type].toLowerCase())} match. Check the spelling, try fewer or broader words${pills.length ? ", or remove a filter" : ""}.</li>`}</ol>
            ${n > f.limit ? `<button class="btn more" type="button" data-more="1">Show ${Math.min(PAGE, n - f.limit)} more of ${n - f.limit} remaining</button>` : ""}
          </div>
        </div>
      </div>
    </section>`;
  }

  function entryHtml(r, hl, showRel) {
    const row = r.row, url = linkOf(row), t = tierOf(row), text = snippetText(row);
    return `<li class="entry"${t ? ` style="${tierStyle(t)}"` : ""}>
      ${t || showRel ? `<div class="top">${t ? badge(t) : "<span></span>"}${showRel ? `<span class="match" title="Relevance compared with the best match in this tab">${Math.round(r.pct)}% match</span>` : ""}</div>` : ""}
      <h2><a href="#item-${row.id}">${hl(row.title)}</a></h2>
      <div class="meta">${metaLine(row)}</div>
      ${text ? `<p class="snippet">${hl(text, 260)}</p>` : ""}
      <div class="actions">${url ? `<a class="golink" href="${esc(url)}" target="_blank" rel="noopener">${LINK_TEXT[row.type]} <span aria-hidden="true">↗</span><span class="sr">(opens in a new tab)</span></a>` : ""}<a class="quiet" href="#item-${row.id}">Details</a></div>
    </li>`;
  }

  // ---------------------------------------------------------------- panel events
  function panelOf(el) { const p = el.closest("[role=tabpanel]"); return p ? p.dataset.type : null; }
  function rerender(type, focusSel) {
    const old = $("#panel-" + type);
    const scroll = old ? old.querySelector(".pane").scrollTop : 0;
    const railOpen = old && old.querySelector(".rail").classList.contains("open");
    old.outerHTML = panelHtml(type);
    const p = $("#panel-" + type);
    p.querySelector(".pane").scrollTop = scroll;
    if (railOpen) { p.querySelector(".rail").classList.add("open"); p.querySelector("[data-toggle-rail]").setAttribute("aria-expanded", "true"); }
    if (focusSel) { const el = p.querySelector(focusSel); if (el) { el.focus(); if ((el.type === "search" || el.type === "text") && el.value) el.setSelectionRange(el.value.length, el.value.length); } }
    updateTabCount(type);
  }
  function updateTabCount(type) {
    const b = $("#tab-" + type);
    if (b) b.querySelector(".count").textContent = repo.search(type, state.q, filtersFor(type)).total;
  }
  function panelChange(e) {
    const t = e.target, type = panelOf(t); if (!type) return;
    const f = state.per[type];
    const flip = (set, v) => { set.has(v) ? set.delete(v) : set.add(v); };
    let focus = null;
    if (t.dataset.name !== undefined) { flip(f.names, t.dataset.name); focus = `[data-name="${CSS.escape(t.dataset.name)}"]`; }
    else if (t.dataset.author !== undefined) { flip(f.authors, t.dataset.author); focus = `[data-author="${CSS.escape(t.dataset.author)}"]`; }
    else if (t.dataset.tier !== undefined) { flip(f.tiers, t.dataset.tier); focus = `[data-tier="${t.dataset.tier}"]`; }
    else if (t.dataset.sort !== undefined) { f.sort = t.value; focus = "[data-sort]"; }
    else return;
    f.limit = PAGE;
    rerender(type, focus);
  }
  let inputTimer = null;
  function panelInput(e) {
    const t = e.target, type = panelOf(t); if (!type) return;
    const f = state.per[type];
    let focus = null;
    if (t.dataset.year) { const v = Number(t.value) || null; t.dataset.year === "from" ? (f.yFrom = v) : (f.yTo = v); focus = `[data-year="${t.dataset.year}"]`; }
    else if (t.dataset.find) { f.find = t.value; focus = "[data-find]"; }
    else if (t.dataset.afind) { f.afind = t.value; focus = "[data-afind]"; }
    else return;
    clearTimeout(inputTimer);
    inputTimer = setTimeout(() => rerender(type, focus), 200);
  }
  function panelClick(e) {
    const b = e.target.closest("button"); if (!b) return;
    const type = panelOf(b); if (!type) return;
    const f = state.per[type];
    if (b.dataset.toggleRail) {
      const r = $("#rail-" + type); r.classList.toggle("open");
      b.setAttribute("aria-expanded", r.classList.contains("open")); return;
    }
    if (b.dataset.more) { f.limit += PAGE; rerender(type, null); return; }
    if (b.dataset.rmName !== undefined) f.names.delete(b.dataset.rmName);
    else if (b.dataset.rmAuthor !== undefined) f.authors.delete(b.dataset.rmAuthor);
    else if (b.dataset.rmTier !== undefined) f.tiers.delete(b.dataset.rmTier);
    else if (b.dataset.rmYears) { f.yFrom = f.yTo = null; }
    else if (b.dataset.clear) { const s = f.sort; state.per[type] = freshFilters(); state.per[type].sort = s; }
    else return;
    rerender(type, "[data-sort]");
  }

  // ---------------------------------------------------------------- detail page
  function itemView(row) {
    const t = tierOf(row), url = linkOf(row), d = row.details || {};
    const j = row.journal_id ? repo.journalById[row.journal_id] || {} : {};
    const facts = [];
    const add = (k, v) => { if (v !== undefined && v !== null && String(v).trim() !== "") facts.push(`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`); };
    if (row.type === "journal_article") {
      add("Journal", row.source_name); add("Published", row.publication_date || row.year); add("Volume and issue", d.volume_issue); add("Pages", d.pages); add("DOI", row.doi);
    } else if (row.type === "news") {
      add("Outlet", row.source_name); add("Author", row.author_text); add("Date", when(row)); add("Article type", d.article_type);
    } else if (row.type === "government_report") {
      add("Department", row.source_name); add("Issued by", d.issuing_body_full !== row.source_name ? d.issuing_body_full : null); add("Year", row.year); add("Publication", d.publication);
    } else if (row.type === "judgment") {
      add("Court", d.court_full || row.source_name); add("Citation", d.citation); add("Bench", d.judges); add("Date", row.publication_date || row.year);
      add("AI tool involved", d.ai_tool_used); add("Who used AI", d.who_used_ai); add("Extent of AI use", d.extent_of_ai_use);
    } else {
      add("Speaker", row.source_name); add("Date", row.publication_date || row.year); add("Topic", d.topic);
    }
    add("Repository ID", row.id);
    const text = snippetText(row);
    const authors = repo.paperAuthors[row.id] || [];
    $("#view").innerHTML = `<article class="page"${t ? ` style="${tierStyle(t)}"` : ""}>
      <div class="crumbs"><a href="#search">Search</a> / ${esc(LABEL[row.type])}</div>
      <h1>${esc(row.title)}</h1>
      <div class="meta" style="font-size:16px">${metaLine(row)}</div>
      <div class="lead">${url ? `<a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener">${LINK_TEXT[row.type]} <span aria-hidden="true">↗</span><span class="sr">(opens in a new tab)</span></a>` : `<span class="note">No public link recorded for this entry.</span>`}${t ? badge(t) : ""}</div>
      <section class="panel"><h2 class="h3">${row.type === "journal_article" ? "Abstract" : "Summary"}</h2>
        <p class="abstract">${esc(text || (row.type === "journal_article" ? "No abstract available." : "No summary yet. Use the link above to read the source."))}</p>
        ${(row.keywords || []).length ? `<div class="kw">${row.keywords.map((k) => `<button class="chip" type="button" data-kw="${esc(k)}" title="Search for this keyword">${esc(k)}</button>`).join("")}</div>` : ""}
      </section>
      ${t ? `<section class="panel"><h2 class="h3">Where it was published</h2><div>${badge(t, true)}</div>${j.tier_basis ? `<p class="note" style="margin:0">${esc(j.tier_basis)}</p>` : ""}</section>` : ""}
      ${authors.length ? `<section class="panel"><h2 class="h3">Authors</h2><ul class="authors">${authors.map((a) => `<li>${esc(a.name_as_printed)}${[a.designation, a.institution, a.location].filter(Boolean).length ? ", " + esc([a.designation, a.institution, a.location].filter(Boolean).join(", ")) : ""}</li>`).join("")}</ul><p class="note">Affiliations as printed in the paper.</p></section>` : ""}
      <section class="panel"><h2 class="h3">Details</h2><dl class="facts">${facts.join("")}</dl></section>
    </article>`;
    $("#view").addEventListener("click", (e) => {
      const k = e.target.closest("[data-kw]"); if (!k) return;
      state.q = '"' + k.dataset.kw + '"'; location.hash = "#search";
    }, { once: true });
    document.title = row.title + " · AI and Law in India";
    window.scrollTo(0, 0);
    $("#view").querySelector("h1").setAttribute("tabindex", "-1");
    $("#view").querySelector("h1").focus();
  }

  function aboutView() {
    $("#view").innerHTML = `<article class="page prose">
      <div class="crumbs"><a href="#search">Search</a> / About</div>
      <h1>About this repository</h1>
      <p>A searchable collection of material on artificial intelligence and law in India, kept by the JSW centre's AI and law project. It brings together journal articles, news reporting, government reports, judgments and orders, and judges' talks and statements.</p>
      <h2>How search works</h2>
      <p>Search matches the words you type, with legal shorthand and common spellings understood (HC, SC, CJI, DPDP, FRT, judgement). Titles count most. Each source type is ranked on its own, in its own tab.</p>
      <p>Journal articles are searched and shown on their published abstracts. Other sources are searched on their titles and the project's summaries; where an entry has no summary yet, its title is used.</p>
      <h2>Journal reliability</h2>
      <p>Every journal article shows how reliable its journal is. Reliability does not change how well a paper matches your search; it only decides close calls, where the more reliable journal is listed first.</p>
      <ul>${TIERS.map((t) => `<li>${badge(t)}: ${esc(TIERNAME[t])}.</li>`).join("")}</ul>
      <p class="note">Test build. Coverage is being extended and some entries are still being checked.</p>
    </article>`;
  }

  // ---------------------------------------------------------------- routing
  function syncUrl() {
    try {
      const u = new URL(location.href);
      state.q.trim() ? u.searchParams.set("q", state.q) : u.searchParams.delete("q");
      history.replaceState(null, "", u.pathname + u.search + location.hash);
    } catch (e) { /* file:// or framed: ignore */ }
  }
  function route() {
    const h = location.hash || "#search";
    for (const a of document.querySelectorAll("nav a")) { if (a.getAttribute("href") === (h.startsWith("#item-") ? "#search" : h)) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
    if (h.startsWith("#item-")) {
      const row = repo.byId[h.slice(6)];
      if (row) return itemView(row);
    }
    document.title = "AI and Law in India: Research Repository";
    if (h === "#about") return aboutView();
    searchView();
  }

  async function start() {
    try {
      const u = new URL(location.href);
      state.q = u.searchParams.get("q") || "";
    } catch (e) { /* ignore */ }
    try {
      repo = window.__REPOSITORY_DATA__ ? RS.fromData(window.__REPOSITORY_DATA__) : await RS.load();
    } catch (err) {
      $("#view").innerHTML = `<section class="hero"><h1>The repository could not be loaded.</h1><p class="lede">Check your connection and reload the page. (${esc(err.message)})</p></section>`;
      return;
    }
    $("#footer").innerHTML = `AI and Law in India: research repository (test build). Each result links to its original source. <a href="#about">About</a>`;
    window.addEventListener("hashchange", route);
    route();
  }
  start();
})();
