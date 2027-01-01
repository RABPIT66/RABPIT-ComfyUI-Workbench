"""Upscale choices come directly from directory filenames, independent of ComfyUI."""
import importlib.util,json,tempfile,threading,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('bridge_upscale',ROOT/'system/bridge/tagger_bridge.py');bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
with tempfile.TemporaryDirectory() as tmp:
 root=Path(tmp);models=root/'models';(models/'nested').mkdir(parents=True)
 for name in ['arbitrary-user-model.pth','2x-Anime.safetensors','nested/Real.pt','placeholder','note.txt']:(models/name).write_bytes(b'fixture')
 bridge.UPSCALE_MODELS_DIRECTORY=models
 def forbidden(*a,**kw):raise AssertionError('Model listing must not consult ComfyUI')
 bridge._open_url=forbidden
 server=bridge.create_server(root,0);threading.Thread(target=server.serve_forever,daemon=True).start()
 def request():
  with urllib.request.urlopen('http://127.0.0.1:'+str(server.server_port)+'/api/comfy/upscale-models') as reply:return json.load(reply)
 data=request();assert data['source']=='local' and data['models']==['2x-Anime.safetensors','arbitrary-user-model.pth','nested/Real.pt']
 (models/'newly-added.safetensors').write_bytes(b'fixture');assert 'newly-added.safetensors' in request()['models']
 (models/'arbitrary-user-model.pth').unlink();assert 'arbitrary-user-model.pth' not in request()['models']
 server.shutdown();server.server_close()
print('PASS directory-only model filenames, recursion/filter, additions/removals, no Comfy requests')
