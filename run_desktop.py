"""Desktop launcher used by the Windows installer and for local development.

It sets the music/cache environment, puts bundled command-line audio tools on
PATH, starts the FastAPI app without opening a console, and opens the browser.
"""
import argparse
import configparser
import json
import logging
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
import webbrowser

APP_NAME = 'Audio Tools'


def _frozen():
    return bool(getattr(sys, 'frozen', False))


def config_file_path():
    override = os.environ.get('AUDIO_TOOLS_CONFIG')
    if override:
        return Path(override).expanduser()
    if os.name == 'nt':
        base = Path(os.environ.get('APPDATA', Path.home() / 'AppData' / 'Roaming'))
        return base / 'AudioTools' / 'config.ini'
    base = Path(os.environ.get('XDG_CONFIG_HOME', Path.home() / '.config'))
    return base / 'audio-tools' / 'config.ini'


def read_desktop_config(path=None):
    path = Path(path) if path else config_file_path()
    parser = configparser.ConfigParser()
    if not path.is_file():
        return {}
    for encoding in ('utf-8-sig', 'utf-8', 'mbcs'):
        try:
            with path.open('r', encoding=encoding) as handle:
                parser.read_file(handle)
            break
        except (UnicodeDecodeError, LookupError):
            parser = configparser.ConfigParser()
            continue
        except (OSError, configparser.Error):
            return {}
    values = {}
    if parser.has_section('app'):
        values['music_dir'] = parser.get('app', 'music_dir', fallback='').strip()
    if parser.has_section('server'):
        values['port'] = parser.get('server', 'port', fallback='').strip()
        values['host'] = parser.get('server', 'host', fallback='').strip()
        values['open_browser'] = parser.get('server', 'open_browser', fallback='').strip()
    return {k: v for k, v in values.items() if v}


def default_cache_dir():
    if os.name == 'nt':
        base = Path(os.environ.get('LOCALAPPDATA', Path.home() / 'AppData' / 'Local'))
        return base / 'AudioTools' / 'cache'
    return Path(os.environ.get('XDG_CACHE_HOME', Path.home() / '.cache')) / 'audio-tools'


def _bundled_tools_dir():
    if not _frozen():
        candidate = Path(__file__).resolve().parent / 'packaging' / 'windows' / 'tools'
        return candidate if candidate.is_dir() else None
    candidate = Path(getattr(sys, '_MEIPASS', Path(__file__).resolve().parent)) / 'tools'
    return candidate if candidate.is_dir() else None


def resolve_settings(args, env=None, config_path=None):
    env = os.environ if env is None else env
    cfg = read_desktop_config(config_path)
    vault = (getattr(args, 'vault', None) or env.get('HIRES_VAULT_DIR') or cfg.get('music_dir')
             or str(Path.home() / 'Music'))
    cache = (getattr(args, 'cache_dir', None) or env.get('AUDIO_TOOLS_CACHE_DIR')
             or str(default_cache_dir()))
    raw_port = getattr(args, 'port', None) or env.get('PORT') or cfg.get('port') or 5050
    try:
        port = int(raw_port)
    except (TypeError, ValueError) as exc:
        raise ValueError(f'Cổng không hợp lệ: {raw_port}') from exc
    if not 1 <= port <= 65535:
        raise ValueError(f'Cổng không hợp lệ: {port}')
    host = getattr(args, 'host', None) or env.get('HOST') or cfg.get('host') or '127.0.0.1'
    open_browser = not bool(getattr(args, 'no_browser', False))
    if cfg.get('open_browser') and not getattr(args, 'no_browser', False):
        open_browser = cfg['open_browser'].strip().lower() not in ('0', 'false', 'no', 'off')
    return {
        'vault': Path(vault).expanduser().resolve(),
        'cache': Path(cache).expanduser().resolve(),
        'port': port,
        'host': host,
        'open_browser': open_browser,
        'headless': bool(getattr(args, 'headless', False)),
    }


def prepare_environment(settings):
    os.environ['HIRES_VAULT_DIR'] = str(settings['vault'])
    os.environ['AUDIO_TOOLS_CACHE_DIR'] = str(settings['cache'])
    os.environ['HOST'] = settings['host']
    os.environ['PORT'] = str(settings['port'])
    tools = _bundled_tools_dir()
    if tools:
        current = os.environ.get('PATH', '')
        if str(tools) not in current.split(os.pathsep):
            os.environ['PATH'] = str(tools) + os.pathsep + current
        if hasattr(os, 'add_dll_directory'):
            try:
                os.add_dll_directory(str(tools))
            except OSError:
                pass
    settings['cache'].mkdir(parents=True, exist_ok=True)
    (settings['cache'] / 'logs').mkdir(parents=True, exist_ok=True)
    return settings


