"""Read and edit common music metadata tags without touching audio content."""
import calendar
from datetime import date
import re
from pathlib import Path

import mutagen
from mediafile import MediaFile

EDITABLE_FIELDS = ('title', 'artist', 'album', 'albumartist', 'track', 'disc', 'year', 'genre', 'composer')
_TEXT_FIELDS = {'title', 'artist', 'album', 'albumartist'}


def _text(value):
    if value is None:
        return ''
    if isinstance(value, (list, tuple)):
        return '; '.join(str(v).strip() for v in value if str(v).strip())
    return str(value).strip()


def _raw_value(value):
    if isinstance(value, bytes):
        return f'[{len(value)} bytes]'
    if isinstance(value, (list, tuple)):
        return '; '.join(_raw_value(v) for v in value)
    text = str(value)
    return text if len(text) <= 500 else text[:497] + '...'


def _raw_tags(audio):
    tags = getattr(getattr(audio, 'mgfile', None), 'tags', None)
    if not tags:
        return []
    items = []
    for key in sorted(tags.keys(), key=lambda item: str(item).lower()):
        try:
            value = tags[key]
        except Exception:
            continue
        name = str(key)
        if any(token in name.upper() for token in ('APIC', 'COVR', 'METADATA_BLOCK_PICTURE', 'PICTURE')):
            display = '[ảnh bìa]'
        else:
            display = _raw_value(value)
        items.append({'key': name, 'value': display})
        if len(items) >= 300:
            break
    return items


def _read_basic_with_mutagen(path):
    fields = {key: '' for key in EDITABLE_FIELDS}
    try:
        audio = mutagen.File(path, easy=True)
    except Exception:
        audio = None
    if audio is None:
        return fields, []
    def first(*keys):
        for key in keys:
            try:
                values = audio.get(key) or []
            except Exception:
                values = []
            if values:
                return _text(values[0])
        return ''
    fields['title'] = first('title')
    fields['artist'] = first('artist')
    fields['album'] = first('album')
    fields['albumartist'] = first('albumartist', 'album artist')
    track = first('tracknumber')
    disc = first('discnumber')
    fields['track'] = track.split('/')[0].strip() if track else ''
    fields['disc'] = disc.split('/')[0].strip() if disc else ''
    date_text = first('date', 'year')
    fields['year'] = date_text[:4] if len(date_text) >= 4 and date_text[:4].isdigit() else ''
    fields['genre'] = first('genre')
    fields['composer'] = first('composer')
    raw = []
    try:
        raw_audio = mutagen.File(path)
        raw = _raw_tags(raw_audio)
    except Exception:
        pass
    return fields, raw


def read_metadata(path):
    p = Path(path)
    data = {
        'filepath': str(p),
        'format': p.suffix.lstrip('.').upper(),
        'editable': True,
        'error': None,
        'filename_title': p.stem,
        'fields': {key: '' for key in EDITABLE_FIELDS},
        'raw_tags': [],
    }
    try:
        audio = MediaFile(p)
        track = audio.track or ''
        track_total = audio.tracktotal or ''
        disc = audio.disc or ''
        disc_total = audio.disctotal or ''
        date_value = audio.date
        year = date_value.year if date_value else (audio.year or '')
        data['format'] = audio.format or data['format']
        data['fields'] = {
            'title': _text(audio.title),
            'artist': _text(audio.artist),
            'album': _text(audio.album),
            'albumartist': _text(audio.albumartist),
            'track': f'{track}/{track_total}' if track and track_total else str(track or ''),
            'disc': f'{disc}/{disc_total}' if disc and disc_total else str(disc or ''),
            'year': str(year or ''),
            'genre': _text(audio.genre),
            'composer': _text(audio.composer),
        }
        data['raw_tags'] = _raw_tags(audio)
    except Exception as exc:
        try:
            fields, raw = _read_basic_with_mutagen(p)
            data['fields'] = fields
            data['raw_tags'] = raw
        except Exception:
            pass
        data['editable'] = False
        data['error'] = f'Không đọc được metadata để chỉnh sửa: {exc}'
    return data


def _clear(audio, field):
    try:
        delattr(audio, field)
    except Exception:
        pass


def _set_number_pair(audio, field, total_field, raw, label):
    text = _text(raw)
    if not text:
        _clear(audio, field)
        _clear(audio, total_field)
        return
    parts = text.split('/', 1)
    number = parts[0].strip()
    total = parts[1].strip() if len(parts) == 2 else None
    if not number.isdigit() or int(number) <= 0:
        raise ValueError(f'{label} phải là số dương hoặc dạng 3/12')
    setattr(audio, field, int(number))
    if total is not None:
        if not total:
            _clear(audio, total_field)
        elif not total.isdigit():
            raise ValueError(f'Tổng {label.lower()} phải là số dương')
        else:
            setattr(audio, total_field, int(total))


def _set_year(audio, raw):
    text = _text(raw)
    if not text:
        _clear(audio, 'date')
        return
    if not re.fullmatch(r'\d{4}', text):
        raise ValueError('Năm phải gồm 4 chữ số (ví dụ 2024)')
    year = int(text)
    if not 1000 <= year <= 2999:
        raise ValueError('Năm phải nằm trong khoảng 1000–2999')
    existing = None
    try:
        existing = audio.date
    except Exception:
        existing = None
    month = existing.month if existing and existing.year == year else 1
    day = existing.day if existing and existing.year == year else 1
    day = min(day, calendar.monthrange(year, month)[1])
    audio.date = date(year, month, day)


def write_metadata(path, fields):
    p = Path(path)
    unknown = sorted(set(fields) - set(EDITABLE_FIELDS))
    if unknown:
        raise ValueError(f'Trường metadata không hỗ trợ: {", ".join(unknown)}')
    try:
        audio = MediaFile(p)
    except Exception as exc:
        raise ValueError(f'Định dạng chưa hỗ trợ ghi metadata: {p.suffix.lower()} ({exc})')
    for key in EDITABLE_FIELDS:
        if key not in fields:
            continue
        raw = fields[key] if fields[key] is not None else ''
        if key in _TEXT_FIELDS:
            value = _text(raw)
            if value:
                setattr(audio, key, value)
            else:
                _clear(audio, key)
        elif key in ('track', 'disc'):
            _set_number_pair(audio, key, 'tracktotal' if key == 'track' else 'disctotal', raw,
                             'Bài' if key == 'track' else 'Đĩa')
        elif key == 'year':
            _set_year(audio, raw)
        elif key == 'genre':
            value = _text(raw)
            if value:
                audio.genres = [value]
            else:
                _clear(audio, 'genres')
        elif key == 'composer':
            value = _text(raw)
            if value:
                audio.composers = [value]
            else:
                _clear(audio, 'composers')
    try:
        audio.save()
    except Exception as exc:
        raise RuntimeError(f'Không lưu được metadata: {exc}')
    return read_metadata(p)
