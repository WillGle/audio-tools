"""Safe same-folder rename for library audio files.

Renames keep the file inside its current folder, preserve the audio extension,
never overwrite another entry, and use the organizer rollback journal so the
move can be undone.  Quality and recognition caches are remapped by the caller.
"""
from pathlib import Path

from core.organizer import ROLLBACK_NAME
from core.paths import vault_path
from core.vault_tiering import AUDIO_EXTENSIONS, execute_tiering

INVALID_FILENAME_CHARS = set('/\\:*?"<>|\x00')
RESERVED_WINDOWS_NAMES = {
    'CON', 'PRN', 'AUX', 'NUL',
    *(f'COM{i}' for i in range(1, 10)),
    *(f'LPT{i}' for i in range(1, 10)),
}


def validate_new_filename(filename, suffix):
    """Return a safe filename with the original audio extension preserved."""
    if not isinstance(filename, str):
        raise ValueError('Tên tệp không hợp lệ.')
    name = filename.strip()
    if not name or name in {'.', '..'}:
        raise ValueError('Tên tệp không được để trống.')
    if any(ord(char) < 32 or ord(char) == 127 or char in INVALID_FILENAME_CHARS for char in name):
        raise ValueError('Tên tệp không được chứa ký tự đường dẫn / \\ : * ? " < > | hoặc ký tự điều khiển.')
    if name.startswith('.') or name.endswith((' ', '.')):
        raise ValueError('Tên tệp không được bắt đầu bằng dấu chấm hoặc kết thúc bằng khoảng trắng/dấu chấm.')
    supplied_suffix = Path(name).suffix
    if supplied_suffix:
        if supplied_suffix.lower() != suffix.lower():
            raise ValueError(f'Phải giữ nguyên định dạng tệp ({suffix}).')
        stem = name[:-len(supplied_suffix)]
        name = stem + suffix
    else:
        stem = name
        name = stem + suffix
    if not stem.strip(' .') or Path(name).stem.upper() in RESERVED_WINDOWS_NAMES:
        raise ValueError('Tên tệp phải có tên bài hợp lệ phía trước đuôi tệp.')
    if len(name.encode('utf-8')) > 255:
        raise ValueError('Tên tệp dài quá 255 byte; hãy rút gọn.')
    return name


def rename_file(root, filepath, filename):
    root = Path(root).resolve()
    source = vault_path(root, filepath)
    if not source.is_file():
        raise FileNotFoundError('Không tìm thấy tệp âm thanh.')
    if source.suffix.lower() not in AUDIO_EXTENSIONS:
        raise ValueError('Định dạng tệp không hỗ trợ đổi tên.')
    try:
        raw = Path(filepath)
        raw_path = raw if raw.is_absolute() else root / raw
        if raw_path.is_symlink():
            raise ValueError('Không đổi tên tệp qua symlink; hãy chọn tệp gốc.')
    except OSError as exc:
        raise ValueError(f'Không kiểm tra được đường dẫn: {exc}')
    old_rel = str(source.relative_to(root))
    new_name = validate_new_filename(filename, source.suffix)
    destination = vault_path(root, source.parent / new_name)
    if destination.parent != source.parent:
        raise ValueError('Chỉ được đổi tên trong cùng thư mục hiện tại.')
    if destination == source:
        raise ValueError('Tên tệp mới trùng với tên hiện tại.')
    if destination.exists() or destination.is_symlink():
        raise FileExistsError('Tên tệp đã tồn tại trong thư mục; không ghi đè.')
    new_rel = str(destination.relative_to(root))
    result = execute_tiering(
        root,
        [{'original_path': old_rel, 'dest_path': new_rel}],
        mode='move',
        rollback_name=ROLLBACK_NAME,
    )
    if not result.get('success') or result.get('success_count') != 1:
        detail = '; '.join(result.get('errors') or []) or 'Không đổi tên được tệp.'
        raise RuntimeError(detail)
    return {
        'success': True,
        'old_path': old_rel,
        'new_path': new_rel,
        'filename': destination.name,
        'removed_empty_folders': result.get('removed_empty_folders', 0),
        'message': f'Đã đổi tên tệp thành {destination.name}.',
    }
