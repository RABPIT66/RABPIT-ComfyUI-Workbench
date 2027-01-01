"""Reference assets validate tokens, remain immutable, and upload to the mapped node."""
import base64,importlib.util,json,shutil,struct,tempfile,threading,unittest,urllib.error,urllib.request,zlib
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('reference_test_bridge',ROOT/'system/bridge/tagger_bridge.py');bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
def png():
 def c(k,d):return struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d)&0xffffffff)
 return b'\x89PNG\r\n\x1a\n'+c(b'IHDR',struct.pack('>IIBBBBB',1,1,8,6,0,0,0))+c(b'IDAT',zlib.compress(b'\0\xff\0\0\xff'))+c(b'IEND',b'')
class References(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);shutil.copytree(ROOT/'system/defaults',self.root/'system/defaults');self.server=bridge.create_server(self.root,0);threading.Thread(target=self.server.serve_forever,daemon=True).start();self.base='http://127.0.0.1:'+str(self.server.server_port)
 def tearDown(self):self.server.shutdown();self.server.server_close();self.temp.cleanup()
 def upload(self,data=None):
  raw=json.dumps({'name':'ref.png','image':'data:image/png;base64,'+base64.b64encode(png() if data is None else data).decode()}).encode();req=urllib.request.Request(self.base+'/api/reference/upload',raw,{'Content-Type':'application/json'})
  with urllib.request.urlopen(req) as r:return json.load(r)['reference']
 def test_upload_read_and_deduplicate(self):
  a=self.upload();b=self.upload();self.assertEqual(a['token'],b['token']);self.assertEqual(len(list((self.root/'user_data/reference_images').glob('*.png'))),1)
  with urllib.request.urlopen(self.base+a['url']) as r:self.assertEqual(r.read(),png())
 def test_bad_png_and_token_are_rejected(self):
  with self.assertRaises(urllib.error.HTTPError) as e:self.upload(b'not a png')
  self.assertEqual(e.exception.code,400)
  with self.assertRaises(ValueError):bridge._reference_path(self.root,'../settings.json')
 def test_snapref_upload(self):
  ref=self.upload()
  inputs={'two_characters':True,'mode':'Mix'}
  graph={'8':{'class_type':'SnapRefSimple','inputs':inputs}}
  assets={'adapter_node':'8','token':ref['token']}
  def apply():bridge._apply_reference_assets(self.server,{'reference_assets':assets},graph,'http://localhost:8188')
  with self.assertRaises(ValueError):apply()
  assets['token_2']=ref['token']
  with patch.object(bridge,'_comfy_json',return_value={'SnapRefSimple':{'input':{'required':{'mode':[['MIX']]}}}}),patch.object(bridge,'_upload_inpaint_png',side_effect=['a.png','b.png']) as upload:
   apply()
   self.assertEqual((inputs['reference'],inputs['reference_2'],inputs['mode']),('a.png','b.png','MIX'))
   self.assertEqual(upload.call_args.kwargs['subfolder'],'tagger_reference')
  assets['adapter_node']='99'
  with self.assertRaises(ValueError):apply()
if __name__=='__main__':unittest.main()
