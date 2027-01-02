# Blood DOCX → TXT reader (V0.21.5)

Upstream anomalyco/blood v0.0.30 commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309; MIT (see ../LICENSE and notices). Uses unmodified pkg/zip and pkg/xml.Scanner. The native module opens the bounded ZIP archive, extracts word/document.xml, decodes XML entities and UTF-8, and emits plain TXT with paragraph/newline, explicit list markers and table cell/row separators. A separate bounded JS lexical verifier checks the native output against the document XML, including namespaces, supported nesting, all extracted text and separators; ZIP CRC and source bounds are checked independently. The scope is compatible simple WordprocessingML prefixed w:, with no drawings, tracked deletion, embedded or nested tables, rich fields or other unknown structures. Unsupported XML, documents below 32 KiB and above 8 MiB, DOCX→HTML and TXT/HTML→DOCX remain on the existing path. No network file transfer. Compressed input ≤8 MiB, expanded archive ≤32 MiB, document XML ≤8 MiB, ≤20,000 blocks, ≤100 nesting depth.

Build workspace: put docxlab beside src/pkg/zip and src/pkg/xml. Workspace { members: ["docxlab", "src/pkg/zip", "src/pkg/xml"] }. From docxlab:
```
blood build docxlab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o docx.wasm
```
Blood 0.0.30 / LLVM 19.1.7. Binary 234427 bytes, SHA-256 2a3c46814bf8e19071f4cd8cb2ec8ea4b3fe9e7443403aa798213cf6982d0857. No imports.

V0.21.5: docx_to_frame returns [u32 XML length][uncompressed original XML][UTF-8 TXT]. Independent openZip.verify checks length and CRC32 of the native XML against central-directory metadata; all other parts retain the prior decompression/CRC validation. The generic XML token scanner is replaced with a bounded lexical cursor for the w: subset; pkg/xml entity decoding remains. JS checks QName, expanded attribute duplicates, namespace bindings, nesting, text and separators, without decompressing document.xml again. Unsupported cases still use the previous converter.
Binary V0.21.5 185800 bytes, SHA-256 09bab689b7af6f1c76bb62fa94e00b1e12248190cb7c31fe952a6ba8e4d022f6. No imports.
