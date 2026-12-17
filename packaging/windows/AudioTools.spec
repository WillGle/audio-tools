# -*- mode: python ; coding: utf-8 -*-
from pathlib import Path
from PyInstaller.utils.hooks import collect_submodules

ROOT = Path(SPECPATH).resolve().parents[1]
WINDOWS = ROOT / 'packaging' / 'windows'

datas = [
    (str(ROOT / 'static'), 'static'),
    (str(ROOT / 'core' / 'audio_scoring' / 'rules.v1.json'), 'core/audio_scoring'),
]
# Keep scoring sources beside the rules file so engine_signature() and load_config()
# behave the same in frozen builds as in source checkouts.
for source in sorted((ROOT / 'core' / 'audio_scoring').glob('*.py')):
    if source.name != '__pycache__':
        datas.append((str(source), 'core/audio_scoring'))
if (WINDOWS / 'audio-tools.ico').is_file():
    datas.append((str(WINDOWS / 'audio-tools.ico'), '.'))
if (WINDOWS / 'THIRD_PARTY_NOTICES.md').is_file():
    datas.append((str(WINDOWS / 'THIRD_PARTY_NOTICES.md'), '.'))
tools = WINDOWS / 'tools'
if tools.is_dir():
    datas.append((str(tools), 'tools'))
else:
    raise SystemExit('Bundled tools are missing. Run packaging/windows/fetch-tools.ps1 first.')

hiddenimports = []
for package in ('core', 'uvicorn', 'fastapi', 'starlette', 'pydantic', 'anyio', 'mutagen', 'mediafile'):
    hiddenimports += collect_submodules(package)
hiddenimports += ['tkinter', 'tkinter.ttk']
for module in (
    'uvicorn.logging',
    'uvicorn.loops.auto',
    'uvicorn.loops.asyncio',
    'uvicorn.protocols.http.auto',
    'uvicorn.protocols.http.h11_impl',
    'uvicorn.protocols.websockets.auto',
    'uvicorn.lifespan.on',
    'uvicorn.lifespan.off',
):
    hiddenimports.append(module)

a = Analysis(
    [str(ROOT / 'run_desktop.py')],
    pathex=[str(ROOT)],
    binaries=[],
    datas=datas,
    hiddenimports=sorted(set(hiddenimports)),
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['pytest', 'playwright', 'IPython'],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='AudioTools',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=str(WINDOWS / 'audio-tools.ico'),
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='AudioTools',
)
