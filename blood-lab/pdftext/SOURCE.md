# Blood PDF text pilot (V0.22.3)

Blood v0.0.30; upstream pinned revision c28f09053cb2fdabfd3bd6ee6aa8222ad3614309. Uses MIT-licensed `pkg/pdf` (https://github.com/anomalyco/blood/tree/c28f09053cb2fdabfd3bd6ee6aa8222ad3614309/pkg/pdf). Existing Blood copyright and license in repository third-party notices. The reader is alpha; it has no full ToUnicode/CIDFont/embedded-font handling and no Form XObject text extraction.

Apply `bounds.patch` to the upstream checkout from its root; it tightens only memory/complexity limits. Place main.blood and package.blood in a pdftextlab workspace member with the pinned patched package at ../src/pkg/pdf. Build:
```
blood build pdftextlab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o pdftext.wasm
```

WASM: 236235 bytes, SHA-256 `06cb453a4f01f0895d981ff7ab6418b9035a36029b32a6eb8901a711932c7cc2`, no imports; lazy worker only for PDF → TXT 16 KiB–4 MiB. Native parser uses strict page tree count, no encryption, max 30 pages, max 16 MiB decoded streams and 8 MiB extracted ASCII. The output must end with one form-feed per page, reject non-ASCII and unexpected controls. Each page is compared exactly (including empty pages) to existing PDF.js output before the converter returns the native text. PDF.js continues to be the independent reference, with existing CMap/font resources and OCR behavior; Unicode, Form XObjects, unsupported or mismatching input and slow candidates retain the old result. Native worker cancelled on abort, failure or at most 100 ms of added wait after PDF.js returns. No file data is sent to a server. No rasterization or PDF editing changes.

Reader-only benchmarks do not represent total verified conversion time; this release validates compatibility rather than claiming an end-to-end speedup.
