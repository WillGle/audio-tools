# CI and image builds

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
2. Install system tools: `ffmpeg`, `flac`, `libchromaprint-tools`.
3. Set up `uv` with cache keyed by `uv.lock`.
4. `uv sync --frozen --extra dev`.
5. `python -m compileall -q app.py core organize_library.py check_hires.py`.
6. `uv run pytest -q`.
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

## Local equivalent

```bash
# Python tests
uv sync --extra dev
uv run pytest -q
uv run python check_hires.py

# Frontend checks
node --check static/app.js
python scripts/check_ui.py

# Docker build and smoke test
docker build -t audio-tools:local .
docker run -d --name audio-tools-local -p 5050:5050 -v "$PWD/tests:/music:ro" audio-tools:local
curl -fsS http://127.0.0.1:5050/api/health
docker rm -f audio-tools-local
```

The test suite needs `ffmpeg` and `flac` in `PATH`. `fpcalc` and `rsgain` are optional.