def configure_logging(cache_dir):
    log_path = cache_dir / 'logs' / 'audio-tools.log'
    if sys.stdout is None or sys.stderr is None:
        stream = log_path.open('a', encoding='utf-8', buffering=1)
        if sys.stdout is None:
            sys.stdout = stream
        if sys.stderr is None:
            sys.stderr = stream
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s %(levelname)s %(name)s: %(message)s',
    )
    return log_path


def health_info(port, timeout=0.8):
    try:
        with urllib.request.urlopen(f'http://127.0.0.1:{port}/api/health', timeout=timeout) as response:
            data = json.loads(response.read().decode('utf-8'))
        if isinstance(data, dict) and data.get('status') == 'ok' and data.get('app') == 'audio-tools':
            return data
    except (OSError, ValueError, urllib.error.URLError):
        return None
    return None


def port_is_free(host, port):
    bind_host = '127.0.0.1' if host in ('0.0.0.0', '::', '') else host
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind((bind_host, port))
        except OSError:
            return False
    return True


def choose_port(host, preferred, limit=25):
    for port in range(preferred, min(65535, preferred + limit) + 1):
        if port_is_free(host, port):
            return port
    raise RuntimeError(f'Không tìm thấy cổng trống từ {preferred} đến {preferred + limit}')


def _make_server(settings):
    import uvicorn
    import app as app_module

    class DesktopServer(uvicorn.Server):
        def install_signal_handlers(self):
            return None

    config = uvicorn.Config(
        app_module.app,
        host=settings['host'],
        port=settings['port'],
        log_config=None,
        log_level='info',
        access_log=False,
    )
    return DesktopServer(config)


def _wait_for_health(port, timeout=30):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if health_info(port, timeout=0.4):
            return True
        time.sleep(0.15)
    return False


def self_test(args=None):
    base = argparse.Namespace(vault=None, cache_dir=None, port=None, host=None,
                              no_browser=True, headless=True)
    if args is not None:
        for key in ('vault', 'cache_dir', 'port', 'host'):
            value = getattr(args, key, None)
            if value is not None:
                setattr(base, key, value)
    settings = resolve_settings(base)
    prepare_environment(settings)
    configure_logging(settings['cache'])
    required = {
        'ffmpeg': ['ffmpeg', '-version'],
        'ffprobe': ['ffprobe', '-version'],
        'flac': ['flac', '--version'],
    }
    results = {}
    ok = True
    for name, command in required.items():
        executable = shutil.which(name)
        if not executable:
            results[name] = 'missing'
            ok = False
            continue
        try:
            proc = subprocess.run(command, capture_output=True, timeout=20,
                                  creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            available = proc.returncode == 0
            results[name] = (proc.stdout or proc.stderr).decode('utf-8', 'replace').splitlines()[0][:160] if available else 'failed'
            ok = ok and available
        except OSError as exc:
            results[name] = str(exc)
            ok = False
    for name in ('rsgain', 'fpcalc'):
        executable = shutil.which(name)
        results[name] = 'available' if executable else 'optional-missing'
    try:
        import app as app_module
        static_index = Path(app_module.STATIC_DIR) / 'index.html'
        results['static_index'] = str(static_index.is_file())
        ok = ok and static_index.is_file()
        from core.audio_scoring import load_config
        results['rules'] = load_config().get('version', 'unknown')
    except Exception as exc:
        results['app_import'] = f'error: {exc}'
        ok = False
    if sys.stdout is not None:
        print(json.dumps(results, ensure_ascii=False, indent=2))
    return 0 if ok else 1


def _show_error(message):
    logging.exception('Audio Tools startup failed')
    if os.name == 'nt':
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, message, APP_NAME, 0x10)
            return
        except Exception:
            pass
    if sys.stderr is not None:
        print(message, file=sys.stderr)


def run_headless(settings):
    server = _make_server(settings)
    server.run()
    return 0


