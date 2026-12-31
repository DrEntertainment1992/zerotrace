# ZeroTrace CAD module — experimental DWG viewer
The DWG decoder is **@mlightcad/libredwg-web 0.10.4**, GNU GPL version 3.
Source: https://github.com/mlightcad/libredwg-web/tree/544f70b26332188741c2c6c8c02ebfeb0f966e4c
Exact source archive: https://github.com/mlightcad/libredwg-web/archive/544f70b26332188741c2c6c8c02ebfeb0f966e4c.tar.gz
NPM package: https://registry.npmjs.org/@mlightcad/libredwg-web/-/libredwg-web-0.10.4.tgz
Package SHA-256: c81ab5248fa24606f2643500a04265e1abad1541b9bab706694f43fc6951c11a

`libredwg-web.mjs` is the package's unchanged dist/libredwg-web.js; `../wasm/libredwg-web.js` is the unchanged generated glue. The original WASM was confirmed byte-identical with bindings/javascript/wasm/libredwg-web.wasm at the pinned source commit (SHA-256 832809c95264a6258ff2896c4967b6eed330cf9c1af2b41b8f93aeb9fccb222b). We modified only the WASM memory-section limits from initial 1 GiB / maximum 4 GiB to 64 MiB / 192 MiB, via the supplied Python script patch-memory.py. The corresponding source-level build configuration is INITIAL_MEMORY=64MB and MAXIMUM_MEMORY=192MB in bindings/javascript/script/build-wasm.mjs. Follow that upstream commit's README for compiler/build instructions; upstream uses Emscripten 6.0.0. To reproduce the distributed binary from the exact published artifact:
 
```sh
python patch-memory.py libredwg-web.wasm limited.wasm
gzip -n -9 -c limited.wasm > libredwg-limited.wasm.gz
```

Limited WASM SHA-256: 85757a52490d1eefe42bded54a0d3626ee75dbf6f7339a82bb3b0a54e72292f5
Gzip SHA-256: 5d8f63aeaf8ae88ada961167365a45e40f04e5276aede647dedf98182cd6cede

Source for DWG glue `../decode.mjs`, `../geometry.mjs`, and `../worker.mjs` is distributed as readable source under GPL-3.0-only. License: [COPYING-GPL-3.0.txt](COPYING-GPL-3.0.txt).
The viewer is a separate, local experimental module. Limited WASM memory, input and entity budgets, 30-second disposable worker and numeric-only rendering reduce risk but are not an independent security audit. Only open trusted drawings. Model-space top projection only; not equivalent to AutoCAD. The public pilot does not use this engine for conversion or server processing.
