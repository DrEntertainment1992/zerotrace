# Blood BMP / still GIF / WebP to TIFF8 (V0.19.3)
Upstream anomalyco/blood v0.0.30, commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309. MIT; see ../LICENSE and notices. No upstream codec algorithms changed. Place both zerotrace_*_bridge.blood files in pinned src/pkg/image. They expose existing single-frame GIF, VP8L and VP8 Fancy decoders. Native Blood decodes BMP BI_RGB (1/4/8/24 bpp), GIF, or WebP to RGBA and writes TIFF RGB/RGBA with straight alpha, selecting raw vs Deflate after sampled compression. JS validates strict layouts, independently checks BMP/GIF source samples, compares every output TIFF sample, preserves compatible ICC and physical DPI to 0.0001. No DPI invented. 51 independent GIF/WebP references and 8 BMP layouts. Incompatible, animated, large files and failed validation use the preceding converter. Pilot BMP ≤24 MiB, GIF/WebP ≤8 MiB / 4 MP subject to memory and result budget.
Build workspace: put rastertiff beside src/pkg/image from pinned source; copy bridge files there, remove only test-only verify dependency. Workspace { members: ["rastertiff", "src/pkg/image"] }. From rastertiff:
```
blood build rastertifflab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o rastertiff.wasm
```
Blood 0.0.30 / LLVM19.1.7; see ../SOURCE.md. Binary 589155 bytes, SHA-256 beb298193e74561a749d3c3bad35139f7db5568d15f5cf318d7d79263b0aaf37. No imports.
