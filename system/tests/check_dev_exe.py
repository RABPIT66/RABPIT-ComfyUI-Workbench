"""Exercise the development EXE in isolated storage with Python absent from PATH."""
import argparse
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--destination', required=True, type=Path)
    args = parser.parse_args()
    destination = args.destination.resolve()
    if destination.exists():
        raise RuntimeError('Choose a fresh QA directory')
    app = destination / 'application'
    app.mkdir(parents=True)

    # Immutable code/assets are linked; all generated settings/logs stay in this fixture.
    def linked(source, target):
        try:
            return os.link(source, target)
        except OSError:
            return shutil.copy2(source, target)

    for name in ['Tagger.exe', 'index.html', 'favicon.ico', 'start.bat', 'start_lan.bat']:
        shutil.copy2(ROOT / name, app / name)
    for name in ['runtime', 'system', 'workflow', 'help']:
        shutil.copytree(ROOT / name, app / name, copy_function=linked,
                        ignore=shutil.ignore_patterns('__pycache__', '*.pyc', 'tests', 'tools'))
    (app / 'assets/json').mkdir(parents=True)
    (app / 'assets/icons').mkdir()
    for source in (ROOT / 'assets/json').glob('*.json'):
        linked(source, app / 'assets/json' / source.name)
    for name in ['tag_img.pak', 'pose_img.pak']:
        linked(ROOT / 'assets' / name, app / 'assets' / name)
    env = dict(os.environ)
    for key in list(env):
        if key.upper() in {'PYTHONHOME', 'PYTHONPATH', 'VIRTUAL_ENV'}:
            env.pop(key)
    env['PATH'] = str(Path(os.environ['SYSTEMROOT']) / 'System32')
    env['PYTHONIOENCODING'] = 'utf-8'
    flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
    version = subprocess.check_output([str(app / 'Tagger.exe'), '--version'], env=env, cwd=destination,
                                      creationflags=flags).decode().strip()
    assert version == 'RABPIT ComfyUI Workbench 1.1.1', version
    cmd = str(Path(env['PATH']) / 'cmd.exe')
    lan_version = subprocess.check_output([cmd, '/d', '/c', 'start_lan.bat', '--version'],
                                          env=env, cwd=app, creationflags=flags).decode()
    assert version in lan_version
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    base = 'http://127.0.0.1:' + str(port)

    def request(path, payload=None):
        body = None if payload is None else json.dumps(payload).encode()
        with urlopen(Request(base + path, data=body, headers={'Content-Type': 'application/json'}), timeout=15) as response:
            return response.read()

    def start(log, lan=False):
        if lan:
            command = [cmd, '/d', '/c', 'start_lan.bat', '--no-browser', '--port', str(port)]
            cwd = app
        else:
            command = [str(app / 'Tagger.exe'), '--no-browser', '--port', str(port)]
            cwd = destination
        process = subprocess.Popen(command, cwd=cwd, env=env, stdout=log, stderr=log, creationflags=flags)
        for _ in range(150):
            if process.poll() is not None:
                raise RuntimeError('EXE exited: ' + str(process.returncode))
            try:
                status = json.loads(request('/api/bridge/status'))
                assert status['frozen'] and status['version'] == '1.1.1'
                assert Path(status['serve_root']).resolve() == app.resolve()
                return process
            except OSError:
                time.sleep(.1)
        stop(process)
        raise RuntimeError('EXE startup timed out')

    def stop(process):
        if process.poll() is None:
            subprocess.run([str(Path(env['PATH']) / 'taskkill.exe'), '/PID', str(process.pid), '/T', '/F'],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=flags, check=True)
            process.wait(timeout=10)

    submitted = []

    class Comfy(BaseHTTPRequestHandler):
        def reply(self, value):
            body = json.dumps(value).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            self.reply({'WD14Tagger|pysssss': {'input': {'required': {'model': [['wd-eva02-large-tagger-v3']]}}}})

        def do_POST(self):
            raw = self.rfile.read(int(self.headers.get('Content-Length', 0)))
            if self.path == '/upload/image':
                self.reply({'name': 'fixture.png', 'subfolder': 'tagger_wd'})
                return
            submitted.append(json.loads(raw))
            self.reply({'prompt_id': 'exe-qa-' + str(len(submitted))})

        def log_message(self, *args):
            pass

    upstream = ThreadingHTTPServer(('127.0.0.1', 0), Comfy)
    threading.Thread(target=upstream.serve_forever, daemon=True).start()
    address = 'http://127.0.0.1:' + str(upstream.server_port)
    with (destination / 'exe.log').open('wb') as log:
        process = start(log, lan=True)
        try:
            assert version.encode() in request('/index.html')
            image = request('/assets/tag_img/1girl.png')
            assert image.startswith(b'\x89PNG\r\n\x1a\n')
            assert len(request('/assets/pose_img/Original/S110_A11.txt')) > 20
            assert json.loads(request('/api/cards'))['ok']
            assert json.loads(request('/api/library/revision'))['ok']
            assert b'manualData' in request('/help/help.html')
            graph = json.loads((app / 'workflow/anima-t2i/workflow.api.json').read_text(encoding='utf-8'))
            for preview in (False, True):
                data = json.loads(request('/api/comfy/run', {'workflow': graph, 'comfyui_address': address,
                                                          'live_preview': preview, 'preview_session_id': 'development-exe-qa'}))
                assert data['ok'], data
            import base64
            data = json.loads(request('/api/comfy/wd', {'comfyui_address': address, 'model': 'wd-eva02-large-tagger-v3',
                                                      'image': 'data:image/png;base64,' + base64.b64encode(image).decode()}))
            assert data['ok'], data
            assert submitted[-1]['prompt']['1']['inputs']['threshold'] == .22
            folder = app / 'user_data/templates'
            folder.mkdir(parents=True, exist_ok=True)
            (folder / 'fixture.png').write_bytes(image)
            request('/api/workdir/manifest')
            saved = json.loads(request('/api/workdir/save-tag', {'directory': str(folder), 'image_path': 'fixture.png',
                                    'content': 'solo, smile', 'overwrite_existing': True,
                                    'expected_tag_file': {'exists': False, 'content': ''}}))
            assert saved['ok'] and (folder / 'fixture_tag.txt').read_text() == 'solo, smile'
            assert json.loads(request('/api/user-store', {'changes': {'exe.qa': json.dumps({'ok': True})}}))['ok']
        finally:
            stop(process)
        process = start(log)
        try:
            assert json.loads(json.loads(request('/api/user-store'))['entries']['exe.qa']) == {'ok': True}
        finally:
            stop(process)
    upstream.shutdown()
    upstream.server_close()
    report = {'version': version, 'no_python_on_path': True, 'start_lan_exe': True,
              'exe_relative_root': True, 'packed_images_and_pose': True, 'card_module_and_sqlite': True,
              'comfy_generation': True, 'wd_default': .22, 'tag_file_write': True, 'restart_persistence': True}
    (destination / 'report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
