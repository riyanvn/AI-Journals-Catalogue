# All-sources search (test build)

Searches journal articles, news, government reports, judgments, judges' talks and judicial statements together, with one tab per source type. Live at https://riyanvn.github.io/AI-Journals-Catalogue/all-sources/

The page reads the live database (Supabase project `jsw-ai-law-repository`, public view `public_sources`) every time it loads, so entries added there show up on the next reload. Nothing here needs rebuilding when the database changes.

- `index.html`, `app.js`: the page, in the same design as the journals site.
- `engine.js`: the tuned search engine, extended to one index per source type.
- `doc_mapping.js`, `search_config.js`: how each source type is searched, and the synonym lists.
- `repository_search.js`: loads the database and runs searches. Its key is Supabase's public, read-only key.

Journal articles show their published abstracts only; the database view never sends catalogue summaries.
