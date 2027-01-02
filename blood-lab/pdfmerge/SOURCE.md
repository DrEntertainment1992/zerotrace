# Blood PDF merge (V0.22.5)

Blood v0.0.30; upstream pinned revision c28f09053cb2fdabfd3bd6ee6aa8222ad3614309. Uses MIT-licensed `pkg/pdf` (https://github.com/anomalyco/blood/tree/c28f09053cb2fdabfd3bd6ee6aa8222ad3614309/pkg/pdf), standard page-copy writer and strict page tree reader. Build with the included bounds.patch applied to upstream checkout (separate limits from the PDF text module):
```
blood build pdfmergelab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o pdfmerge.wasm
```
Place main.blood and package.blood in a pdfmergelab workspace member; pinned patched pkg/pdf at ../src/pkg/pdf.

WASM 241742 bytes; SHA-256 `09db1880e2ccec03cd237d594736c1d762f249e47ec9dbb54bdc430b16b16563`; no imports. Input little-endian frame (file count, per-file byte length and raw PDF), PDF-only batches 2–20 files, ≤8 MiB each, ≤12 MiB aggregate desktop / ≤6 MiB mobile, ≤200 pages, ≤24 MiB native output. Native writer preserves raw streams with dense renumbering and classic xref. Independent PDF-lib verifier loads both input and candidate and checks the existing active-content gates, effective page boxes, rotation/UserUnit, inherited resources, every reachable page dictionary/array, and raw stream bytes. Annotation-bearing pages, document-level output intents, other complex catalog structures, encryption, oversized inputs, mixed images and PDF, and native errors remain on existing path. Empty annotation arrays are allowed and compared. The previous color/DPI and security rules remain unchanged.

This is a lossless page-copy pilot, not a renderer or a general PDF editor. No user files are transmitted. Classic xref output can be larger than old PDF-lib object-stream output; tests show comparable warmed time, not a universal speedup.
