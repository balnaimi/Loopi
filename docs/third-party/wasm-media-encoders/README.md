# wasm-media-encoders notices

Loopi's FLAC, MP3, and OGG Vorbis exports use
[`@cp949/wasm-media-encoders`](https://www.npmjs.com/package/@cp949/wasm-media-encoders)
version 1.2.0, installed from npm.

- `LICENSE.txt` is the MIT license for the package and its JavaScript wrapper.
- `THIRD-PARTY-LICENSES.txt` contains the notices and source locations for the
  code compiled into the bundled WASM modules, including LAME (LGPL) for MP3,
  libogg/libvorbis (BSD-style) for OGG, and libFLAC (BSD-style) for FLAC.

These files are copied into the packaged AppImage under
`resources/third-party/wasm-media-encoders`.
