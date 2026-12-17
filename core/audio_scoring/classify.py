"""Turn scoring evidence into clear library quality groups.

The groups are practical labels for sorting a music library, not a claim about
the original master.  A hi-res file is flagged when the decoded PCM itself
shows upsampling padding or a clear band limit far below the container rate.
"""
from .tools import is_lossless

LOSSY_CODECS = {'mp3', 'aac', 'vorbis', 'opus', 'wmav1', 'wmav2', 'wmapro', 'ac3', 'eac3'}


def infer_source_rate(cutoff_hz):
    """Map a detected band edge to the nearest standard source sample rate."""
    if not cutoff_hz:
        return None
    if cutoff_hz <= 26500:
        return 44100
    if cutoff_hz <= 29000:
        return 48000
    if cutoff_hz <= 51000:
        return 88200
    if cutoff_hz <= 56000:
        return 96000
    if cutoff_hz <= 98000:
        return 176400
    if cutoff_hz <= 105000:
        return 192000
    return None


def median(values):
    ordered = sorted(values)
    if not ordered:
        return None
    middle = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[middle]
    return (ordered[middle - 1] + ordered[middle]) / 2


def _quality(code, group, label, tone, summary, confidence='MEDIUM', evidence=None, **extra):
    return {
        'code': code,
        'group': group,
        'label': label,
        'tone': tone,
        'confidence': confidence,
        'summary': summary,
        'evidence': evidence or [],
        **extra,
    }


