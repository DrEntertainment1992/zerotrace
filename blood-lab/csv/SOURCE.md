# Blood CSV/TSV input and JSON serialization (V0.20.7)
Upstream anomalyco/blood v0.0.30 commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309, MIT (see ../LICENSE and notices). Uses unmodified pkg/csv Cursor and OwnedRecord with strict quoting, no file I/O. Maps the upstream blank record to the old ZeroTrace single-empty-string row, bounds 50,000 rows, 512 columns, 250,000 rectangular cells, and 8 MiB UTF-8 input. Emits JSON arrays of strings (never infers numeric types). JS preserves existing fatal UTF-8 validation, delimiter detection, formula-injection guard, shape limits, XLSX writer and CSV/TSV exporter. It independently verifies every native field against the exact original quoted or unquoted text including delimiters, CR/LF boundaries and escaped quotes. The native JSON bytes are used directly for JSON output. Any native failure falls back to original parser, and small files below 32 KiB remain JS to avoid cold start. Code works entirely in local disposable data worker.

Build workspace: put csvlab beside src/pkg/csv. Workspace { members: ["csvlab", "src/pkg/csv"] }. From csvlab:
```
blood build csvlab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o csv.wasm
```
Blood 0.0.30 / LLVM 19.1.7. Binary 43933 bytes, SHA-256 535734201f81e086a8672ee25862acce0c02ab3454585193aecd173c8eed10b5. No imports.