def run_gui(settings):
    import tkinter as tk
    from tkinter import ttk

    log_path = settings['cache'] / 'logs' / 'audio-tools.log'

    def open_browser():
        webbrowser.open(f'http://127.0.0.1:{settings["port"]}/')

    if health_info(settings['port']) and not settings['headless']:
        if settings['open_browser']:
            open_browser()
        else:
            _show_message('Audio Tools đang chạy', f'http://127.0.0.1:{settings["port"]}/')
        return 0

    if not port_is_free(settings['host'], settings['port']):
        settings['port'] = choose_port(settings['host'], settings['port'])
        os.environ['PORT'] = str(settings['port'])

    root = tk.Tk()
    root.title(APP_NAME)
    root.geometry('520x310')
    root.minsize(440, 270)
    try:
        root.iconbitmap(default=str(Path(getattr(sys, '_MEIPASS', Path(__file__).resolve().parent)) / 'audio-tools.ico'))
    except Exception:
        pass

    frame = ttk.Frame(root, padding=16)
    frame.pack(fill='both', expand=True)
    ttk.Label(frame, text=APP_NAME, font=('Segoe UI', 16, 'bold')).pack(anchor='w')
    status_var = tk.StringVar(value='Đang khởi động máy chủ…')
    status_label = ttk.Label(frame, textvariable=status_var, font=('Segoe UI', 10, 'bold'))
    status_label.pack(anchor='w', pady=(6, 10))
    url = f'http://127.0.0.1:{settings["port"]}/'
    url_var = tk.StringVar(value=f'Địa chỉ: {url}')
    ttk.Label(frame, textvariable=url_var).pack(anchor='w')
    ttk.Label(frame, text=f'Thư viện nhạc: {settings["vault"]}', wraplength=460).pack(anchor='w', pady=(8, 0))
    ttk.Label(frame, text=f'Cache: {settings["cache"]}', wraplength=460).pack(anchor='w', pady=(2, 0))
    ttk.Label(frame, text=f'Nhật ký: {log_path}', wraplength=460).pack(anchor='w', pady=(2, 10))

    server_holder = {}
    state = {'error': None, 'opened': False, 'closing': False, 'started': time.monotonic()}

    def start_server():
        try:
            server = _make_server(settings)
            server_holder['server'] = server
            server.run()
        except Exception as exc:
            state['error'] = str(exc)
            logging.exception('Server thread failed')

    thread = threading.Thread(target=start_server, name='audio-tools-server', daemon=True)
    thread.start()

    def stop_and_close():
        if state['closing']:
            return
        state['closing'] = True
        status_var.set('Đang dừng máy chủ…')
        server = server_holder.get('server')
        if server is not None:
            server.should_exit = True
        root.after(50, wait_for_stop)

    def wait_for_stop():
        if thread.is_alive() and time.monotonic() - state['started'] < 15:
            root.after(60, wait_for_stop)
        else:
            root.destroy()

    def poll():
        if state['error']:
            status_var.set('Không khởi động được máy chủ')
            root.after(50, lambda: _show_error(
                f'Không khởi động được máy chủ.\n\n{state["error"]}\n\nNhật ký: {log_path}'))
            return
        if health_info(settings['port'], timeout=0.35):
            if not state['closing']:
                status_var.set('Đang chạy')
                if settings['open_browser'] and not state['opened']:
                    state['opened'] = True
                    open_browser()
                root.after(1000, poll)
            return
        if time.monotonic() - state['started'] > 40:
            if not state['closing']:
                status_var.set('Máy chủ chưa phản hồi')
                _show_error(f'Máy chủ chưa phản hồi sau 40 giây.\n\nNhật ký: {log_path}')
            return
        root.after(200, poll)

    buttons = ttk.Frame(frame)
    buttons.pack(fill='x', pady=(4, 0))
    open_button = ttk.Button(buttons, text='Mở giao diện', command=open_browser)
    open_button.pack(side='left')
    stop_button = ttk.Button(buttons, text='Dừng và thoát', command=stop_and_close)
    stop_button.pack(side='right')
    root.protocol('WM_DELETE_WINDOW', stop_and_close)
    root.after(200, poll)
    root.mainloop()
    return 0


def _show_message(title, message):
    if os.name == 'nt':
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, message, title, 0x40)
            return
        except Exception:
            pass
    if sys.stdout is not None:
        print(f'{title}: {message}')


def build_parser():
    parser = argparse.ArgumentParser(description='Audio Tools desktop launcher')
    parser.add_argument('--vault', help='Music library root directory')
    parser.add_argument('--cache-dir', help='Persistent cache directory')
    parser.add_argument('--port', type=int, help='Preferred HTTP port')
    parser.add_argument('--host', default=None, help='Bind address (default 127.0.0.1)')
    parser.add_argument('--no-browser', action='store_true', help='Do not open the browser automatically')
    parser.add_argument('--headless', action='store_true', help='Run the server without the control window')
    parser.add_argument('--self-test', action='store_true', help='Check bundled tools and app imports, then exit')
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.self_test:
        return self_test(args)
    try:
        settings = resolve_settings(args)
        prepare_environment(settings)
        log_path = configure_logging(settings['cache'])
    except Exception as exc:
        _show_error(f'Không chuẩn bị được môi trường chạy.\n\n{exc}')
        return 1
    try:
        settings['cache'].mkdir(parents=True, exist_ok=True)
        (settings['cache'] / 'logs').mkdir(parents=True, exist_ok=True)
        if not settings['vault'].exists():
            settings['vault'].mkdir(parents=True, exist_ok=True)
        if settings['headless']:
            return run_headless(settings)
        return run_gui(settings)
    except Exception as exc:
        logging.exception('Unhandled launcher error')
        _show_error(f'Audio Tools gặp lỗi.\n\n{exc}\n\nNhật ký: {log_path}')
        return 1


if __name__ == '__main__':
    sys.exit(main())
