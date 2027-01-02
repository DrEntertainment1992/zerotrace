# Blood DOCX writer (V0.21.6)

Upstream anomalyco/blood v0.0.30 commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309; MIT (see ../../LICENSE and notices). Separate lazy WebAssembly module, no added payload to the existing DOCX reader. Native txt_to_docx consumes raw UTF-8, removes BOM and splits CR/LF/CRLF while preserving empty lines and tabs. blocks_to_docx consumes a checked little-endian paragraph/table frame for HTML parsed with existing Parse5. Blood writes complete WordprocessingML, fixed OPC parts, page settings and correctly defined table grids, including gridAfter for shorter rows; native pkg/zip performs DEFLATE. JS independently validates ZIP CRC, exact entry set, fixed parts and every expected paragraph, heading, table/cell, escape and separator. No remote resource loading; unsupported control characters and resource bounds use the old writer. 8 MiB TXT input, 10 MiB typed frame, 24 MB generated XML, 20,000 blocks, 50,000 rows, 512 cols per row and 250,000 cells. Outputs 25 MiB max native; legacy budget remains.

Build workspace: put docxwritelab beside src/pkg/zip. Workspace { members: ["docxwritelab", "src/pkg/zip"] }. From docxwritelab:
```
blood build docxwritelab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o docx-write.wasm
```
Blood 0.0.30 / LLVM 19.1.7. Binary 137843 bytes, SHA-256 7a6f550cfdd58b43fc899c3ebf242a3766fd666b98fb048563ad404132ea2dd4. No imports.
