"""Exercise history paging and the independent, overridable LoRA root."""
import importlib.util
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock
import tempfile

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('tagger_bridge', ROOT / 'system/bridge/tagger_bridge.py')
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)

with tempfile.TemporaryDirectory() as folder:
    project = Path(folder)
    output = project / 'ComfyUI' / 'output'
    loras = output.parent / 'models' / 'loras'
    override = project / 'external-loras'
    for directory in (output, loras, override):
        directory.mkdir(parents=True)
    (loras / 'sample.safetensors').touch()
    store = bridge.ImageStore(project)
    store.set_root('output', str(output))
    assert store.lora_root() == loras
    assert bridge._scan_lora_library(str(store.lora_root()))['files'] == ['sample.safetensors']
    store.set_lora_root(str(override))
    assert store.lora_root() == override and 'loras' not in store.roots()
    store.set_lora_root('')
    assert store.lora_root(str(override)) == loras

    lib = bridge.LibraryRegistry.__new__(bridge.LibraryRegistry)
    lib.server = SimpleNamespace(current_workdir=project)
    lib.store = store
    owner = {'directory': str(project), 'path': 'template.png'}
    assets = {}
    image = output / 'example.png'
    image.touch()
    for i in range(2000):
        key = f'image-{i}'
        row = {'id': key, 'libraryKeyRegistry': key, 'requestedAt': i + 1,
               'finishedAt': 5000 - i, 'snapshot': {'prompt': 'standing', 'state': {'heavy': True}}}
        assets[key] = {'record': row, 'sourceRegistry': 'source', 'owner': owner, 'location': str(image),
                       'favorite': i % 2 == 0, 'state': 'trash' if i == 1999 else 'active'}
    store.index['libraryIndex'] = {'assets': assets, 'sources': {'source': {'owner': owner}}, 'templates': {}, 'epoch': 'test', 'revisionIndex': 3}
    store.dirty = True
    lib.ensureIndex = lambda: None
    lib.source_info = Mock(return_value={'sourceRegistry': 'source'})
    lib.healthLibrary = Mock(wraps=lib.healthLibrary)
    page = lib.list({'view': 'recent', 'source': 'source', 'limit': '48', 'focus_id': 'image-0'})
    assert page['total'] == 1999 and page['next_offset'] == 48 and page['revisionIndex'] == 3
    assert [row['id'] for row in page['items'][:2]] == ['image-1998', 'image-1997']
    assert page['items'][-1]['id'] == 'image-0' and page['items'][-1]['orderIndex'] == 1998
    assert lib.healthLibrary.call_count == 49 and lib.source_info.call_count == 1
    assert all('state' not in row['snapshot'] for row in page['items'])
    favorites = lib.list({'view': 'recent', 'filter': 'favorites', 'limit': '3', 'offset': '1'})
    assert [row['id'] for row in favorites['items']] == ['image-1996','image-1994','image-1992']
    assert lib.list({'view': 'recent', 'filter': 'trash'})['items'][0]['id'] == 'image-1999'
    store.database.close()
print('PASS LoRA inference/override/reset and 48-row history paging with one off-page focus record')
