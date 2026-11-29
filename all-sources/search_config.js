/* Per-type search settings for the AI and Law in India repository.
   Journal articles use engine.js DEFAULTS unchanged (the tuned journal search).
   Every other type starts from DEFAULTS and applies the overrides below.
   Tuning record: tuning_notes.md. Test sets: tests_*.json. */
(function (root) {
  "use strict";

  // Synonym changes, in the engine.js syntax:
  // "a, b, c" = equivalent; "a => b, c" = searching a also finds b and c, not the reverse.
  // Round 1 (20 Nov 2026): tuned on own test sets, non-journal types only.
  // Round 2 (20 Nov 2026): from an independent agent's vocabulary-gap list; kept only if it raised
  // gap coverage without lowering any test set; confirmed on held-out queries never used in tuning.

  // Added for every type, journals included
  const SHARED_ADDITIONS = [
    "speech to text, dictation, stenography, stenographer => transcription, transcribe, transcribing, typing, voice recording",
    "roster, roster allocation, master of the roster, case assignment => case listing, listing, bench allocation, allocation",
    "chargesheet, charge sheet, chargesheets, charge sheets",
    "vernacular, regional language, regional languages, mother tongue => translation, translate, local languages, multilingual, hindi, marathi, malayalam, tribal languages",
    "practice direction, circular, administrative circular => directive, memorandum, official memorandum, policy",
    "fair use, copyright exception, copyright exceptions => fair dealing, section 52",
    "driverless, self-driving, autonomous vehicle, autonomous vehicles, robotaxi, robotaxis",
    "msme, msmes, sme, smes, small business, small businesses, micro enterprises, small and medium enterprises",
    "pds, ration, ration delivery, ration card => public distribution system",
    "csam, child sexual abuse material, child pornography => cseam, child sexual exploitation",
    "godmen, godman, spiritual leaders, religious leaders => spiritual leader, spiritual, preacher",
    "advocate, advocates, bar council => lawyers, lawyer, counsel, bci, legal practitioners",
    "pendency, arrears, case arrears, judicial backlog => backlog, backlogs, delays, pending cases, pending",
  ];
  // Existing engine.js lines widened for every type
  const SHARED_REPLACE_LINES = {
    "voice cloning => digital replica, likeness, personality rights, deepfake":
      "voice cloning, ai impersonation, impersonation => digital replica, likeness, personality rights, deepfake, synthetic, morphed",
  };
  // Added for the non-journal types only
  const EXTRA_SYNONYMS = [
    // court abbreviations researchers type
    "hc, high court",
    "sc, supreme court",
    "cji, chief justice",
    "fake, fabricated, made-up => non-existent, nonexistent, fictitious, hallucinated, hallucination, phantom, imaginary",
    "legal tech, legaltech, legal ai, ai tools, ai tool => harvey, lucio, legora, jurisphere, casemine, amicus, legitquest, manupatra",
    "adopt, adopting, adoption => partnership, collaborates, partners with, leverages, deploys, implements, unveils",
    "ai governance => ai regulation, guidelines, national strategy, responsible ai, approach document",
    "skilling, skill, skills => training, course, courses, certification, reskilling, upskilling",
    // journals excluded: lowered the journal test sets slightly
    "web scraping, scraping, training data, training datasets => text and data mining, tdm, data mining",
  ];
  // Existing engine.js lines widened for the non-journal types only
  const REPLACE_LINES = {
    "law firm, law firms => legal profession, lawyers, advocates, legal practice, legal industry, legal services":
      "law firm, law firms => legal profession, lawyers, advocates, legal practice, legal industry, legal services, partners, associates, llp",
    "finance, financial => banking, fintech, insurance, credit, lending":
      "finance, financial => banking, fintech, insurance, credit, lending, securities, sebi, rbi, investment",
  };

  // Journals: engine.js list + shared changes. Other types: that + their own changes.
  function synonymsFor(base, opts, type) {
    const o = opts || {};
    let lines = base.split("\n").map((l) => SHARED_REPLACE_LINES[l.trim()] || l).concat(SHARED_ADDITIONS);
    if (type === "journal_article") return lines.join("\n");
    if (o.replaceLines !== false) lines = lines.map((l) => REPLACE_LINES[l.trim()] || l);
    if (o.extra !== false) lines = lines.concat(o.extraList || EXTRA_SYNONYMS);
    return lines.join("\n");
  }

  // Per-type overrides (merged over engine DEFAULTS by settingsFor).
  const PER_TYPE = {
    journal_article: {},
    news: {}, government_report: {}, judgment: {}, video: {}, judicial_statement: {},
  };
  // Mapping options passed to DocMapping.toDocs
  const MAPPING = { titleBackfill: true, newsOutletInAuthors: false };

  function settingsFor(type, DEFAULTS, overrides) {
    const o = Object.assign({}, PER_TYPE[type] || {}, overrides || {});
    const S = Object.assign({}, DEFAULTS, o);
    S.weights = Object.assign({}, DEFAULTS.weights, o.weights);
    S.b = Object.assign({}, DEFAULTS.b, o.b);
    if (o.synonyms === undefined) S.synonyms = synonymsFor(DEFAULTS.synonyms, o.synonymOpts, type);
    return S;
  }

  const api = { SHARED_ADDITIONS, SHARED_REPLACE_LINES, EXTRA_SYNONYMS, REPLACE_LINES, PER_TYPE, MAPPING, synonymsFor, settingsFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SearchConfig = api;
})(typeof window !== "undefined" ? window : globalThis);
