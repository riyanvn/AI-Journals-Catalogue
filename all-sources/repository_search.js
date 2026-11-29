/* Loads the repository from Supabase and searches it in the browser.
   Needs engine.js, doc_mapping.js and search_config.js loaded first.

   const repo = await RepositorySearch.load();
   repo.search("news", "fake citations", { yearFrom: 2025, sourceNames: ["LiveLaw"] });
   repo.counts("deepfake")  -> { journal_article: 108, news: 41, ... }   (for the type picker)
*/
(function (root) {
  "use strict";
  const SUPABASE_URL = "https://pezkfoavuwruguqwkbrh.supabase.co";
  // Publishable key: safe in a public page. It can only read published entries; writes need a contributor sign-in.
  const SUPABASE_KEY = "sb_publishable_Yn0tmBgA41vZZy2FKfAY7g_6_dmkWhG";
  const PAGE = 1000;

  const E = () => root.SearchEngine || require("./engine.js");
  const M = () => root.DocMapping || require("./doc_mapping.js");
  const C = () => root.SearchConfig || require("./search_config.js");

  async function fetchAll(table, select, order, fetchImpl) {
    const f = fetchImpl || root.fetch;
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const url = `${SUPABASE_URL}/rest/v1/${table}?select=${encodeURIComponent(select)}&order=${order}`;
      const res = await f(url, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`,
        Range: `${from}-${from + PAGE - 1}`, "Range-Unit": "items" } });
      if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`);
      const page = await res.json();
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }

  const SOURCE_COLS = "id,type,title,abstract,summary,notes,keywords,source_name,journal_id,author_text," +
    "publication_date,date_sort,date_precision,year,link,doi,country,verification_status,details,date_added";

  // data = { sources, paper_authors, journals, tiers, source_types } (as fetched, or from a saved snapshot)
  function fromData(data) {
    // Journal articles are shown and searched on their verbatim abstracts only: catalogue summaries and notes are dropped here.
    for (const s of data.sources) if (s.type === "journal_article") { s.summary = null; s.notes = null; }
    const authors = {}, authorIds = {}, paperAuthors = {}, authorName = {};
    for (const pa of data.paper_authors.slice().sort((a, b) => a.position - b.position)) {
      (paperAuthors[pa.source_id] = paperAuthors[pa.source_id] || []).push(pa);
      authorName[pa.author_id] = authorName[pa.author_id] || pa.name_as_printed;
      (authors[pa.source_id] = authors[pa.source_id] || []).push(pa.name_as_printed);
      (authorIds[pa.source_id] = authorIds[pa.source_id] || []).push(pa.author_id);
    }
    const tierOf = {};
    for (const j of data.journals) tierOf[j.journal_id] = j.tier;
    const byType = M().toDocs(data.sources, authors, tierOf, C().MAPPING);
    const indexes = {}, settings = {};
    for (const [type, docs] of Object.entries(byType)) {
      for (const d of docs) d.author_ids = authorIds[d.id] || [];
      indexes[type] = E().buildIndex(docs);
      settings[type] = C().settingsFor(type, E().DEFAULTS);
    }

    // filters: { yearFrom, yearTo, sourceNames: [...], authorIds: [...], tiers: [...] }
    // sort: "relevance" (default with a query) | "newest" (default without) | "oldest"
    function search(type, q, filters, sort) {
      const index = indexes[type];
      if (!index) return { results: [], total: 0 };
      const S = settings[type], fl = filters || {};
      const names = fl.sourceNames && fl.sourceNames.length ? new Set(fl.sourceNames) : null;
      const auth = fl.authorIds && fl.authorIds.length ? new Set(fl.authorIds) : null;
      const tiers = fl.tiers && fl.tiers.length ? new Set(fl.tiers) : null;
      const test = (p) => (!names || names.has(p.source_name)) && (!auth || p.author_ids.some((a) => auth.has(a))) && (!tiers || tiers.has(p.tier));
      const query = (q || "").trim();
      const { results, concepts } = E().search(index, query, S, { yearFrom: fl.yearFrom, yearTo: fl.yearTo, test });
      let list = query ? results.filter((r) => r.pct >= S.cutoff) : results;
      const s = sort || (query ? "relevance" : "newest");
      if (s === "newest") list = list.slice().sort((a, b) => (b.p.ds || "").localeCompare(a.p.ds || "") || b.score - a.score);
      if (s === "oldest") list = list.slice().sort((a, b) => (a.p.ds || "").localeCompare(b.p.ds || "") || b.score - a.score);
      return { results: list.map((r) => ({ row: r.p.ref, score: r.score, pct: r.pct, matched: r.matched })), total: list.length, concepts };
    }
    // number of matches per type for the type picker
    function counts(q, filters) {
      const out = {};
      for (const type of Object.keys(indexes)) out[type] = search(type, q, filters).total;
      return out;
    }
    // values for a filter list within one type (outlets, departments, courts, speakers, authors)
    function facet(type, q, filters) {
      const { results } = search(type, q, Object.assign({}, filters, { sourceNames: null, authorIds: null }));
      const names = {}, years = {};
      for (const r of results) {
        if (r.row.source_name) names[r.row.source_name] = (names[r.row.source_name] || 0) + 1;
        if (r.row.year) years[r.row.year] = (years[r.row.year] || 0) + 1;
      }
      return { sourceNames: names, years };
    }
    const byId = {};
    for (const s of data.sources) byId[s.id] = s;
    const journalById = {};
    for (const j of data.journals) journalById[j.journal_id] = j;
    return { search, counts, facet, types: data.source_types, journals: data.journals, tiers: data.tiers, indexes,
      byId, journalById, paperAuthors, authorName, authorIdsOf: (id) => authorIds[id] || [] };
  }

  async function load(fetchImpl) {
    const [sources, paper_authors, journals, tiers, source_types] = await Promise.all([
      fetchAll("public_sources", SOURCE_COLS, "id", fetchImpl),
      fetchAll("paper_authors", "source_id,position,author_id,name_as_printed,designation,institution,location", "source_id,position", fetchImpl),
      fetchAll("journals", "*", "journal_id", fetchImpl),
      fetchAll("tiers", "*", "rank", fetchImpl),
      fetchAll("source_types", "*", "sort_order", fetchImpl),
    ]);
    return fromData({ sources, paper_authors, journals, tiers, source_types });
  }

  const api = { load, fromData, SUPABASE_URL, SUPABASE_KEY };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.RepositorySearch = api;
})(typeof window !== "undefined" ? window : globalThis);
