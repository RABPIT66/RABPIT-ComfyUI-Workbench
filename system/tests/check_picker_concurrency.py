"""Exercise native chooser lifetime and bridge requests during selection."""
import importlib.util
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from threading import Event, Thread
from unittest.mock import patch
from urllib.request import Request, urlopen

BRIDGE = Path(__file__).resolve().parents[1] / 'bridge' / 'tagger_bridge.py'
spec = importlib.util.spec_from_file_location('tagger_bridge', BRIDGE)
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


def response(base, path, payload=None):
    headers = {'Content-Type': 'application/json'}
    body = None if payload is None else json.dumps(payload).encode()
    with urlopen(Request(base + path, data=body, headers=headers), timeout=4) as reply:
        return json.load(reply)


with TemporaryDirectory() as folder:
    root = Path(folder)
    output = root / 'output'
    output.mkdir()
    (output / 'sample.prompt.txt').write_text('standing', encoding='utf-8')
    with bridge.create_server(root, 0) as server, ThreadPoolExecutor(1) as executor:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = f'http://127.0.0.1:{server.server_port}'
        opened, release = Event(), Event()

        def choose(*args):
            opened.set()
            assert release.wait(5)
            return str(output)

        try:
            with patch.object(bridge, '_choose_work_directory', choose):
                choice = executor.submit(response, base, '/api/comfy/local-root', {'choose': True})
                assert opened.wait(4)
                try:
                    assert response(base, '/api/user-store')['ok']
                    assert response(base, '/api/library/revision')['ok']
                    assert not choice.done()
                finally:
                    release.set()
                assert choice.result()['root'] == str(output)
                with patch.object(bridge, '_scan_workdir', wraps=bridge._scan_workdir) as scan:
                    selected = response(base, '/api/workdir/select', {})
                    assert [row['path'] for row in selected['files']] == ['sample.prompt.txt']
                    assert scan.call_count == 1
        finally:
            release.set()
            server.shutdown()
            thread.join()

opened, release = Event(), Event()


def child(args, **kwargs):
    assert Path(args[1]).name == 'file_dialog.py'
    assert json.loads(args[2])['kind'] == 'folder'
    assert kwargs['timeout'] == 300
    opened.set()
    assert release.wait(4)
    return subprocess.CompletedProcess(args, 0, stdout=b'""', stderr=b'')


with patch.object(bridge.subprocess, 'run', child), ThreadPoolExecutor(1) as executor:
    choice = executor.submit(bridge._choose_work_directory)
    assert opened.wait(4)
    try:
        try:
            bridge._choose_image()
        except ValueError as error:
            assert '이미 열려' in str(error)
        else:
            raise AssertionError('a second picker was allowed')
    finally:
        release.set()
    assert choice.result() == ''

with patch.object(bridge.subprocess, 'run', side_effect=subprocess.TimeoutExpired([], 300)):
    try:
        bridge._choose_work_directory()
    except ValueError as error:
        assert '시간이 초과' in str(error)
    else:
        raise AssertionError('a stuck picker was allowed to wait')

with patch.object(bridge.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, stdout=b'""', stderr=b'')):
    assert bridge._choose_work_directory() == ''

print('PASS picker concurrency, timeout recovery, storage independence, and single manifest scan')
