import base64
import copy
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import threading
import unittest
import urllib.request
import urllib.error
from http.server import ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[2]


def module(name, file):
    spec = importlib.util.spec_from_file_location(name, file)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


help_service = module('help_test_service', ROOT/'help/help_server.py')
bridge = module('help_test_bridge', ROOT/'system/bridge/tagger_bridge.py')
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVZkAAAAASUVORK5CYII=')


class HelpFiles(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        shutil.copytree(ROOT/'help', self.root/'help', ignore=shutil.ignore_patterns('__pycache__'))
        self.servers = []

    def tearDown(self):
        for s in self.servers:
            s.shutdown()
            s.server_close()
        self.temp.cleanup()

    def start(self, mounted=False):
        if mounted:
            shutil.copytree(ROOT/'system/defaults', self.root/'system/defaults', dirs_exist_ok=True)
            server = bridge.create_server(self.root, 0)
        else:
            server = ThreadingHTTPServer(('127.0.0.1', 0), help_service.make_handler(self.root/'help'))
        self.servers.append(server)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        return 'http://127.0.0.1:'+str(server.server_port)+('/help' if mounted else '')

    def request(self, base, path, data=None, mime='application/json'):
        if isinstance(data, dict):
            data = json.dumps(data).encode()
        req = urllib.request.Request(base+path, data=data, headers={'Content-Type': mime})
        with urllib.request.urlopen(req) as response:
            return json.loads(response.read())

    def test_upload_save_restart_and_main_mount_share_only_help_files(self):
        base = self.start()
        manual = self.request(base, '/api/manual')['manual']
        image = self.request(base, '/api/image', PNG, 'image/png')['image']
        self.assertTrue(image.startswith('help_assets/'))
        self.assertEqual((self.root/'help'/image).read_bytes(), PNG)
        manual['pages'][0].update(title='저장한 제목', image=image, draft=False)
        manual['pages'][0]['annotations'][0]['x'] = 12
        saved = self.request(base, '/api/manual', manual)['manual']
        self.assertNotIn('data:image', json.dumps(saved))
        self.assertFalse((self.root/'user_data/help_manual.json').exists())
        self.assertFalse((self.root/'user_data/settings.json').exists())
        # A fresh server process-equivalent reads the same disk JSON and asset.
        second = self.start()
        loaded = self.request(second, '/api/manual')['manual']
        self.assertEqual(loaded['pages'][0]['title'], '저장한 제목')
        self.assertEqual(loaded['pages'][0]['image'], image)
        self.assertEqual(loaded['pages'][0]['annotations'][0]['x'], 12)
        seed = self.root/'help/help_defaults.json'
        newer_default = json.loads(seed.read_text())
        newer_default['pages'][0]['title'] = '새 배포본의 초안'
        seed.write_text(json.dumps(newer_default))
        self.assertEqual(self.request(second, '/api/manual')['manual']['pages'][0]['title'], '저장한 제목')
        with urllib.request.urlopen(second+'/'+image) as response:
            self.assertEqual(response.read(), PNG)
        mounted = self.start(True)
        self.assertEqual(self.request(mounted, '/api/manual')['manual']['pages'][0]['image'], image)
        loaded['pages'][0]['title'] = '본 앱에서 저장'
        self.request(mounted, '/api/manual', loaded)
        self.assertEqual(self.request(second, '/api/manual')['manual']['pages'][0]['title'], '본 앱에서 저장')

    def test_legacy_import_once_and_inline_image_materialization(self):
        manual = json.loads((self.root/'help/help_defaults.json').read_text())
        manual['pages'][0].update(title='이전 편집 복원', image='data:image/png;base64,'+base64.b64encode(PNG).decode())
        legacy = self.root/'user_data/help_manual.json'
        legacy.parent.mkdir()
        legacy.write_text(json.dumps(manual))
        first = help_service.load_manual(self.root/'help')
        self.assertEqual(first['pages'][0]['title'], '이전 편집 복원')
        self.assertTrue(first['pages'][0]['image'].startswith('help_assets/'))
        legacy.write_text(json.dumps(dict(manual, pages=[dict(manual['pages'][0], title='이전 파일 재변경')]+manual['pages'][1:])))
        self.assertEqual(help_service.load_manual(self.root/'help')['pages'][0]['title'], '이전 편집 복원')

    def test_layout_migrates_existing_images_geometry_and_all_body_text_once(self):
        path = self.root/'help/help_data.json'
        old = json.loads((ROOT/'help/help_defaults.json').read_text())
        old.pop('presentation')
        old.pop('basicSetupAdded', None)
        old['pages'] = [p for p in old['pages'] if p['id'] != 'basic-setup']
        old['pages'] = [p for p in old['pages'] if not p.get('quickStart')]
        for p in old['pages']:
            p.pop('buttonDetails', None)
            p['annotations'] = [a for a in p['annotations'] if a.get('kind') != 'text']
        old['pages'][0]['body'] = '사용자가 쓴 요약\n\n첫 번째 편집 내용\n\n두 번째 편집 내용'
        old['pages'][0]['annotations'][0]['x'] = 11
        path.write_text(json.dumps(old))
        updated = help_service.load_manual(self.root/'help')
        page = next(p for p in updated['pages'] if p['id'] == 'purpose')
        self.assertEqual([p['title'] for p in updated['pages'][1:4]], ['1.1. 이미지 태깅', '1.2. ComfyUI 이미지 생성', '1.3. ComfyUI 인페인트'])
        self.assertEqual(page['image'], old['pages'][0]['image'])
        self.assertEqual(page['annotations'][0]['x'], 11)
        self.assertEqual(page['body'], '사용자가 쓴 요약')
        details = '\n'.join(a['text'] for a in page['annotations'])
        self.assertIn('첫 번째 편집 내용', details)
        self.assertIn('두 번째 편집 내용', details)
        self.assertTrue((self.root/'help/help_data.before_layout.json').is_file())
        self.assertEqual(updated, help_service.load_manual(self.root/'help'))

    def test_basic_setup_added_to_previously_saved_manual_without_reset(self):
        path = self.root/'help/help_data.json'
        manual = json.loads((ROOT/'help/help_defaults.json').read_text())
        manual.pop('basicSetupAdded')
        manual['pages'] = [p for p in manual['pages'] if p['id'] != 'basic-setup']
        manual['pages'][0]['title'] = '편집한 제목 유지'
        path.write_text(json.dumps(manual))
        loaded = help_service.load_manual(self.root/'help')
        self.assertEqual(loaded['pages'][0]['title'], '★기초 설정')
        self.assertEqual(loaded['pages'][1]['title'], '편집한 제목 유지')
        self.assertEqual(loaded, help_service.load_manual(self.root/'help'))

    def test_invalid_save_cannot_replace_existing_manual(self):
        base = self.start()
        manual = self.request(base, '/api/manual')['manual']
        before = (self.root/'help/help_data.json').read_bytes()
        manual['pages'][0]['image'] = '../outside.png'
        with self.assertRaises(urllib.error.HTTPError):
            self.request(base, '/api/manual', manual)
        self.assertEqual((self.root/'help/help_data.json').read_bytes(), before)
        (self.root/'help/help_data.json').write_text('{broken')
        with self.assertRaises(urllib.error.HTTPError):
            self.request(base, '/api/manual')


if __name__ == '__main__':
    unittest.main()
