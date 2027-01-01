"""Card persistence must reject stale writes and invalid image/identity data."""
import importlib.util
import tempfile
import threading
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('card_store', ROOT / 'system/bridge/card_store.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class Handler:
    path = '/api/cards'
    def __init__(self, folder):
        self.server = SimpleNamespace(project_root=Path(folder), storage_lock=threading.Lock())
    def _read_json(self, *args):
        return self.body
    def _send_json(self, code, body):
        self.code, self.result = code, body
    def save(self, row, revision, **extra):
        self.body = {'card': row, 'revision': revision, **extra}
        assert module.route(self, True)
        return self.code

with tempfile.TemporaryDirectory() as folder:
    h = Handler(folder)
    module.route(h)
    assert h.result['cards'] == [] and h.result['revision'] == 0
    row = dict(tag='test card', custom=True, enabled=True, hideImage=False,
               translation='테스트', description='설명', detailDescription='상세 설명', category='')
    assert h.save(row, 0) == 200
    stored = h.result['cards'][0]
    assert stored['id'] and stored['category'] == 'custom_cards'
    assert stored['description'] == '설명' and stored['detailDescription'] == '상세 설명'
    assert h.save({**stored, 'translation': '다른 창'}, 0) == 409
    assert module.load(folder)['cards'][0]['translation'] == '테스트'
    assert h.save({**stored, 'tag': 'renamed'}, 1) == 400
    assert h.save({**row, 'tag': 'test_card'}, 1) == 400
    assert h.save({**stored, 'image': '../system/bridge/tagger_bridge.py'}, 1) == 400
    assert h.save(stored, 1, imageData='data:image/png;base64,AAAA') == 400
    assert h.save({**stored, 'crop': [0, 0, float('nan'), 1]}, 1) == 400
    assert module.load(folder)['revision'] == 1
    assert h.save({**stored, 'enabled': False}, 1) == 200
    assert module.load(folder)['cards'][0]['enabled'] is False
    assert module.load(folder)['cards'][0]['detailDescription'] == '상세 설명'

    # A custom deletion removes only its own record and unshared user artwork.
    import base64
    png = 'data:image/png;base64,' + base64.b64encode(
        b'\x89PNG\r\n\x1a\n' + b'\x00\x00\x00\rIHDR' +
        (1).to_bytes(4, 'big') * 2 + b'\x08\x06\x00\x00\x00' + b'\x00' * 4
    ).decode('ascii')
    current = module.load(folder)['cards'][0]
    assert h.save({**current, 'subcategory': 'test-subgroup'}, 2, imageData=png) == 200
    first = h.result['cards'][0]
    assert first['subcategory'] == 'test-subgroup'
    image = Path(folder) / first['image']
    assert image.is_file()
    assert h.save({**row, 'tag': 'second card', 'image': first['image']}, 3) == 200
    second = h.result['cards'][-1]
    assert h.save({**row, 'tag': 'standing', 'custom': False}, 4) == 200
    builtin = h.result['cards'][-1]
    def delete(card_id, revision):
        h.body = {'action': 'delete', 'id': card_id, 'revision': revision}
        assert module.route(h, True)
        return h.code
    assert delete(builtin['id'], 5) == 400
    assert delete(first['id'], 4) == 409
    assert delete(first['id'], 5) == 200 and image.is_file()
    assert all(r['id'] != first['id'] for r in module.load(folder)['cards'])
    assert delete(second['id'], 6) == 200 and not image.exists()
    assert delete(first['id'], 7) == 400

print('PASS card store identity, duplicate tag validation, optimistic concurrency, artwork path/PNG/crop validation and persistent enable switch')
