# Blood HTML → TXT reader (V0.21.9)

Upstream anomalyco/blood v0.0.30 commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309; MIT (see ../LICENSE and notices). The native lexical reader extracts text from a bounded explicitly nested subset of HTML, including paragraphs, headings, lists, preformatted text, inline text, tables, br, comments, and the five XML/numeric entities through upstream pkg/xml. The strict fast verifier independently recognizes only the exact ZeroTrace static HTML envelope or explicit p/h1–6/table/tr/td/th fragments with text and br. This path does not invoke Parse5. More general native input is accepted only when the old HTML5 parser independently produces exactly the same text and separators; complex markup, HTML5 repair, unsupported entities, invalid UTF-8 and bounds fall back or reject as previously. No network resources are loaded. The old HTML → DOCX route is unchanged. Input ≥32 KiB and ≤8 MiB for normal converter pilot; native output cap min(8.5 MB, input + 80 kB); max 20,000 blocks, depth 100, rows per table 50,000, cells per row 512.

Build workspace: put htmllab beside src/pkg/xml. Workspace { members: ["htmllab", "src/pkg/xml"] }. From htmllab:
```
blood build htmllab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o html.wasm
```

Blood 0.0.30 / LLVM 19.1.7. Binary 39172 bytes, SHA-256 caaea57ee441b907480b135816185439366dd94cc5e1b19ac09ed563424847d1. No imports.
