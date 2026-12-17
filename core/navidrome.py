import hashlib
import json
from pathlib import Path
import random
import string
import urllib.parse
import urllib.request
import urllib.error

SMART_PLAYLISTS_TEMPLATES = {
    "True_HiRes.nsp": {
        "name": "Hi-Res — phổ đạt",
        "description": "Lọc tag chất lượng 'Hi-Res — phổ đạt'; không xác minh nguồn master.",
        "content": {
            "all": [
                {"comment": {"contains": "Hi-Res — phổ đạt"}}
            ],
            "sort": "artist",
            "order": "asc"
        }
    },
    "Fake_HiRes.nsp": {
        "name": "Nghi upscale / fake Hi-Res",
        "description": "Lọc tag 'Nghi upscale / fake Hi-Res' hoặc 'Fake Hi-Res — padding bit'.",
        "content": {
            "any": [
                {"comment": {"contains": "Nghi upscale / fake Hi-Res"}},
                {"comment": {"contains": "Fake Hi-Res — padding bit"}}
            ],
            "sort": "artist",
            "order": "asc"
        }
    },
    "CD_Lossless_16_44.nsp": {
        "name": "CD Lossless chuẩn (16-bit / 44.1 kHz)",
        "description": "Lọc nhạc Lossless chuẩn Redbook CD 16-bit 44.1kHz",
        "content": {
            "all": [
                {"bitDepth": {"is": 16}},
                {"sampleRate": {"is": 44100}}
            ],
            "sort": "artist",
            "order": "asc"
        }
    },
    "DSD_Direct.nsp": {
        "name": "DSD Direct (DSF / DFF)",
        "description": "Lọc toàn bộ file định dạng 1-bit DSD (Direct Stream Digital)",
        "content": {
            "all": [
                {"suffix": {"in": ["dsf", "dff"]}}
            ],
            "sort": "artist",
            "order": "asc"
        }
    },
    "Review_Needed.nsp": {
        "name": "Cần kiểm tra",
        "description": "Lọc tag nghi fake/upscale, lỗi toàn vẹn hoặc phổ cần xem xét.",
        "content": {
            "any": [
                {"comment": {"contains": "Lỗi toàn vẹn"}},
                {"comment": {"contains": "Nghi upscale / fake Hi-Res"}},
                {"comment": {"contains": "Fake Hi-Res — padding bit"}},
                {"comment": {"contains": "phổ cần xem xét"}}
            ],
            "sort": "artist",
            "order": "asc"
        }
    }
}

def get_available_smart_playlists(vault_dir: Path):
    """Lấy danh sách các Smart Playlist định dạng .nsp cho Navidrome và trạng thái tồn tại."""
    playlists = []
    target_dir = Path(vault_dir)
    for filename, item in SMART_PLAYLISTS_TEMPLATES.items():
        file_path = target_dir / filename
        playlists.append({
            'filename': filename,
            'name': item['name'],
            'description': item['description'],
            'content': item['content'],
            'installed': file_path.exists(),
            'path': str(file_path)
        })
    return {'success': True, 'playlists': playlists, 'vault_dir': str(target_dir)}

def create_smart_playlists(vault_dir: Path, playlist_keys: list = None):
    """Tạo các file .nsp vào thư mục kho nhạc để Navidrome tự nhận diện Smart Playlists."""
    target_dir = Path(vault_dir)
    if not target_dir.exists():
        return {'success': False, 'message': f"Thư mục kho nhạc {target_dir} không tồn tại!"}
    
    created = []
    errors = []
    keys_to_process = playlist_keys if playlist_keys else list(SMART_PLAYLISTS_TEMPLATES.keys())
    
    for filename in keys_to_process:
        if filename not in SMART_PLAYLISTS_TEMPLATES:
            continue
        try:
            file_path = target_dir / filename
            data = SMART_PLAYLISTS_TEMPLATES[filename]['content']
            with open(file_path, 'w', encoding='utf-8') as f:
                json.dump(data, f, indent=2, ensure_ascii=False)
            created.append(filename)
        except Exception as e:
            errors.append(f"{filename}: {str(e)}")
            
    if errors:
        return {
            'success': False,
            'message': f"Tạo được {len(created)} playlists, lỗi {len(errors)}: {'; '.join(errors)}",
            'created': created
        }
    return {
        'success': True,
        'message': f"Đã cài đặt thành công {len(created)} Smart Playlists vào kho nhạc!",
        'created': created
    }


def _build_auth_params(username, password):
    salt = ''.join(random.choices(string.ascii_letters + string.digits, k=12))
    token = hashlib.md5((password + salt).encode('utf-8')).hexdigest()
    return {
        'u': username,
        't': token,
        's': salt,
        'v': '1.16.1',
        'c': 'HiResVaultCompanion',
        'f': 'json'
    }

def _request(server_url, username, password, endpoint, *, timeout=8, **params):
    url = server_url.rstrip('/') + f'/rest/{endpoint}.view'
    params = {**_build_auth_params(username, password), **params}
    req = urllib.request.Request(f"{url}?{urllib.parse.urlencode(params)}",
                                headers={'User-Agent': 'HiResVaultCompanion/1.0'})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.loads(response.read().decode('utf-8')).get('subsonic-response', {})


def test_navidrome_connection(server_url, username, password):
    try:
        sub_resp = _request(server_url, username, password, 'ping')
        if sub_resp.get('status') == 'ok':
            return {
                'success': True,
                'message': f"Kết nối Navidrome thành công! Phiên bản Subsonic API: {sub_resp.get('version', '1.16.1')}",
                'server_version': sub_resp.get('version')
            }
        err = sub_resp.get('error', {})
        return {
            'success': False,
            'message': f"Lỗi từ Navidrome: {err.get('message', 'Xác thực thất bại')} (Mã lỗi: {err.get('code')})"
        }
    except urllib.error.HTTPError as e:
        return {'success': False, 'message': f"Lỗi HTTP {e.code}: {e.reason}"}
    except Exception as e:
        return {'success': False, 'message': f"Không thể kết nối đến Navidrome tại {server_url}: {str(e)}"}

def trigger_navidrome_scan(server_url, username, password, full_scan=False):
    try:
        params = {'fullScan': 'true'} if full_scan else {}
        sub_resp = _request(server_url, username, password, 'startScan', timeout=10, **params)
        if sub_resp.get('status') == 'ok':
            scan_status = sub_resp.get('scanStatus', {})
            return {
                'success': True,
                'message': "Đã kích hoạt quét thư viện Navidrome thành công!",
                'scanning': scan_status.get('scanning', True),
                'count': scan_status.get('count')
            }
        err = sub_resp.get('error', {})
        return {
            'success': False,
            'message': f"Lỗi yêu cầu quét: {err.get('message', 'Không thành công')}"
        }
    except Exception as e:
        return {'success': False, 'message': f"Lỗi khi gửi yêu cầu quét Navidrome: {str(e)}"}

def get_navidrome_scan_status(server_url, username, password):
    try:
        sub_resp = _request(server_url, username, password, 'getScanStatus')
        if sub_resp.get('status') == 'ok':
            scan_status = sub_resp.get('scanStatus', {})
            return {
                'success': True,
                'scanning': scan_status.get('scanning', False),
                'count': scan_status.get('count')
            }
        return {'success': False, 'scanning': False, 'count': None}
    except Exception as e:
        return {'success': False, 'error': str(e), 'scanning': False, 'count': None}
