# Third-party components bundled with the Windows build

The portable Windows app and installer bundle these command-line tools so a
fresh Windows machine can analyze FLAC/MP3/AAC files and measure loudness
without installing anything else. The binaries are unmodified upstream builds.
Their license files are copied into `_internal/tools/licenses/` during the
build.

| Component | Version | License | Source |
| --- | --- | --- | --- |
| FFmpeg (`ffmpeg.exe`, `ffprobe.exe`, shared DLLs) | 8.1 shared GPL build from FFmpeg-Builds | GPL-3.0-or-later (build includes GPL components) | https://github.com/FFmpeg-Builds/FFmpeg-Builds |
| FLAC (`flac.exe`, `metaflac.exe`, `libFLAC.dll`, `libFLAC++.dll`) | 1.5.0 Win64 | BSD-3-Clause / LGPL / GPL notices in upstream archive | https://github.com/xiph/flac/releases/tag/1.5.0 |
| rsgain | 3.8 Win64 | See upstream LICENSE.txt / LICENSE-CRCpp.txt | https://github.com/complexlogic/rsgain/releases/tag/v3.8 |
| Chromaprint `fpcalc` | 1.6.2 | LGPL-2.1-or-later (Chromaprint) | https://github.com/acoustid/chromaprint/releases/tag/v1.6.2 |

Python dependencies are distributed under their respective open-source
licenses; see the package metadata for FastAPI, Starlette, Uvicorn, Pydantic,
NumPy, Mutagen, MediaFile, and their transitive dependencies.
