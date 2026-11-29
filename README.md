# AI and Law in India: Research Repository

A searchable collection of academic scholarship on artificial intelligence and law in India. Every paper shows how reliable its journal is, from indexed peer-reviewed journals to unreviewed preprints.

**Live site:** https://riyanvn.github.io/AI-Journals-Catalogue/

**All-sources search (test build):** https://riyanvn.github.io/AI-Journals-Catalogue/all-sources/ searches journals, news, government reports, judgments, judges' talks and judicial statements from the live database. See `all-sources/README.md`.

## How this repository is updated

Do not edit the files here by hand. The site is generated from the master spreadsheet (`Repository Master.xlsx`, kept privately) by `update_site.py`, and pushed here by `Update website.command`. Each run rebuilds `data/` and the downloadable database in `data/downloads/`.

## Data

- `data/papers.json`, `data/journals.json`: the data the site runs on.
- `data/downloads/repository.sqlite`: the full database as one SQLite file.
- `data/downloads/repository-csv.zip`: the same tables as CSV, with a README describing every field.

The search runs entirely in the browser; there is no server.

## Keeping the database awake

`.github/workflows/keep-database-awake.yml` reads one row from the Supabase database every day, because the free plan pauses a database after about a week without use. It can be run by hand from the Actions tab. GitHub turns off scheduled jobs in a repository that has had no commits for 60 days; if that happens, re-enable it on the Actions tab.

The `all-sources` folder and the `.github` folder are also kept in the local Website folder, because `Update website.command` publishes that folder as a whole.
