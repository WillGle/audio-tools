# CI and image/release builds

Two GitHub Actions workflows define checks and releases.

## `.github/workflows/ci.yml`

Triggers:

- `pull_request`
- `workflow_dispatch`
- `workflow_call` (used by `build.yml`)

Jobs:

### `test`

Matrix: Python 3.11 and 3.13 on `ubuntu-latest`.

Steps:

1. Checkout repository.
2. Install system tools: `ffmpeg`, `flac`, `libchromaprint-tools` (`fpcalc` for recognition and fingerprint tests).
3. Set up `uv` with cache keyed by `uv.lock`.
4. `uv sync --frozen --extra dev`.
5. `python -m compileall -q app.py core run_desktop.py organize_library.py check_hires.py`.
6. `uv run pytest -q` (scoring, organizer/library, metadata editor, default-on song-recognition config toggles and startup auto-index behavior, song recognition with mocked `fpcalc`/AcoustID responses, desktop launcher, path safety). API tests set `AUDIO_TOOLS_AUTO_INDEX=0` so importing the FastAPI app does not start a background index during unit tests.
7. `uv run python check_hires.py` (help text smoke check).

### `frontend`

Steps:

1. Checkout repository.
2. Set up Node 22.
3. `node --check static/app.js`.
4. Set up Python 3.13.
5. `python scripts/check_ui.py`.

`scripts/check_ui.py` checks:

- required static files exist
- `static/index.html` parses and has no duplicate IDs
- every CSS custom property used in `style.css` exists in `tokens.css`
- dark theme tokens exist
- `style.css` contains no hard-coded `#hex`, `rgb()`, `rgba()`, `hsl()`, or `hsla()` colors
- Vietnamese-capable fonts exist in `tokens.css` and organizer path boxes use the sans stack

### `docker`

Steps:

1. Checkout repository.
2. Set up Docker Buildx.
3. Build `audio-tools:ci` without pushing, using GitHub Actions cache.
4. Run the container on port 5050 with `tests/` mounted read-only at `/music`, wait for `GET /api/health`, print logs, remove the container.

## `.github/workflows/build.yml`

Triggers:

- push to `main`
- push tags matching `v*`
- `workflow_dispatch`

Jobs:

### `ci`

Calls `./.github/workflows/ci.yml` as a reusable workflow. The Docker publish job waits for this to pass.

### `docker`

Steps:

1. Checkout repository.
2. Convert `github.repository` to lowercase for GHCR.
3. Set up QEMU and Docker Buildx.
4. Log in to `ghcr.io` with `GITHUB_TOKEN`.
5. Generate tags and labels with `docker/metadata-action`:
   - branch tag, e.g. `main`
   - git tag, e.g. `v2.0.0`
   - semver `2.0.0` and `2.0`
   - short SHA with `sha-` prefix
   - `latest` on the default branch
6. Build and push `linux/amd64` and `linux/arm64` images with GHA cache, SBOM, and provenance.

Image name: `ghcr.io/<owner>/<repo>`.

Permissions: workflow requests `contents: read` and `packages: write`. If repository or organization policy blocks package writes, enable it in Settings → Actions → General → Workflow permissions or replace the token with a PAT secret.

### `windows`

Runs on `windows-latest` after CI passes.

Steps:

1. Checkout repository.
2. Resolve installer version from a `v*` tag or `APP_VERSION` in `app.py` (must be `x.y.z`).
3. Set up Python 3.12 x64 and install `requirements.txt` plus `pyinstaller`.
4. Cache downloaded Windows tools under `packaging/windows/.cache`, install Inno Setup 6 via Chocolatey.
5. Run `packaging/windows/build-installer.ps1`:
   - downloads and verifies FFmpeg 8.1 shared, FLAC 1.5.0, rsgain 3.8, and Chromaprint fpcalc 1.6.2 into `packaging/windows/tools`;
   - builds the portable onedir app with PyInstaller `AudioTools.spec` into `build/windows/dist/AudioTools`;
   - compiles `packaging/windows/AudioTools.iss` into `build/windows/installer/AudioTools-Setup-<version>.exe` and writes a `.sha256` file.
6. Smoke-test the built executable:
   - `AudioTools.exe --self-test` must exit 0 (bundled tools, static files, scoring rules, app import);
   - `AudioTools.exe --headless --no-browser` must serve `/api/health` with `app=audio-tools` and `/` with HTTP 200;
   - generate a synthetic WAV file in the music folder and call `POST /api/scoring/analyze` to verify bundled FFmpeg/ffprobe run inside the frozen app.
7. Smoke-test the installer lifecycle silently:
   - install to a temporary app directory with a pre-seeded music folder in `%APPDATA%\AudioTools\config.ini`;
   - verify the executable and preserved music folder;
   - run the installer again as an in-place upgrade;
   - run the uninstaller with `/VERYSILENT /SUPPRESSMSGBOXES` and verify application files are removed while the music folder and cache marker file remain.
8. Upload `AudioTools-Setup-<version>.exe` and `.sha256` as an Actions artifact.
9. For tags `v*`, create or reuse the GitHub Release and attach the installer and checksum. This requires job-level `contents: write`.

The job sets `contents: write`; the default token can publish releases when repository Actions permissions allow it.

## Local equivalent

```bash
# Python tests
uv sync --extra dev
uv run pytest -q
uv run python check_hires.py

# Frontend checks
node --check static/app.js
python scripts/check_ui.py

# Docker build, container smoke test, and lifecycle script test
docker build -t audio-tools:local .
docker run -d --name audio-tools-local -p 5050:5050 -v "$PWD/tests:/music:ro" audio-tools:local
curl -fsS http://127.0.0.1:5050/api/health
docker rm -f audio-tools-local

./scripts/audio-tools-docker.sh install --home /tmp/audio-tools-test \
  --project audio-tools-test --image audio-tools:local --no-pull \
  --music-dir /tmp/music-test --port 5058 --bind 127.0.0.1
./scripts/audio-tools-docker.sh status --home /tmp/audio-tools-test --project audio-tools-test
./scripts/audio-tools-docker.sh update --home /tmp/audio-tools-test --project audio-tools-test --no-pull
./scripts/audio-tools-docker.sh uninstall --home /tmp/audio-tools-test --project audio-tools-test --purge --yes
```

Windows installer (run on Windows with Python 3.12 x64 and Inno Setup 6):

```powershell
python -m pip install -r requirements.txt pyinstaller
powershell -ExecutionPolicy Bypass -File packaging\windows\build-installer.ps1 -Version 2.0.0
```

The test suite needs `ffmpeg` and `flac` in `PATH`. `fpcalc` and `rsgain` are optional. API tests set `AUDIO_TOOLS_AUTO_INDEX=0` to avoid background indexing during test imports; the startup auto-index behavior itself is tested with a dedicated case using fake `fpcalc`.
