"""Verify the shipped ZIP, then launch its EXE with Python removed from PATH."""
import argparse, hashlib, json, os, socket, subprocess, threading, time, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--destination', type=Path, required=True)
    parser.add_argument('--asset-packs', type=Path, help='Optional external PAK fixture folder for distributions with separate assets')
    args = parser.parse_args()
    destination = args.destination.resolve()
    if destination.exists():
        raise RuntimeError('Use a fresh QA destination.')
    destination.mkdir(parents=True)
    with zipfile.ZipFile(args.archive) as archive:
        assert archive.testzip() is None
        assert not any('..' in Path(name).parts or Path(name).is_absolute() for name in archive.namelist())
        archive.extractall(destination)
    app = destination / 'RABPIT ComfyUI Workbench'
    manifest = json.loads((app / 'PACKAGE_MANIFEST.json').read_text(encoding='utf-8'))
    for row in manifest['files']:
        file = app / row['path']
        assert file.stat().st_size == row['bytes'], row['path']
        with file.open('rb') as handle:
            digest = hashlib.file_digest(handle, 'sha256').hexdigest()
        assert digest == row['sha256'], row['path']
    assert not (app/'user_data').exists() and not (app/'logs').exists()
    external_packs=[]
    for name in ('tag_img.pak','pose_img.pak'):
        if not (app/'assets'/name).is_file() and args.asset_packs:
            import shutil
            shutil.copy2(args.asset_packs/name,app/'assets'/name);external_packs.append(name)
    assert (app/'runtime/python312.dll').is_file()
    assert not list(app.rglob('python.exe'))
    env = dict(os.environ)
    for key in list(env):
        if key.upper() in {'PYTHONHOME', 'PYTHONPATH', 'VIRTUAL_ENV'}:
            env.pop(key)
    env['PATH'] = str(Path(os.environ['SYSTEMROOT'])/'System32')
    env['PYTHONIOENCODING'] = 'utf-8'
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0)); port = sock.getsockname()[1]
    base = 'http://127.0.0.1:' + str(port)
    def request(path, payload=None):
        data = None if payload is None else json.dumps(payload).encode()
        with urlopen(Request(base+path,data=data,headers={'Content-Type':'application/json'}),timeout=15) as response:
            return response.read()
    def start(log):
        process = subprocess.Popen([str(app/'Tagger.exe'),'--no-browser','--port',str(port)],cwd=destination,env=env,stdout=log,stderr=log)
        for _ in range(150):
            if process.poll() is not None:
                raise AssertionError('EXE exited: '+str(process.returncode))
            try:
                if json.loads(request('/api/bridge/status'))['available']: return process
            except OSError: time.sleep(.1)
        process.terminate();process.wait(timeout=10)
        raise AssertionError('EXE startup timed out')
    log_path=destination/'exe.log'
    with log_path.open('wb') as log:
        process=start(log)
        try:
            assert b'<html' in request('/index.html').lower()
            image=request('/assets/tag_img/1girl.png')
            assert image.startswith(b'\x89PNG\r\n\x1a\n')
            pose=request('/assets/pose_img/Original/S110_A11.txt')
            assert len(pose)>20
            assert json.loads(request('/api/cards'))['ok']
            submitted=[]
            class ComfyMock(BaseHTTPRequestHandler):
                def do_POST(self):
                    submitted.append(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
                    body=json.dumps({'prompt_id':'standalone-mock-generation'}).encode()
                    self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(body)
                def log_message(self,*args): pass
            upstream=ThreadingHTTPServer(('127.0.0.1',0),ComfyMock)
            threading.Thread(target=upstream.serve_forever,daemon=True).start()
            try:
                graph=json.loads((app/'workflow/anima-t2i/workflow.api.json').read_text(encoding='utf-8'))
                for preview in (False,True):
                    payload={'workflow':graph,'comfyui_address':'http://127.0.0.1:'+str(upstream.server_port),
                        'live_preview':preview,'preview_session_id':'standalone-qa-preview'}
                    result=json.loads(request('/api/comfy/run',payload))
                    assert result['ok'] and result['response']['prompt_id']=='standalone-mock-generation'
                assert len(submitted)==2 and submitted[0]['prompt']==graph
            finally:
                upstream.shutdown();upstream.server_close()
            assert json.loads(request('/api/library/revision'))['ok']
            assert list((app/'user_data/library').glob('*.sqlite3'))
            payload={'changes':{'standalone.qa':json.dumps({'saved':True})}}
            assert json.loads(request('/api/user-store',payload))['ok']
            assert b'manualData' in request('/help/help.html')
        finally:
            process.terminate();process.wait(timeout=10)
        process=start(log)
        try:
            entries=json.loads(request('/api/user-store'))['entries']
            assert json.loads(entries['standalone.qa']) == {'saved':True}
        finally:
            process.terminate();process.wait(timeout=10)
    report={'archive':str(args.archive.resolve()),'application':str(app),'manifest_files':len(manifest['files']),
        'zip_crc':'passed','manifest_hashes':'passed','external_asset_fixtures':external_packs,'no_python_on_path':'passed',
        'exe_relative_root':'passed','packed_png':'passed','packed_pose_coordinates':'passed',
        'dynamic_card_module':'passed','sqlite_library':'passed','json_save_and_restart':'passed',
        'help_html':'passed','comfy_prompt_submission_preview_on_and_off':'passed','port':port}
    (destination/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(report,ensure_ascii=False),flush=True)


if __name__=='__main__': main()