def classify(result):
    """Classify one analyze() result into a stable UI quality verdict."""
    claims = result.get('claims', {}).get('container_assertions') or {}
    rules = result.get('rules', {})
    codec = (claims.get('codec') or '').lower()
    sample_rate = claims.get('sample_rate')
    bit_depth = claims.get('bit_depth')
    integrity = rules.get('integrity', {})

    if result.get('critical_failure') or integrity.get('status') == 'FAIL':
        return _quality(
            'INTEGRITY_FAIL', 'corrupt', 'Lỗi toàn vẹn', 'danger',
            'Giải mã, frame hoặc checksum thất bại; không nên giữ bản này mà không kiểm tra lại.',
            confidence='HIGH')

    if not codec:
        return _quality('UNKNOWN', 'review', 'Chưa xác định', 'muted',
                        'Chưa đọc được thông tin luồng âm thanh.', confidence='LOW')

    if codec.startswith('dsd'):
        return _quality(
            'DSD_UNVERIFIED', 'hires', 'DSD — nguồn chưa xác thực', 'ok',
            'Định dạng DSD. Cần phân tích chuyên biệt để đánh giá nguồn DSD.',
            confidence='LOW')

    if not is_lossless(codec):
        label = 'Lossy' if codec in LOSSY_CODECS else 'Codec chưa xác thực'
        return _quality(
            'LOSSY' if codec in LOSSY_CODECS else 'UNKNOWN', 'lossy' if codec in LOSSY_CODECS else 'review',
            label, 'warn' if codec in LOSSY_CODECS else 'muted',
            f'Định dạng nén tổn hao ({codec.upper()}); không phải Hi-Res/Lossless.',
            confidence='HIGH')

    depth_rule = rules.get('bit_depth', {})
    padding = any(e.get('code') == 'BIT_DEPTH_PADDING_DETECTED'
                  for e in depth_rule.get('evidence', []))
    depth_measure = depth_rule.get('measurements', {})
    used_bits = depth_measure.get('suspected_source_bit_depth')

    sample_rule = rules.get('sample_rate', {})
    sample_measure = sample_rule.get('measurements', {})
    resampling = sample_measure.get('resampling_evidence') or []
    spectral = result.get('spectral') or {}
    regions = [r for r in spectral.get('regions', []) if r.get('boundary_hz')]

    hires_format = bool((sample_rate and sample_rate > 48000) or (bit_depth and bit_depth > 16))

    if padding and hires_format:
        source = f' từ nguồn ≤{used_bits} bit' if used_bits else ''
        return _quality(
            'FAKE_HIRES_PADDING', 'fake', 'Fake Hi-Res — padding bit', 'danger',
            f'File khai báo {bit_depth}-bit nhưng các bit thấp luôn bằng 0; phù hợp upscale{source}.',
            confidence='HIGH',
            evidence=[f'Bit thấp luôn bằng 0: {depth_rule.get("measurements", {}).get("zero_low_bits")}',
                      f'Độ sâu sử dụng thực tế: {used_bits or "≤16"} bit'],
            suspected_source_bit_depth=used_bits)

    if resampling and sample_rate and sample_rate > 48000:
        cutoffs = [r.get('boundary_hz') for r in regions if r.get('boundary_hz')]
        if not cutoffs:
            cutoffs = [r.get('boundary_hz') for r in resampling if r.get('boundary_hz')]
        cutoff = median(cutoffs)
        suspected = infer_source_rate(cutoff)
        drops = [r.get('drop_db', 0) for r in (regions or resampling) if r.get('drop_db')]
        strongest_drop = max(drops) if drops else None
        evidence = []
        if cutoff:
            evidence.append(f'Biên phổ đo được khoảng {cutoff:,.0f} Hz')
        if strongest_drop is not None:
            evidence.append(f'Mức sụt phổ {strongest_drop:.1f} dB')
        if suspected:
            evidence.append(f'Phù hợp nội dung gốc {suspected/1000:g} kHz được nâng lên {sample_rate/1000:g} kHz')
        return _quality(
            'FAKE_HIRES_UPSAMPLED', 'fake', 'Nghi upscale / fake Hi-Res', 'danger',
            'Container tần số cao nhưng nội dung phổ bị cắt sớm như nguồn 44.1/48 kHz hoặc thấp hơn; nhiều khả năng là upscale.',
            confidence='HIGH' if (cutoff and strongest_drop and strongest_drop >= 40) else 'MEDIUM',
            evidence=evidence, cutoff_hz=cutoff, suspected_source_sample_rate=suspected)

    if result.get('preliminary'):
        return _quality(
            'PRELIMINARY', 'review', 'Sơ bộ (FAST)', 'muted',
            'Lượt quét FAST chỉ sàng lọc; cần chạy BALANCED hoặc DEEP để kết luận.',
            confidence='LOW')

    lossy_rule = rules.get('lossy_transcode', {})
    spectral_warning = bool(regions) or lossy_rule.get('status') in ('REVIEW', 'SUSPECT', 'FAIL')

    if hires_format:
        # Sample-rate rule may stay INCONCLUSIVE for native hi-res; no fake
        # evidence is still a useful "format hi-res, spectrum passes" result.
        if spectral_warning:
            return _quality(
                'HIRES_SPECTRAL_REVIEW', 'review', 'Hi-Res nhưng phổ cần xem xét', 'warn',
                'Không phát hiện upscale do sample rate, nhưng phổ có dấu hiệu cắt cần kiểm tra thêm.',
                confidence='LOW')
        return _quality(
            'HIRES_OK', 'hires', 'Hi-Res — phổ đạt', 'ok',
            'Định dạng Hi-Res, không phát hiện padding bit hoặc dấu hiệu upscale rõ ràng khi đo phổ.',
            confidence='MEDIUM')

    if result.get('score') is None or result.get('verdict') == 'INSUFFICIENT_EVIDENCE':
        return _quality(
            'INSUFFICIENT_EVIDENCE', 'review', 'Chưa đủ bằng chứng', 'muted',
            'Chưa đủ dữ liệu đo để kết luận; hãy chạy BALANCED hoặc DEEP.',
            confidence='LOW')

    if spectral_warning:
        return _quality(
            'LOSSLESS_SPECTRAL_REVIEW', 'review', 'Lossless nhưng phổ cần xem xét', 'warn',
            'Lossless 16/44.1 nhưng phổ có biên cắt; có thể là band-limit hoặc nguồn lossy chuyển mã. Cần nghe/đối chiếu.',
            confidence='LOW')

    return _quality(
        'CD_LOSSLESS', 'lossless', 'Lossless CD', 'ok',
        'Lossless 16-bit/44.1 kHz (hoặc thấp hơn); không phải Hi-Res và không có dấu hiệu bất thường.',
        confidence='MEDIUM')
