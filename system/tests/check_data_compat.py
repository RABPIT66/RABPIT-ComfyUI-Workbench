"""Persisted fields must survive internal symbol cleanup without reviving deleted data."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from types import SimpleNamespace

spec = importlib.util.spec_from_file_location('bridge_compat', Path(__file__).resolve().parents[1] / 'bridge/tagger_bridge.py')
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


class Compatibility(unittest.TestCase):
    def test_help_manual_json_roundtrip(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            manual = {'format': 'tagger-help-manual', 'pages': [{'id': 'test', 'title': '도움말', 'body': '설명', 'annotations': []}]}
            bridge._save_user_store(root, {'tagger.help.manual': json.dumps(manual)})
            self.assertEqual(json.loads((root / 'user_data/help_manual.json').read_text()), manual)
            self.assertEqual(json.loads(bridge._read_user_store(root)['tagger.help.manual']), manual)

    def test_existing_registry_is_not_rebuilt(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            owner = {'directory': str(root), 'path': 'source.prompt.txt'}
            registry = {'epoch400': 'keep-epoch', 'revision400': 4,
                        'sources': {'s': {'source397': 's', 'owner': owner, 'state': 'active'}},
                        'assets': {'k': {'source397': 's', 'owner': owner, 'state': 'trash', 'record': {'id': 'original-id'}}},
                        'templates': {}, 'retired': ['deleted-key']}
            bridge._save_json_file(root / 'user_data/library/image_hash_index.json', {'version': 1, 'entries': {}, 'library400': registry})
            bridge._save_json_file(root / bridge.SETTINGS_FILENAME, {'settings': {'libraryIndex400Initialized': True, 'customPromptTop': 'keep me'}})
            lib = bridge.LibraryRegistry(SimpleNamespace(project_root=root))
            self.assertEqual(lib.state['epoch'], 'keep-epoch')
            self.assertEqual(lib.state['assets']['k']['state'], 'trash')
            self.assertEqual(lib.state['assets']['k']['record']['id'], 'original-id')
            self.assertEqual(lib.state['retired'], ['deleted-key'])
            self.assertEqual(bridge._read_storage(root)[0]['customPromptTop'], 'keep me')

    def test_settings_and_output_root(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            output = root / 'output'
            output.mkdir()
            settings = {'comfyImageRoots374': {'output': str(output)},
                        'loraSlots366': [{'path': 'artist-v2.safetensors', 'weight': .8}],
                        'customTagTranslations385': {'v2 tag': '유저 번역'},
                        'followGeneration389': False, 'tagDeleteMode377': 'right-click'}
            bridge._save_json_file(root / bridge.SETTINGS_FILENAME, {'settings': settings})
            loaded, _ = bridge._read_storage(root)
            self.assertEqual(loaded['loraSlots'][0]['path'], 'artist-v2.safetensors')
            self.assertFalse(loaded['followGeneration'])
            self.assertEqual(loaded['tagDeleteMode'], 'right-click')
            self.assertEqual(loaded['customTagTranslations']['v2 tag'], '유저 번역')
            self.assertEqual(bridge.ImageStore(root).roots()['output'], output)
            # The current front end writes the unsuffixed key.
            bridge._save_json_file(root / bridge.SETTINGS_FILENAME, {'settings': {'comfyImageRoots': {'output': str(output)}}})
            self.assertEqual(bridge.ImageStore(root).roots()['output'], output)

    def test_history_index_journal_and_current_priority(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            info = {'filename': 'result_v2.png', 'subfolder': 'images', 'type': 'output'}
            item = {'id': 'job-v2', 'imageInfo374': info, 'fileIdentity391': {'md5': 'a'*32},
                    'localPath391': '/original/result_v2.png',
                    'snapshot': {'generation374': {'seed': 9}, 'loras366': [{'path': 'lora-v3.safetensors'}]}}
            index = {'version': 1, 'entries': {}, 'library400': {'epoch400': 'same-epoch', 'revision400': 7,
                     'assets': {'stable-key': {'source397': 'source-id', 'record': item, 'state': 'trash'}},
                     'sources': {}, 'templates': {}, 'retired': ['deleted-key']}}
            path = root / 'index.json'
            bridge._save_json_file(path, index)
            loaded = bridge._load_json_file(path, {})['libraryIndex']
            self.assertEqual(loaded['epoch'], 'same-epoch')
            self.assertEqual(loaded['revisionIndex'], 7)
            asset = loaded['assets']['stable-key']
            self.assertEqual(asset['sourceRegistry'], 'source-id')
            self.assertEqual(asset['state'], 'trash')
            self.assertEqual(loaded['retired'], ['deleted-key'])
            self.assertNotIn('deleted-key', loaded['assets'])
            self.assertEqual(asset['record']['imageInfoMetadata'], info)
            journal = root / 'job.log.json'
            bridge._save_json_file(journal, {'items': [item]})
            restored = bridge._read_journal(journal)['items'][0]
            self.assertEqual(restored['snapshot']['generationMetadata']['seed'], 9)
            self.assertEqual(restored['snapshot']['loras'][0]['path'], 'lora-v3.safetensors')
            self.assertEqual(restored['fileIdentity']['md5'], 'a'*32)
            self.assertEqual(restored['localPath'], '/original/result_v2.png')
            # Existing canonical values, including false/null, win.
            obj = {'followGeneration': False, 'followGeneration389': True,
                   'uiVersion': None, 'uiVersion365': 1,
                   'graph': {'1': {'inputs': {'uiVersion365': 'custom-v2'}}},
                   'customTagTranslations': {'imageInfo374': 'literal'}}
            migrated = bridge._restore_persisted_fields(obj)
            self.assertFalse(migrated['followGeneration'])
            self.assertIsNone(migrated['uiVersion'])
            self.assertEqual(migrated['graph'], obj['graph'])
            self.assertEqual(migrated['customTagTranslations'], obj['customTagTranslations'])
            self.assertEqual(bridge._restore_persisted_fields(migrated), migrated)
            self.assertNotIn('library400', bridge._restore_persisted_fields({'entries': {}}))

    def test_disk_store_key_aliases(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            profile = {'profiles': [{'id': 'user', 'uiVersion365': 1}]}
            runtime = {'entries': {'tagger.splitTrial.workflow364.v1': {'encoding': 'json', 'value': profile},
                                  'tagger.splitTrial.loras366': {'encoding': 'json', 'value': [{'path': 'x-v2.safetensors'}]}}}
            bridge._save_json_file(root / 'user_data/runtime.json', runtime)
            store = bridge._read_user_store(root)
            self.assertEqual(json.loads(store['tagger.workflow'])['profiles'][0]['uiVersion'], 1)
            self.assertEqual(json.loads(store['tagger.lora'])[0]['path'], 'x-v2.safetensors')
            bridge._save_user_store(root, {'tagger.workflow': json.dumps({'profiles': [{'id': 'current'}]})})
            self.assertEqual(json.loads(bridge._read_user_store(root)['tagger.workflow'])['profiles'][0]['id'], 'current')


if __name__ == '__main__':
    unittest.main()
