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

## Updating content
1. Edit a file in `data/` (`requirements.json`, `timeline.json`, `matrix.json`, `references.json`, `sections.json`, `discussion.json`). This works directly on github.com (pencil icon, then "Commit changes").
2. That is all. On every push, the deploy workflow rebuilds the search index from `data/` and republishes the site (about 2 minutes). If a file has a JSON syntax error, the run fails in the Actions tab and the live site stays unchanged.
3. Add a line to `site/data/changelog.json` so the site shows what changed.

To preview locally instead, run `npm run build:index` and `npm run serve`.

## Criteria background text
The pop-up behind each matrix value comes from `data/criteria_context.json`, built from the ACT criteria document:
`pandoc -t gfm --wrap=none ACT_Criteria.docx -o criteria.md && python3 scripts/build_criteria.py criteria.md`.
The file can also be edited directly.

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
