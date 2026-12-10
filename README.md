# European Agrivoltaics Policy & Regulatory Observatory

This is a static website (it needs no server) that presents agrivoltaic policy in Austria, Czechia,
France, Germany and Spain. It has a clickable map, a profile for each country, a comparison matrix,
a policy timeline and a search function that runs in the visitor's browser.

The tool was created using Claude AI (Anthropic). The code, data processing and site text were
produced with Claude, based on a student report from Wageningen University & Research
(ACT 3.730, 2026). The project team reviewed the content, but errors are possible, so check the
cited sources before relying on any entry.

## What is in this repository

| Folder or file | Contents |
|---|---|
| `data/` | All the site's content. This is where changes are made. |
| `site/` | The website itself, which is what gets published. |
| `site/data/corpus.json`, `embeddings.bin` | The search index. It is rebuilt automatically, so leave these files alone. |
| `site/vendor/` | The search model, served from the site itself. |
| `scripts/` | The scripts that originally built the data from the report. |

## Updating the content

You don't need to install anything: all changes can be made on github.com.

Open the file you want to change in the `data/` folder and click the pencil icon ("Edit this file").
Ctrl+F helps to find the right entry. Change only the text between the quotation marks, then click
"Commit changes" and add a short note on what you changed, for example "DE: energy output changed
to No".

GitHub then rebuilds and republishes the site, which takes two to three minutes. You can follow
this in the Actions tab. A green tick means the change is live (reload the site with Ctrl+F5 if you
still see the old version). A red cross usually means a typing error in the file. In that case
the site keeps showing the previous version until the error is fixed.

Finally, add a line at the top of `site/data/changelog.json` with the date and a sentence on what
changed. This updates the date in the site's footer and keeps a record of changes.

### Where to find things

| What you want to change | File | Good to know |
|---|---|---|
| Yes/No values in the matrix and on the map | `data/matrix.json` | Use `"yes"`, `"no"`, `"regional"`, `"not_researched"` or a short description. |
| Text and sources in the Yes/No pop-up windows | `data/criteria_context.json` | Grouped by criterion, then by country code (`AT`, `CZ`, `FR`, `DE`, `ES`). |
| Requirement cards | `data/requirements.json` | `verifiable` is `yes`, `no` or `conditional`; `scope` is `binding`, `standard`, `subsidy_condition` or `optional_scored`. |
| Timeline events | `data/timeline.json` | Dates are written as `YYYY-MM-DD`; `status` is `in_force`, `adopted_not_in_force` or `planned`. |
| Deep-dive text | `data/sections.json` | One block per country and topic. |
| Report tables | `data/tables.json` | Rows as printed in the report. |
| Reference list and source links | `data/references.json` | Each reference has an id such as `ref-051`. |
| Limitations on the About page | `data/discussion.json` | The other discussion sections are not shown on the site. |

### Avoiding errors

The data files use a format called JSON, which is strict about punctuation. Every value sits between
straight double quotes, and items are separated by commas. A single missing quote or comma is enough
to stop the update. If you are unsure, paste the whole file into a checker such as jsonlint.com,
which points to the line with the problem.

A few other things to keep in mind:

- To start a new paragraph inside a text, type `\n\n` rather than pressing Enter.
- For a quotation mark inside a text, use curly quotes (“ ”) or type `\"`.
- Sources for the pop-up windows go in the `sources` list, not in brackets in the text. An entry
  looks like `{"cite": "GAPDZV, 2022, §12", "ref": "ref-051"}`. The `ref` must match an id in
  `data/references.json`, which is what makes the link work. Use `null` if there is no matching
  reference.
- To cite a new source, first add it to `data/references.json` with a new id, its full reference
  and its web address.

## Keeping the tool up to date

Policy in this field changes quickly, so the content should be checked regularly, for example once
a quarter. Look for new laws, subsidy calls that have opened or closed, and targets that have been
revised. The search strings in the report's recommendation chapter are a useful starting point.

Government websites also move pages from time to time, so check now and then that the source links
still work. A broken link can be fixed by changing the `url` in `data/references.json`.

Open questions about the data are listed in `DATA_REVIEW.md`. Move an item to the resolved list
once it has been settled.

Don't run the scripts in `scripts/` (`build_criteria.py`, `build_text_data.py`,
`build_tables.py`) after you have edited data by hand. They rebuild the files from the original
report and criteria document, and anything changed directly in the data files would be lost. The
corrections made so far are also stored in `scripts/build_criteria.py`, so they would survive a
rerun, but later hand edits would not. The original documents are not stored in this repository.

## Running the site on your own computer

This is only needed to preview changes before publishing, or for technical work on the site.

```bash
npm install --onnxruntime-node-install-cuda=skip
./scripts/fetch_model.sh      # downloads the search model (about 35 MB) into site/vendor/models
npm run build:index           # builds the search index
npm run serve                 # preview at http://localhost:8080
```

Without the model files the site still works, but search then matches keywords only.

## Publishing on GitHub Pages

To publish the site from a new repository, upload this folder including `site/`. Then go to
Settings, Pages, Build and deployment, and set the source to GitHub Actions. Every push to `main`
then publishes the site through the workflow in `.github/workflows/pages.yml`.

Before publishing, also read `DATA_REVIEW.md` for open data questions and the note on rights.
