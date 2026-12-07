#!/usr/bin/env bash
# Downloads the small English embedding model (~35 MB) used for semantic search
# into site/vendor/models so the site can serve it itself (no external CDN needed).
set -euo pipefail
cd "$(dirname "$0")/.."
M=site/vendor/models/Xenova/bge-small-en-v1.5
B=https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/main
mkdir -p "$M/onnx"
for f in config.json tokenizer.json tokenizer_config.json special_tokens_map.json; do
  curl -fsSL -o "$M/$f" "$B/$f"
done
curl -fsSL -o "$M/onnx/model_quantized.onnx" "$B/onnx/model_quantized.onnx"
ls -lh "$M" "$M/onnx"
