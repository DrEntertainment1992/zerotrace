# Blood JSON reader (V0.22.2)

Built with Blood v0.0.30, source revision c28f09053cb2fdabfd3bd6ee6aa8222ad3614309. Uses standard-library `std.json.Doc`, no third-party JSON library. Upstream: https://github.com/anomalyco/blood/tree/c28f09053cb2fdabfd3bd6ee6aa8222ad3614309/std/json

Place main.blood and package.blood in a jsonlab workspace member, then:
```
blood build jsonlab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o json.wasm
```

WASM: 155218 bytes; SHA-256 `3297dce635fe383d3d66fa54b2e172ff21ab6b47f9f0ce9985e30ea3f09f964c`. No WASM imports. The module is loaded only for JSON → CSV/TSV/XLSX input ≥32 KiB. Direct native generation supports arrays of scalar arrays and objects with identical key order/shape. BOM, CRLF, RFC 4180 quoting, scalar type and values are independently verified against the existing parser and CSV guard. Noncanonical numeric representations, numeric-key reorder, duplicate keys, differing schemas, unpaired surrogate escapes and native failures fall back. The direct XLSX frame export feeds the unchanged Blood XLSX writer, supporting arrays and sparse objects, union of headers and null for missing keys. Source numeric lexemes and decoded text are independently checked against the existing table after native writer compression; the first row is checked before compression. Different integer-key order, noncanonical numbers, special XML strings or native failure retains the previous writer. The general typed frame export remains available for tests. The XLSX frame is capped at 10 MiB and object lookup work at 5 million comparisons. No new UI settings.

Input ≤8 MiB, result buffer ≤20 MiB, depth 2, ≤600000 structural tokens, ≤50000 rows, ≤512 columns and ≤250000 rectangular cells. Original JSON parser validates all legacy semantics and is the fallback. No network imports or user data transfer. The code only fetches the local WASM asset.
