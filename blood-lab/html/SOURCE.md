# Blood HTML → TXT/DOCX reader (V0.22.0)

Upstream anomalyco/blood v0.0.30 commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309; MIT (see ../LICENSE and notices). The native lexical reader extracts text from a bounded explicitly nested subset of HTML, including paragraphs, headings, lists, preformatted text, inline text, tables, br, comments, and the five XML/numeric entities through upstream pkg/xml. The strict fast verifier independently recognizes only the exact ZeroTrace static HTML envelope or explicit p/h1–6/table/tr/td/th fragments with text and br. This path does not invoke Parse5. More general native input is accepted only when the old HTML5 parser independently produces exactly the same text and separators; complex markup, HTML5 repair, unsupported entities, invalid UTF-8 and bounds fall back or reject as previously. No network resources are loaded. HTML → DOCX now uses the native structured frame when independently verified. Input ≥32 KiB and ≤8 MiB for normal converter pilot; native output cap min(8.5 MB, input + 80 kB); max 20,000 blocks, depth 100, rows per table 50,000, cells per row 512.

Build workspace: put htmllab beside src/pkg/xml. Workspace { members: ["htmllab", "src/pkg/xml"] }. From htmllab:
```
blood build htmllab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o html.wasm
```

Blood 0.0.30 / LLVM 19.1.7. Binary 41404 bytes, SHA-256 bcbe6f9ddcda9a9c68fc9c0de7cf2e4ab482dfdead28088de46210643197d081. No imports.

V0.22.0: html_to_blocks writes the existing DOCX writer little-endian frame: u32 block count, paragraph tag/heading level/UTF-8 length/text, or table tag/row counts/cell counts/UTF-8 lengths/text. The independent JS frame decoder verifies bounds, all UTF-8, max 20,000 blocks, 50,000 rows, 512 cols per row and 250,000 cells. Strict source verification compares each heading, paragraph and table row/cell without Parse5; the general route compares every block to Parse5. The DOCX writer consumes the verified original frame and independently verifies its ZIP and exact OOXML. Input ≤8 MiB, frame cap min(10 MiB, input+1 MiB). Fallback preserves previous behavior.
