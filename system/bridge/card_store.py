"""User card overrides and immutable user-owned artwork; standard library only."""
import base64
import hashlib
import json
import struct
import uuid
from pathlib import Path
from urllib.parse import urlsplit


def load(root):
    target = Path(root) / 'user_data/cards/cards.json'
    if not target.exists():
        return {'version': 1, 'revision': 0, 'cards': []}
    return json.loads(target.read_text(encoding='utf-8'))


def artwork(root, value):
    if not isinstance(value, str) or not value.startswith('data:image/png;base64,'):
        raise ValueError('PNG 이미지가 필요합니다.')
    raw = base64.b64decode(value.split(',', 1)[1], validate=True)
    if len(raw) < 33 or raw[:8] != b'\x89PNG\r\n\x1a\n' or raw[12:16] != b'IHDR':
        raise ValueError('올바른 PNG 이미지가 아닙니다.')
    width, height = struct.unpack('>II', raw[16:24])
    if not (0 < width <= 2048 and 0 < height <= 2048) or len(raw) > 18 * 1024 * 1024:
        raise ValueError('이미지 크기가 너무 큽니다.')
    name = hashlib.sha256(raw).hexdigest() + '.png'
    relative = 'user_data/cards/images/' + name
    target = Path(root) / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists():
        temp = target.with_suffix('.' + uuid.uuid4().hex + '.tmp')
        temp.write_bytes(raw)
        temp.replace(target)
    return relative


def write_store(root, data):
    target = Path(root) / 'user_data/cards/cards.json'
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.with_suffix('.tmp')
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    temp.replace(target)


def delete_custom(root, data, card_id):
    old = next((r for r in data['cards'] if r['id'] == card_id), None)
    if not old or not old.get('custom'):
        raise ValueError('삭제할 커스텀 카드를 찾을 수 없습니다.')
    data['cards'] = [r for r in data['cards'] if r['id'] != card_id]
    data['revision'] += 1
    write_store(root, data)
    used = {r.get(field) for r in data['cards'] for field in ('image', 'sourceImage')}
    images = (Path(root) / 'user_data/cards/images').resolve()
    for relative in {old.get('image'), old.get('sourceImage')} - used:
        if not relative:
            continue
        target = (Path(root) / relative).resolve()
        if target.parent == images and target.suffix == '.png' and len(target.stem) == 64 and all(c in '0123456789abcdef' for c in target.stem):
            try:
                target.unlink(missing_ok=True)
            except OSError:
                # Do not report a failed deletion after the card record was committed.
                data['cleanupWarning'] = '사용 중인 이미지 파일 일부는 나중에 정리해야 합니다.'
    return data


def route(handler, write=False):
    if urlsplit(handler.path).path != '/api/cards':
        return False
    root = handler.server.project_root
    try:
        body = handler._read_json(48 * 1024 * 1024) if write else None
        with handler.server.storage_lock:
            data = load(root)
            if write:
                if body.get('revision') != data['revision']:
                    handler._send_json(409, {'ok': False, 'error': '다른 창에서 카드가 변경되었습니다. 목록을 새로고침한 뒤 다시 저장하세요.'})
                    return True
                if body.get('action') == 'delete':
                    delete_custom(root, data, body.get('id'))
                    handler._send_json(200, {'ok': True, **data})
                    return True
                row = body.get('card')
                if not isinstance(row, dict):
                    raise ValueError('카드 데이터가 없습니다.')
                tag = str(row.get('tag') or '').strip()
                if not tag or len(tag) > 200 or any(c in tag for c in '\r\n\x00'):
                    raise ValueError('태그는 200자 이내로 입력하세요.')
                key = ' '.join(tag.replace('_', ' ').lower().split())
                old = next((r for r in data['cards'] if r['id'] == row.get('id')), None)
                if old and old['tag'] != tag:
                    raise ValueError('저장된 카드의 태그는 변경할 수 없습니다.')
                if any(r['id'] != row.get('id') and ' '.join(r['tag'].replace('_', ' ').lower().split()) == key for r in data['cards']):
                    raise ValueError('같은 태그의 카드가 이미 있습니다.')
                if not isinstance(row.get('custom'), bool):
                    raise ValueError('카드 종류를 확인하세요.')
                record = {'id': old['id'] if old else uuid.uuid4().hex, 'tag': tag,
                          'custom': old['custom'] if old else row['custom']}
                for field, limit in [('translation', 200), ('description', 10000), ('detailDescription', 10000), ('category', 100), ('subcategory', 100)]:
                    value = row.get(field, (old or {}).get(field, '') if field == 'detailDescription' else '')
                    if not isinstance(value, str) or len(value) > limit:
                        raise ValueError('입력한 ' + field + ' 값을 확인하세요.')
                    record[field] = value.strip()
                for field in ['enabled', 'hideImage']:
                    if not isinstance(row.get(field), bool):
                        raise ValueError('활성화 및 이미지 표시 설정을 확인하세요.')
                    record[field] = row[field]
                if record['custom'] and not record['category']:
                    record['category'] = 'custom_cards'
                for field in ['image', 'sourceImage']:
                    value = row.get(field, '')
                    if value and (not isinstance(value, str) or not value.startswith('user_data/cards/images/') or Path(value).name != value.split('/')[-1] or not (Path(root) / value).is_file() or len(value.split('/')) != 4):
                        raise ValueError('카드 이미지 경로가 올바르지 않습니다.')
                    record[field] = value
                if body.get('sourceData'):
                    record['sourceImage'] = artwork(root, body['sourceData'])
                if body.get('imageData'):
                    record['image'] = artwork(root, body['imageData'])
                crop = row.get('crop', [0, 0, 1, 1])
                if not isinstance(crop, list) or len(crop) != 4 or not all(isinstance(n, (int, float)) and 0 <= n <= 1 for n in crop) or crop[2] <= 0 or crop[3] <= 0 or crop[0] + crop[2] > 1.00001 or crop[1] + crop[3] > 1.00001:
                    raise ValueError('크롭 영역을 확인하세요.')
                record['crop'] = crop
                data['cards'] = [record if r['id'] == record['id'] else r for r in data['cards']] if old else data['cards'] + [record]
                data['revision'] += 1
                write_store(root, data)
        handler._send_json(200, {'ok': True, **data})
    except (ValueError, TypeError, KeyError) as exc:
        handler._send_json(400, {'ok': False, 'error': str(exc)})
    except Exception as exc:
        handler._send_json(500, {'ok': False, 'error': '카드 저장소 처리 실패: ' + str(exc)})
    return True
