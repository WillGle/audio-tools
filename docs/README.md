# Documentation

All documentation for Audio Tools 2.x is in plain English. The product UI itself is in Vietnamese.

- [Architecture](architecture.md): backend modules, frontend files, storage, and main APIs.
- [Song recognition](song-recognition.md): default-on Chromaprint settings and toggles, startup local index, metadata editor and organize-view flows, AcoustID lookup, API, storage, privacy, and troubleshooting.
- [Library and organizer](library-and-organizer.md): album grouping, folder browsing, playback queues, destination layout, preview, apply, and rollback.
- [Scoring methodology](audio-scoring-methodology.md): measurements, score rules, verdict groups, and limits.
- [Detectors and dependencies](audio-detectors.md): tools used, licenses, and optional detectors.
- [Test results](audio-test-results.md): automated tests, synthetic fixtures, measured examples, UI checks, and limitations.
- [UI and UI3 rules](ui.md): three-workspace navigation, library gallery and folders, multiple queues, detailed audio-analysis inspector, history/undo, UI3 tokens, user-flow state machine, accessibility, and responsive layout.
- [Deployment](deployment.md): Docker image install/update/uninstall, Windows installer and update flow, systemd, reverse proxy, and Navidrome pairing.
- [CI and image builds](ci.md): GitHub Actions workflows, Windows installer builds, checks, GHCR tags, and local commands.

Generated example outputs from the current scoring engine are in [`examples/`](examples/).
