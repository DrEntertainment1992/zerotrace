# Third-party software and corresponding source
ZeroTrace is an open, non-commercial public test. No remote conversion service or CDN runtime is used. Notices in the distribution are preserved. Third-party components retain their licenses.

## ImageMagick WASM
The unmodified upstream npm distribution @imagemagick/magick-wasm 0.0.47 (Apache-2.0) is used. All license notices are at [LICENSE](vendor/magick/LICENSE) and [NOTICE](vendor/magick/NOTICE), including LGPL terms. Corresponding source for the distributed module:
- [magick-wasm release 0.0.47](https://github.com/dlemstra/magick-wasm/tree/0.0.47), commit b59a18831e1a3120cbc6934820d2f65a3d55f532.
- [Magick.Native 2026.1207.1204](https://github.com/dlemstra/Magick.Native/tree/2026.1207.1204), commit 98779fb8702a8e7d34bb9da1b9c511b9b5e97166; [native build instructions](https://github.com/dlemstra/Magick.Native/blob/2026.1207.1204/Building.md) and [exact WASM build workflow](https://github.com/dlemstra/Magick.Native/blob/2026.1207.1204/.github/workflows/main.yml), using Emscripten 6.0.6, Q8, x86 (wasm32).
- [ImageMagick exact revision](https://github.com/ImageMagick/ImageMagick/tree/7f2697b5372ddd9ee47a8ee9ddedfa996090b07f) pinned by Magick.Native.
- [Dependency sources/build scripts tag 2026.12.05.2320](https://github.com/ImageMagick/Dependencies/tree/2026.12.05.2320), commit 5f59e23e0040366394e38a568be219c561e8bacf; [downloaded dependency artifact](https://github.com/ImageMagick/Dependencies/releases/tag/2026.12.05.2320). The dependency release was pinned by the exact ImageMagick source. It includes the source checkout and build definitions for libheif, libde265 and other third-party delegates.
- Upstream source code is publicly available without charge. The Native build workflow selects wasm32, builds with the linked libraries and packages the output; rebuild modified linked libraries and relink using those same build scripts. Then rebuild the upstream JavaScript wrapper. The complete corresponding ZeroTrace application code is in this repo; replace vendor/magick/index.js and the two magick.wasm.part0 / part1 files with your compatible build (concatenate the current parts byte-for-byte to recover the original); update lengths and SHA in wasm-loader.js. The two parts are the identical upstream binary, not a modified build. There is no signature or technical measure preventing local replacement or debugging.
- Original SHA256 magick.wasm: c4a8388424d5cd4989918ac953bb977d6c7ddccc1a76ad2a95fe3eeda86c0157; original index.js: fb1e8bf6e29d0abc5ef2a8c2f48375c7ccbba28aab5b023fdea10e972be04688.
- Public test does not imply a determination of commercial codec-patent or distribution rights. Review before monetisation.
 
## PDF.js 4.10.38
Unmodified Apache-2.0 library. [Source](https://github.com/mozilla/pdf.js/tree/v4.10.38), [license](vendor/pdfjs/LICENSE), CMap and standard font licenses in vendor/pdfjs/cmaps and vendor/pdfjs/standard_fonts. The original CMap/font bytes are concatenated in resources.bin, with resources-index.js giving offset and size; byte slices reproduce the unchanged originals.

## pdf-lib 1.17.1
Unmodified ESM distribution of pdf-lib, MIT. [Source](https://github.com/Hopding/pdf-lib/tree/v1.17.1); [license](vendor/pdf-lib/LICENSE.md). The reference sRGB ICC is generated with LittleCMS via Pillow ImageCms (standard sRGB primaries and transfer).

## SheetJS CE 0.20.3 and fflate 0.8.2
Unmodified local SheetJS ESM from https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs ([Apache-2.0](vendor/sheetjs/LICENSE), [upstream](https://git.sheetjs.com/sheetjs/sheetjs)). fflate browser ESM from the official npm package fflate@0.8.2 ([MIT](vendor/fflate/LICENSE), [source](https://github.com/101arrowz/fflate/tree/v0.8.2)). Both loaded only from this site.

## Document parser bundle
Bundled unmodified source from parse5 8.1.1 (MIT), entities 9.0.0 (BSD-2-Clause), saxes 6.0.0 (ISC), and xmlchars 2.2.0 (MIT). Notices, entry point and npm lockfile in vendor/document-parsers. Rebuild using npm ci then `npx esbuild entry.mjs --bundle --platform=browser --format=esm --minify --legal-comments=inline --outfile=parsers.mjs`. Upstream: https://github.com/inikulin/parse5, https://github.com/fb55/entities, https://github.com/lddubeau/saxes, https://github.com/lddubeau/xmlchars.

## FFmpeg WebAssembly
The official single-thread @ffmpeg/core 0.13.0 npm distribution ESM build is used byte-for-byte, with the original WASM gzip-compressed and split into three chunks for hosting. Original tarball https://registry.npmjs.org/@ffmpeg/core/-/core-0.13.0.tgz. Wrapper license in vendor/ffmpeg/LICENSE, core GPL-2.0-or-later in vendor/ffmpeg/COPYING.GPLv2. Exact corresponding upstream release [v0.13.0, commit 446408e72652486ca7f759ee777440e93cc81d40](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/446408e72652486ca7f759ee777440e93cc81d40), [source archive](https://github.com/ffmpegwasm/ffmpeg.wasm/archive/446408e72652486ca7f759ee777440e93cc81d40.tar.gz), [Dockerfile with pinned external source revisions/checksums](https://github.com/ffmpegwasm/ffmpeg.wasm/blob/446408e72652486ca7f759ee777440e93cc81d40/Dockerfile), [build scripts](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/446408e72652486ca7f759ee777440e93cc81d40/build), [FFmpeg patches](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/446408e72652486ca7f759ee777440e93cc81d40/patches), [FFmpeg n9.0.2](https://github.com/FFmpeg/FFmpeg/tree/n9.0.2). All underlying libraries retain their licenses and corresponding source in the pinned Docker build. Source and rebuild scripts are accessible without charge.
Recover the original binary by concatenating `core.wasm.gz.part0`, `part1`, `part2` and gunzipping. SHA256 gzip e7599c76f57f8f000cc8666a9e930f22f49b27fd458017e2a913eb37e13705a5; WASM 835a6df221f059011db44c2d3a77bdfc3028518e505e9deb05c380ccc6fd5996. The loader permits replacement of a compatible build in a local copy. No network media protocols are enabled for conversion. Commercial codec licensing/patents and redistribution requirements must be reviewed before monetisation.

## CAD DWG beta
@mlightcad/libredwg-web 0.10.4, GPL-3.0. Exact corresponding source and reproducible limited-memory WASM modification: [cad/vendor/SOURCE.md](cad/vendor/SOURCE.md). Only loaded from the CAD view. Commercial distribution obligations apply; no claim of complete DWG compatibility or independent security audit.

- PDF editor: @pdf-lib/fontkit 1.1.1 (MIT) from npm, DejaVu Sans subset (Bitstream Vera terms). See [source and licenses](vendor/pdf-editor/SOURCE.md).

- High-depth HEIF: libheif-js 1.23.7 / libheif / libde265 (LGPL). Source, exact npm artifact and deterministic memory patch: [vendor/heif-hdr/SOURCE.md](vendor/heif-hdr/SOURCE.md).
