"""Completion must survive filename reuse after image/template deletion."""
import importlib.util
import json
from pathlib import Path
import shutil
import struct
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('bridge_completion_test', ROOT / 'system/bridge/tagger_bridge.py')
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


def png(color):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(b'\0' + bytes(color))) + chunk(b'IEND', b'')


class CompletionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        shutil.copytree(ROOT / 'system/defaults', self.root / 'system/defaults')
        self.output = self.root / 'output'
        self.output.mkdir()
        self.work = self.root / 'user_data/templates'
        self.work.mkdir(parents=True)
        self.template = self.work / 'sample.prompt.txt'
        self.template.write_text('standing')
        self.history = {}
        history = self.history
        class Comfy(BaseHTTPRequestHandler):
            def do_GET(self):
                pid = self.path.rsplit('/', 1)[-1]
                raw = json.dumps({pid: history[pid]}).encode()
                self.send_response(200)
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            def log_message(self, *args): pass
        self.upstream = ThreadingHTTPServer(('127.0.0.1', 0), Comfy)
        self.server = bridge.create_server(self.root, 0)
        self.server.current_workdir = self.work
        self.store = bridge._store(self.server)
        self.store.set_root('output', str(self.output))
        self.lib = bridge._library(self.server)
        self.lib.register_source(self.work, self.template.name)
        self.base = 'http://127.0.0.1:' + str(self.server.server_port)
        self.comfy = 'http://127.0.0.1:' + str(self.upstream.server_port)
        for server in (self.upstream, self.server):
            threading.Thread(target=server.serve_forever, daemon=True).start()
        self.old = png((240, 10, 10, 255))
        self.new = png((10, 240, 10, 255))

    def tearDown(self):
        for server in (self.server, self.upstream):
            server.shutdown()
            server.server_close()
        self.temp.cleanup()

    def result(self, pid, data):
        path = self.output / 'images/reused_00001_.png'
        path.parent.mkdir(exist_ok=True)
        if data is not None: path.write_bytes(data)
        info = {'filename': path.name, 'subfolder': 'images', 'type': 'output'}
        self.history[pid] = {'outputs': {'9': {'images': [info]}}, 'status': {'completed': True}}
        return self.poll(pid)['images'][0]

    def poll(self, pid, output_node=None):
        params = {'prompt_id': pid, 'comfyui_address': self.comfy}
        if output_node:
            params['output_node'] = output_node
        query = urllib.parse.urlencode(params)
        with urllib.request.urlopen(self.base + '/api/comfy/result?' + query) as response:
            return json.load(response)

    def fetch(self, image):
        with urllib.request.urlopen(self.base + image['url']) as response:
            self.assertEqual(response.headers['Cache-Control'], 'no-store')
            return response.read()

    def register(self, image):
        self.store.request_epoch = self.lib.state['epoch']
        rows = self.store.upsert(self.work, self.template.name, [{
            'id': 'old-result', 'startedAt': int(time.time()*1000)+1, 'status': 'done',
            'url': image['url'], 'imageInfoMetadata': image, 'localPath': image.get('localPath'),
        }])
        self.assertEqual(len(rows), 1)
        return rows[0]['libraryKeyRegistry']

    def exercise(self, kind, purge):
        old_image = self.result('old-job', self.old)
        self.assertEqual(self.fetch(old_image), self.old)
        key = self.register(old_image)
        if kind == 'image':
            self.lib.mutate(key, 'trash', {})
            if purge: self.lib.mutate(key, 'purge', {})
        else:
            result = self.lib.trash_template(self.work, {'template_path': self.template.name})
            if purge: self.lib.restore_template(result['trashKeyRegistry'], purge=True)
        # ComfyUI reuses the freed filename. Completion must never find the trash alias.
        new_image = self.result('new-job', self.new)
        self.assertEqual(self.fetch(new_image), self.new)
        self.assertNotEqual(old_image['url'], new_image['url'])
        self.assertEqual(new_image['fileIdentity']['md5'], bridge.hashlib.md5(self.new).hexdigest())
        with self.assertRaises(urllib.error.HTTPError) as error: self.fetch(old_image)
        self.assertEqual(error.exception.code, 404)
        # Even another later result at the same path cannot replace this job's bytes.
        (self.output / 'images/reused_00001_.png').write_bytes(self.old)
        with self.assertRaises(urllib.error.HTTPError) as error: self.fetch(new_image)
        self.assertEqual(error.exception.code, 404)

    def test_image_trash(self): self.exercise('image', False)
    def test_image_purge(self): self.exercise('image', True)
    def test_template_trash(self): self.exercise('template', False)
    def test_template_purge(self): self.exercise('template', True)

    def test_missing_completion_does_not_use_trash_or_sibling(self):
        old_image = self.result('old-job', self.old)
        self.lib.mutate(self.register(old_image), 'trash', {})
        # An unrelated same-named file at output root must not satisfy a subfolder output.
        (self.output / 'reused_00001_.png').write_bytes(self.old)
        image = self.result('missing-job', None)
        with self.assertRaises(urllib.error.HTTPError) as error: self.fetch(image)
        self.assertEqual(error.exception.code, 404)

    def test_waits_for_every_saved_node_and_a_complete_png(self):
        first, second = self.output / 'first.png', self.output / 'second.png'
        first.write_bytes(self.old)
        self.history['batch'] = {
            'outputs': {
                '8': {'images': [{'filename': 'preview.png', 'type': 'temp'}]},
                '9': {'images': [{'filename': first.name}]},
                '10': {'images': [{'filename': second.name}, {'filename': first.name}]},
            },
            'status': {'completed': False},
        }
        self.assertFalse(self.poll('batch', '9')['done'])
        self.history['batch']['status']['completed'] = True
        waiting = self.poll('batch', '9')
        self.assertFalse(waiting['done'])
        self.assertEqual(waiting['files_pending'], 1)
        second.write_bytes(self.new[:-12])
        self.assertEqual(self.poll('batch', '9')['files_pending'], 1)
        second.write_bytes(self.new)
        result = self.poll('batch', '9')
        self.assertTrue(result['done'])
        self.assertEqual([self.fetch(image) for image in result['images']], [self.old, self.new])

    def test_missing_file_after_wait_keeps_the_other_result(self):
        self.result('partial', self.old)
        self.history['partial']['outputs']['9']['images'].append({'filename': 'missing.png'})
        waiting = self.poll('partial')
        missing = waiting['images'][1]
        self.server.completed_images[missing['generation_id']]['until'] = 0
        result = self.poll('partial')
        self.assertTrue(result['done'])
        self.assertIn('missing.png', result['warnings'][0])
        self.assertEqual([self.fetch(image) for image in result['images']], [self.old])
        (self.output / 'missing.png').write_bytes(self.new)
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.fetch(missing)
        self.assertEqual(error.exception.code, 404)

    def test_inpaint_copy_error_does_not_discard_saved_images(self):
        self.result('inpaint', self.old)
        self.server.inpaint_external_outputs = {(self.comfy, 'inpaint'): (self.template, {'9'}, set())}
        result = self.poll('inpaint')
        self.assertTrue(result['done'])
        self.assertIn('원본 폴더 저장 실패', result['warnings'][0])
        self.assertEqual(self.fetch(result['images'][0]), self.old)

    def test_legacy_inpaint_keeps_multiple_images_from_one_node(self):
        paths = [self.output / 'inpaint_00001_.png', self.output / 'inpaint_00002_.png']
        for path, data in zip(paths, [self.old, self.new]):
            path.write_bytes(data)
        self.history['legacy'] = {
            'outputs': {'9': {'images': [{'filename': p.name} for p in paths]}},
            'status': {'completed': True},
        }
        self.server.inpaint_outputs = {(self.comfy, 'legacy'): ({'9': self.output / 'source_inpaint1.png'}, {})}
        for _ in range(2):
            result = self.poll('legacy')
            self.assertTrue(result['done'])
            self.assertEqual(len({image['filename'] for image in result['images']}), 2)
            self.assertEqual([self.fetch(image) for image in result['images']], [self.old, self.new])

    def test_history_registration_rejects_a_replaced_file(self):
        image = self.result('before-reuse', self.old)
        Path(image['localPath']).write_bytes(self.new)
        self.store.request_epoch = self.lib.state['epoch']
        rows = self.store.upsert(self.work, self.template.name, [{
            'id': 'wrong-file', 'startedAt': int(time.time()*1000)+1,
            'imageInfoMetadata': image, 'fileIdentity': image['fileIdentity'],
            'localPath': image['localPath'],
        }])
        self.assertEqual(rows, [])

    def test_completion_url_after_bridge_restart_requires_same_content(self):
        image = self.result('persisted-job', self.new)
        self.server.completed_images = {}
        self.assertEqual(self.fetch(image), self.new)
        (self.output / 'images/reused_00001_.png').write_bytes(self.old)
        with self.assertRaises(urllib.error.HTTPError) as error: self.fetch(image)
        self.assertEqual(error.exception.code, 404)

    def test_output_and_temp_with_same_filename_are_separate(self):
        output = self.result('output-job', self.new)
        temp = self.root / 'temp'
        (temp / 'images').mkdir(parents=True)
        (temp / 'images/reused_00001_.png').write_bytes(self.old)
        self.store.set_root('temp', str(temp))
        images = [{'filename': 'reused_00001_.png', 'subfolder': 'images', 'type': 'temp'}]
        bridge._bind_completed_images(self.server, images, self.comfy, 'temp-job')
        self.assertEqual(self.fetch(images[0]), self.old)
        self.assertEqual(self.fetch(output), self.new)


if __name__ == '__main__': unittest.main()
