# European Agrivoltaics Policy & Regulatory Observatory

A static website (no server): a clickable map of five countries, per-country profiles, a comparison matrix,
a policy timeline, and natural-language search that runs entirely in the visitor's browser.

> **AI disclosure:** this tool was created using Claude AI (Anthropic). The code, data processing and
> site text were produced with Claude, based on a student report from Wageningen University & Research
> (ACT 3.730, 2026). Content was reviewed by the project team, but may contain errors; check the cited
> sources before relying on any entry.

## Folder guide
| Path | What it is |
|---|---|
| `site/` | The website. This is what gets published. |
| `site/data/corpus.json` | All content the site shows, plus the search index (generated). |
| `site/data/embeddings.bin` | Pre-computed "meaning fingerprints" for semantic search (generated). |
| `site/vendor/` | The search model runtime and model files (served from the site itself). |
| `data/` | **Source of truth.** Edit these files to update content. |
| `scripts/` | Build scripts that turn `data/` into `site/data/`. |

## Updating and maintaining the tool
No software is needed: every content change can be made in the browser on github.com.

### Making a change
1. Open the file in `data/` (see the table below) and click the **pencil icon** (Edit this file).
2. Use Ctrl+F to find the entry. Change only the text between the quotation marks.
3. Click **Commit changes** and write a short description, e.g. "DE: energy output changed to No".
4. Open the **Actions** tab. A green tick (after about 2–3 minutes) means the change is live;
   reload the site with Ctrl+F5. A red cross means the file has an error: the live site keeps the
   previous version until it is fixed.
5. Add a line at the top of `site/data/changelog.json` (date and one sentence). This updates the
   "Updated" date in the footer and keeps a record of what changed.

### Which file holds what
| To change | File | Notes |
|---|---|---|
| Yes/No values (matrix, map colours) | `data/matrix.json` | Values: `"yes"`, `"no"`, `"regional"`, `"not_researched"`, or a short descriptive text. |
| Text and sources in the Yes/No pop-up windows | `data/criteria_context.json` | Per criterion, then per country code (`AT`, `CZ`, `FR`, `DE`, `ES`). |
| Requirement cards (Requirements tab) | `data/requirements.json` | `verifiable`: `yes` / `no` / `conditional`. `scope`: `binding`, `standard`, `subsidy_condition`, `optional_scored`. |
| Timeline events | `data/timeline.json` | `date` as `YYYY-MM-DD`; `status`: `in_force`, `adopted_not_in_force`, `planned`. |
| Deep-dive text per country | `data/sections.json` | One block per country and topic. |
| Report tables ("Report table" view) | `data/tables.json` | Rows as printed in the report. |
| Reference list and "open ↗" links | `data/references.json` | Each reference has an `id` such as `ref-051`. |
| Limitations (About page) | `data/discussion.json` | Other discussion sections are not shown on the site. |

### Rules that keep files valid
- Keep every value inside straight double quotes and keep the commas between items. One missing
  quote or comma breaks the file. To check a file, paste it into a JSON checker such as jsonlint.com.
- New paragraph inside a text: write `\n\n`. Do not press Enter inside the quotes.
- A quotation mark inside a text: use curly quotes (“ ”) or write `\"`.
- Sources in the pop-up windows go in the `sources` list, not in brackets in the text:
  `{"cite": "GAPDZV, 2022, §12", "ref": "ref-051"}`. `ref` must be an `id` from
  `data/references.json` (that creates the link); use `null` if there is none.
- To add a new source: first add it to `data/references.json` with a new `id`, text and `url`.

### Regular maintenance
- **Check the content periodically** (e.g. every quarter): new laws, subsidy calls that open or close,
  targets that change. The search strings in the report's Recommendation section are a good starting point.
- **Check for broken links**: government websites move pages. Fix a `url` in `data/references.json`.
- **Open questions** are tracked in `DATA_REVIEW.md`; move items to "resolved" once settled.
- **Do not rerun the build scripts in `scripts/`** (`build_criteria.py`, `build_text_data.py`,
  `build_tables.py`) after editing data by hand: they regenerate the files from the original report
  and criteria documents and would overwrite manual edits. Changes made on request so far are stored
  inside `scripts/build_criteria.py` (`TEXT_OVERRIDE`, `REWRITE`, `EXTRA_SOURCES`), so they would
  survive a rerun; hand edits to the JSON would not. The source documents are not in this repository.
- The search index (`site/data/corpus.json`, `embeddings.bin`) is rebuilt automatically on every
  commit; never edit those files by hand.

To preview locally before publishing, run `npm run build:index` and `npm run serve`.

## First-time setup
```bash
npm install --onnxruntime-node-install-cuda=skip
./scripts/fetch_model.sh      # downloads the ~35 MB search model into site/vendor/models
npm run build:index           # builds corpus.json and embeddings.bin
npm run serve                 # preview at http://localhost:8080
```
Without the model files the site still works with keyword search only.

## Publishing on GitHub Pages
1. Create a repository on GitHub and upload this folder (the `site/` folder must be included).
2. Repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main`. The workflow in `.github/workflows/pages.yml` publishes `site/`.

See `DATA_REVIEW.md` for open data questions and the rights note before publishing.
