# European Agrivoltaics Policy & Regulatory Observatory

A static website (no server): a clickable map of five countries, per-country profiles, a comparison matrix,
a policy timeline, and natural-language search that runs entirely in the visitor's browser.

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
1. Edit the JSON files in `data/` (`requirements.json`, `timeline.json`, `matrix.json`; `sections.json`, `discussion.json`, `references.json` are produced from the report by `npm run build:text`).
2. Run `npm run build:index` (recomputes the search index and fingerprints).
3. Commit and push. GitHub Pages republishes automatically.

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
