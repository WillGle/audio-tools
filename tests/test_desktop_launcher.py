import json
import os
import socket
import sys
import threading
from argparse import Namespace
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

import run_desktop
from core import paths


def _args(**overrides):
    base = {'vault': None, 'cache_dir': None, 'port': None, 'host': None,
            'no_browser': False, 'headless': False}
    base.update(overrides)
    return Namespace(**base)


def test_resolve_settings_reads_utf8_bom_config_and_cli_precedence(tmp_path):
    music = tmp_path / 'Nhạc của tôi'
    cache = tmp_path / 'cache dir'
    config = tmp_path / 'config.ini'
    config.write_text(
        '\ufeff[app]\nmusic_dir=' + str(music) + '\n'
        '[server]\nport=6123\nopen_browser=0\n',
        encoding='utf-8')
    settings = run_desktop.resolve_settings(_args(), env={}, config_path=config)
    assert settings['vault'] == music.resolve()
    assert settings['port'] == 6123
    assert settings['open_browser'] is False
    assert settings['cache'] == run_desktop.default_cache_dir().resolve()

    settings = run_desktop.resolve_settings(
        _args(vault=str(tmp_path / 'arg-vault'), cache_dir=str(cache), port=7000, no_browser=False),
        env={'HIRES_VAULT_DIR': str(tmp_path / 'env-vault'), 'PORT': '6999'},
        config_path=config)
    assert settings['vault'] == (tmp_path / 'arg-vault').resolve()
    assert settings['cache'] == cache.resolve()
    assert settings['port'] == 7000

    settings = run_desktop.resolve_settings(
        _args(no_browser=True),
        env={'HIRES_VAULT_DIR': str(tmp_path / 'env-vault'), 'PORT': '6999'},
        config_path=config)
    assert settings['vault'] == (tmp_path / 'env-vault').resolve()
    assert settings['port'] == 6999
    assert settings['open_browser'] is False


def test_resolve_settings_rejects_invalid_port(tmp_path):
    with pytest.raises(ValueError):
        run_desktop.resolve_settings(_args(port=70000), env={}, config_path=tmp_path / 'missing.ini')


def test_prepare_environment_prepends_bundled_tools(tmp_path, monkeypatch):
    tools = tmp_path / 'tools'
    tools.mkdir()
    cache = tmp_path / 'cache'
    old_env = os.environ.copy()
    old_browser = os.environ.get('PATH', '')
    monkeypatch.setattr(run_desktop, '_bundled_tools_dir', lambda: tools)
    try:
        settings = {'vault': tmp_path / 'music', 'cache': cache, 'host': '127.0.0.1', 'port': 5050}
        run_desktop.prepare_environment(settings)
        assert os.environ['HIRES_VAULT_DIR'] == str(settings['vault'])
        assert os.environ['AUDIO_TOOLS_CACHE_DIR'] == str(cache)
        assert os.environ['PATH'].split(os.pathsep)[0] == str(tools)
        assert (cache / 'logs').is_dir()
    finally:
        os.environ.clear()
        os.environ.update(old_env)
    assert os.environ.get('PATH', '') == old_browser


def test_choose_port_skips_busy_port():
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind(('127.0.0.1', 0))
    sock.listen(1)
    busy = sock.getsockname()[1]
    try:
        chosen = run_desktop.choose_port('127.0.0.1', busy, limit=20)
        assert chosen != busy
        assert run_desktop.port_is_free('127.0.0.1', chosen)
    finally:
        sock.close()


def test_health_info_recognizes_audio_tools_only():
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            body = json.dumps({'status': 'ok', 'app': self.server.app_id}).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            return None

    server = HTTPServer(('127.0.0.1', 0), Handler)
    server.app_id = 'audio-tools'
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        port = server.server_address[1]
        assert run_desktop.health_info(port)['app'] == 'audio-tools'
        server.app_id = 'other-app'
        assert run_desktop.health_info(port) is None
    finally:
        server.shutdown()
        server.server_close()


def test_resource_root_uses_pyinstaller_meipass(tmp_path, monkeypatch):
    monkeypatch.setattr(sys, '_MEIPASS', str(tmp_path / 'bundle'), raising=False)
    assert paths.resource_root() == tmp_path / 'bundle'
    assert paths.resource_path('static', 'index.html') == tmp_path / 'bundle' / 'static' / 'index.html'
    monkeypatch.setenv('AUDIO_TOOLS_CACHE_DIR', str(tmp_path / 'custom-cache'))
    assert paths.cache_directory() == (tmp_path / 'custom-cache').resolve()
