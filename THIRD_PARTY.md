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
