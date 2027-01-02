# Blood XLSX writer (V0.20.9)

Upstream anomalyco/blood v0.0.30 commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309; MIT (see ../LICENSE and notices). Uses unmodified pkg/zip Archive with native DEFLATE, fixed deterministic ZIP metadata and a minimal five-part OPC/SpreadsheetML workbook. Worksheet XML is generated in Blood from a bounded little-endian typed cell frame: null (omitted), inline string, number, or boolean. A string starting with a formula character remains a string, never a formula. CR is escaped as a character reference; the original CRLF/LF is preserved. No macros, formulas, external links, styles or metadata are added. Includes the original rectangular cell extent, including blank trailing rows and columns. Special XML cases (control characters, literal Excel escape sequences, invalid UTF-16), empty dimensions and resource limits fall back to the prior SheetJS writer. JS validates ZIP CRC, exact entry list and fixed OPC parts, then independently walks the canonical sheet XML token by token against every original typed value, row and column; native success does not load SheetJS. Reading arbitrary XLSX still uses SheetJS and existing guards. Input typed frame ≤10 MiB, sheet XML ≤24,000,000 bytes, 50k rows/512 cols/250k cells. Small files below 32 KiB keep JS. The CSV parser is released before lazy loading the XLSX WASM.

Build workspace: put xlsxlab beside src/pkg/zip. Workspace { members: ["xlsxlab", "src/pkg/zip"] }. From xlsxlab:
```
blood build xlsxlab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o xlsx.wasm
```
Blood 0.0.30 / LLVM 19.1.7. Binary 134224 bytes, SHA-256 bf2aa2ea6d574be67d957a79f98aacf92f2d30507057998c449af25791d3f0a8. No imports.
