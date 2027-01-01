# Blood Lab
Experimental CRC-32/ISO-HDLC benchmark. No conversion routes use Blood.
Compiled from main.blood and package.blood with the official Blood 0.0.30 x86_64 Linux release
https://github.com/anomalyco/blood/releases/tag/v0.0.30 (MIT; upstream source commit c28f09053cb2fdabfd3bd6ee6aa8222ad3614309).
Compiler distribution SHA-256: 634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab.
Clang and LLD 19.1.7; build in this folder:
`blood build hello --target wasm32-unknown-unknown --emit cdylib --release --offline -o lab.wasm`.
WASM SHA-256: 743c70341034b7a5fb1994f4a66efc00120140e6863b0f1872a4aaba924c4db3.
No WebAssembly imports. Exported memory and CRC function receive only the bytes chosen for this bounded test.
See LICENSE, THIRD-PARTY-NOTICES.md, UNICODE-LICENSE.txt for upstream notices.
No cryptographic security claims: CRC32 is a non-cryptographic checksum.
