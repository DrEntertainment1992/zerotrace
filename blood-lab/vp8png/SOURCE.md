# Blood still lossy WebP VP8 to PNG (V0.19.1)
Upstream anomalyco/blood v0.0.30, commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309. MIT; see ../LICENSE and notices. No upstream codec algorithms changed. Place zerotrace_vp8_bridge.blood in pinned src/pkg/image; it narrowly exposes the VP8 still decoder with Fancy chroma upsampling. Wrapper encodes the RGBA/RGB raster as PNG, independently checks every PNG sample against native decoded output and attaches exact compatible ICC; before invocation JS validates complete RIFF/VP8 topology, ordinary keyframe, dimensions, optional VP8X/ICCP/ALPH, no animation/EXIF/XMP/scaling. 45 external-reference regression fixtures use independently decoded libwebp RGBA SHA256 values. On unsupported input, resource limit, WASM failure, or verification failure, existing converter remains. Existing VP8L lossless and GIF modes unchanged. Pilot ≤8 MiB / 4 MP subject to memory and result budget.
Build workspace: put vp8png beside src/pkg/image from pinned source; copy bridge there, remove only test-only verify dependency. Workspace { members: ["vp8png", "src/pkg/image"] }. From vp8png:
```
blood build vp8pnglab --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --offline -o vp8png.wasm
```
Blood 0.0.30 / LLVM19.1.7; see ../SOURCE.md. Binary 553596 bytes, SHA-256 037be41454216ae006a5ed7a71a076b4217e97be91315c1f469e15008856cdae. No imports.
