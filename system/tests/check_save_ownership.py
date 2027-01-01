"""Save ownership is independent of current navigation; parallel saves allocate safely."""
import concurrent.futures,importlib.util,json,shutil,tempfile,threading,unittest,urllib.error,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('save_bridge',ROOT/'system/bridge/tagger_bridge.py');bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
class SaveOwnership(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);shutil.copytree(ROOT/'system/defaults',self.root/'system/defaults');self.server=bridge.create_server(self.root,0);self.a=self.root/'a';self.b=self.root/'b';self.a.mkdir();self.b.mkdir();(self.a/'same.png').write_bytes(b'image');(self.b/'same.png').write_bytes(b'other');self.server.current_workdir=self.a;bridge._template_root(self.server);self.server.current_workdir=self.b;threading.Thread(target=self.server.serve_forever,daemon=True).start();self.url='http://127.0.0.1:'+str(self.server.server_port)+'/api/workdir/save-tag'
 def tearDown(self):self.server.shutdown();self.server.server_close();self.temp.cleanup()
 def save(self,i=0,root=None):
  raw=json.dumps({'directory':str(root or self.a),'image_path':'same.png','content':'tags-'+str(i),'overwrite_existing':False}).encode();req=urllib.request.Request(self.url,raw,{'Content-Type':'application/json'})
  with urllib.request.urlopen(req) as r:return json.load(r)
 def test_library_lock_does_not_block_tag_save(self):
  self.server.storage_lock.acquire()
  try:
   with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
    future=pool.submit(self.save)
    result=future.result(timeout=2)
    self.assertTrue(result['ok'])
  finally:self.server.storage_lock.release()
 def test_library_lock_does_not_block_workflow_json(self):
  self.server.storage_lock.acquire()
  try:
   def write():
    raw=json.dumps({'changes':{'tagger.workflow-inputs':json.dumps({'fixture':{'scenePrompt':'saved'}})}}).encode()
    req=urllib.request.Request(self.url.replace('/api/workdir/save-tag','/api/user-store'),raw,{'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=2) as r:return json.load(r)
   with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:self.assertTrue(pool.submit(write).result(timeout=3)['ok'])
   self.assertEqual(json.loads((self.root/'user_data/workflow_inputs.json').read_text())['fixture']['scenePrompt'],'saved')
  finally:self.server.storage_lock.release()
 def test_directory_frozen_after_navigation(self):
  result=self.save();self.assertEqual((self.a/result['path']).read_text(),'tags-0');self.assertFalse((self.b/'same_tag.txt').exists())
 def test_parallel_nonoverwriting_saves_allocate_unique_files(self):
  with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:results=list(pool.map(self.save,range(6)))
  self.assertEqual(len({r['path'] for r in results}),6);self.assertEqual({p.read_text() for p in self.a.glob('*.txt')},{'tags-'+str(i) for i in range(6)})
 def test_unselected_directory_rejected(self):
  unknown=self.root/'unknown';unknown.mkdir()
  with self.assertRaises(urllib.error.HTTPError) as error:self.save(root=unknown)
  self.assertEqual(error.exception.code,400)
if __name__=='__main__':unittest.main()
