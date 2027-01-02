# Blood still GIF / WebP to JPEG (V0.19.2)
Upstream anomalyco/blood v0.0.30, commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309. MIT; see ../LICENSE and notices. No upstream codec algorithms changed. Place both zerotrace_*_bridge.blood files in pinned src/pkg/image. They expose existing single-frame GIF, VP8L and VP8 Fancy decoders. Native Blood decodes RGBA, white-mattes alpha, and encodes JPEG at quality 90 (4:4:4) directly. JS validates strict still input and ICC, independently checks GIF LZW/palette, measures JPEG PSNR ≥30 dB and max Δ≤120, preserves compatible ICC exactly, and never invents physical DPI. 51 independent source references (Pillow/libwebp): exact RGBA. Animated/ambiguous files, unsupported metadata, limits, other quality settings and verification failures use the previous converter. Pilot ≤8 MiB / 4 MP subject to memory and result budget.
Build workspace: put stilljpeg beside src/pkg/image from pinned source; copy bridge files there, remove only test-only verify dependency. Workspace { members: ["stilljpeg", "src/pkg/image"] }. From stilljpeg:
```
blood build stilljpeglab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o stilljpeg.wasm
```
Blood 0.0.30 / LLVM19.1.7; see ../SOURCE.md. Binary 602068 bytes, SHA-256 8bc86a59ca827d7846f20fd85aae2d282b3c540c9e22e9a37cf8cb89d0f2f59e. No imports.
