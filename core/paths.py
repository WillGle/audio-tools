from pathlib import Path
import os
import sys


def resource_root():
    """Directory that holds bundled static files and read-only data."""
    frozen_root = getattr(sys, '_MEIPASS', None)
    if frozen_root:
        return Path(frozen_root)
    return Path(__file__).resolve().parent.parent


def resource_path(*parts):
    return resource_root().joinpath(*parts)


def cache_directory():
    if os.environ.get('AUDIO_TOOLS_CACHE_DIR'):
        default = Path(os.environ['AUDIO_TOOLS_CACHE_DIR']).expanduser()
    elif os.environ.get('VERCEL'):
        default = Path('/tmp/audio-tools/cache')
    elif getattr(sys, 'frozen', False):
        if os.name == 'nt':
            base = Path(os.environ.get('LOCALAPPDATA', Path.home() / 'AppData' / 'Local'))
            default = base / 'AudioTools' / 'cache'
        elif sys.platform == 'darwin':
            default = Path.home() / 'Library' / 'Application Support' / 'AudioTools' / 'cache'
        else:
            default = Path(os.environ.get('XDG_CACHE_HOME', Path.home() / '.cache')) / 'audio-tools'
    else:
        default = Path(__file__).resolve().parent.parent / 'cache'
    path = Path(default).expanduser().resolve()
    path.mkdir(parents=True, exist_ok=True)
    return path


def vault_path(root, value):
    """Resolve paths inside the vault, including symlink targets."""
    root = Path(root).resolve()
    path = (root / value).resolve()
    if not path.is_relative_to(root) or path == root:
        raise ValueError('Đường dẫn phải nằm trong thư viện nhạc')
    return path


def vault_folder(root, value):
    """Resolve a folder inside the vault; the vault root itself is allowed."""
    root = Path(root).resolve()
    raw = str(value or '').strip()
    if raw in ('', '.'):
        return root
    path = (root / raw).resolve()
    if not path.is_relative_to(root):
        raise ValueError('Đường dẫn phải nằm trong thư viện nhạc')
    return path
