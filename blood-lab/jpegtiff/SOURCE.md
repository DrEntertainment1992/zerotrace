# Blood JPEG to TIFF (V0.18.9)
Upstream anomalyco/blood v0.0.30, commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309. MIT; see ../LICENSE and notices. No upstream codec changes. Wrapper calls image.jpeg_decode_with, applies all eight EXIF orientations without resampling, then image.tiff_encode in matching gray/RGB layout. Native adaptive choice samples eight contiguous 4096-pixel slices and uses Deflate only if sample compresses below 80%; otherwise uncompressed TIFF. Small images use Deflate. JS validates strict complete JPEG markers, profile, DPI, resource budget, independently orients the original decoded sample buffer and checks every output TIFF sample, ICC and DPI. Gray ICC and incompatible JPEG fall back to existing converter. No JPEG re-encoding or intermediate PNG. Native pilot ≤8 MiB / 4 MP, subject to device/queue budgets; unsupported input goes through existing strict path.
Build workspace: put jpegtiff at parent beside src/pkg/image from pinned source; remove only test-only verify dependency. Workspace { members: ["jpegtiff", "src/pkg/image"] }. From jpegtiff:
```
blood build jpegtifflab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o jpegtiff.wasm
```
Blood 0.0.30, LLVM19.1.7; see ../SOURCE.md. Binary 341277 bytes, SHA-256 c5fd491570d01d3062b8440ec45fb10db6dd8fca647b3e782b6c47893b7f2213. No imports.
