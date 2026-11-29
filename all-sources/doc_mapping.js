/* Turns a row from the Supabase `sources` table into a search document for engine.js.
   One mapping per source type; the website and the test harness both use this file,
   so what is tested is exactly what runs. */
(function (root) {
  "use strict";
  const d = (row, k) => (row.details || {})[k];
  const join = (...xs) => xs.flat().filter(Boolean).join(" ; ");

  const MAP = {
    // Journals: unchanged from the tuned repository. Abstract only; catalogue summaries are not searched.
    journal_article: (r, authors) => ({
      title: r.title, keywords: r.keywords || [], authors: authors || [],
      abstract: r.abstract, journal: r.source_name }),
    // The outlet is a filter, not search text: "Bar and Bench" in the authors field would match every "bench" query.
    news: (r, _a, o) => ({
      title: r.title,
      keywords: (r.keywords || []).concat([d(r, "ai_topic"), d(r, "main_theme")].filter(Boolean)),
      authors: [r.author_text, (o || {}).newsOutletInAuthors ? r.source_name : null].filter(Boolean),
      abstract: r.summary, notes: r.notes, journal: r.source_name }),
    government_report: (r) => ({
      title: r.title,
      keywords: (r.keywords || []).concat([d(r, "ai_topic"), d(r, "legal_area")].filter(Boolean)),
      authors: [d(r, "issuing_body_full") || r.source_name],
      abstract: r.summary, notes: r.notes, journal: r.source_name }),
    judgment: (r) => ({
      title: r.title,
      keywords: [d(r, "citation"), d(r, "ai_tool_used")].filter(Boolean),
      authors: [r.source_name, d(r, "court_full"), d(r, "judges")].filter(Boolean),
      abstract: r.summary, notes: join(d(r, "extent_of_ai_use"), d(r, "who_used_ai")), journal: r.source_name }),
    video: (r) => ({
      title: r.title, keywords: [d(r, "topic")].filter(Boolean),
      authors: [r.source_name, d(r, "participants")].filter(Boolean),
      abstract: r.summary, notes: r.notes, journal: r.source_name }),
    judicial_statement: (r) => ({
      title: r.title, keywords: [d(r, "category")].filter(Boolean),
      authors: [r.source_name].filter(Boolean),
      abstract: r.summary, notes: r.notes, journal: r.source_name }),
  };

  // rows: sources rows; authorsBySource: { source_id: [name, ...] } for journal articles
  // opts.titleBackfill: an entry with no summary uses its title as the summary too, so a
  // headline-only news item or report is not outscored merely for lacking a catalogue summary.
  // Never applied to journal articles.
  function toDocs(rows, authorsBySource, tiersByJournal, opts) {
    const o = opts || {};
    const byType = {};
    for (const r of rows) {
      const m = MAP[r.type];
      if (!m) continue;
      const base = m(r, (authorsBySource || {})[r.id], o);
      if (o.titleBackfill && r.type !== "journal_article" && !base.abstract) base.abstract = base.title;
      const doc = Object.assign(base, {
        id: r.id, type: r.type, year: r.year, ds: r.date_sort,
        tier: r.type === "journal_article" ? (tiersByJournal || {})[r.journal_id] : undefined,
        source_name: r.source_name, ref: r });
      (byType[r.type] = byType[r.type] || []).push(doc);
    }
    return byType;
  }

  const api = { MAP, toDocs };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.DocMapping = api;
})(typeof window !== "undefined" ? window : globalThis);
