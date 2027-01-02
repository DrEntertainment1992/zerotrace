# Blood JSON reader (V0.22.1)

Built with Blood v0.0.30, source revision c28f09053cb2fdabfd3bd6ee6aa8222ad3614309. Uses standard-library `std.json.Doc`, no third-party JSON library. Upstream: https://github.com/anomalyco/blood/tree/c28f09053cb2fdabfd3bd6ee6aa8222ad3614309/std/json

Place main.blood and package.blood in a jsonlab workspace member, then:
```
blood build jsonlab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o json.wasm
```

WASM: 145223 bytes; SHA-256 `0e49f8fe0090c63b26bba04dd249a3801a021965ae235e87c7499069f965e89b`. No WASM imports. The module is loaded only for JSON → CSV/TSV input ≥32 KiB. Direct native generation supports arrays of scalar arrays and objects with identical key order/shape. BOM, CRLF, RFC 4180 quoting, scalar type and values are independently verified against the existing parser and CSV guard. Noncanonical numeric representations, numeric-key reorder, duplicate keys, differing schemas, unpaired surrogate escapes and native failures fall back. The typed frame export (arrays and sparse objects; exact original numeric lexemes, parsed under JS Number semantics) is exercised separately but not enabled by default for XLSX: the full checked read was slower than the existing path. No new UI settings.

Input ≤8 MiB, result buffer ≤20 MiB, depth 2, ≤600000 structural tokens, ≤50000 rows, ≤512 columns and ≤250000 rectangular cells. Original JSON parser validates all legacy semantics and is the fallback. No network imports or user data transfer. The code only fetches the local WASM asset.
