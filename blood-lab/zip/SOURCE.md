# Blood raw DEFLATE (V0.18.8)
Upstream anomalyco/blood v0.0.30, commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309. MIT; see ../LICENSE and notices. No upstream modification. Uses standard-library raw RFC 1951 deflate_level at level 3 and inflate_consumed with a 32 KiB window, exact consumption/output size and max_blocks 262144. Native pilot limit 8 MiB per uncompressed entry, 8 MiB + 64 KiB compressed; larger/unsupported entries retain existing fflate. Existing ZIP parser preserves traversal, symlink, count/size, header, CRC and overlap checks. Native compression is verified independently against the whole original using bounded fflate inflate, while extraction verifies exact size and CRC32. Incompressible members may be stored. Container writer remains fflate (UTF-8/local/central directory/data descriptors). Native is loaded lazily in existing local cancellable workers. Result-download ZIP deliberately remains uncompressed incremental Blob assembly. DOCX/XLSX internal paths unchanged.
Build workspace: put zip at parent workspace with `Workspace { members: ["zip"] }`. No image package needed. From zip:
```
blood build zip_lab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o zip.wasm
```
Blood 0.0.30 and LLVM19.1.7; see ../SOURCE.md. Binary 117959 bytes, SHA-256 9b7338bb966bbf931536f3d858ef0dcab7692ba9a1f6ecd7bed292d53c9df8de; no imports.
