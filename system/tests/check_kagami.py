"""Isolated Kagami ComfyUI contract fixture and backend regression checks."""
import argparse,base64,importlib.util,json,shutil,struct,tempfile,threading,urllib.parse,zlib
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('wd_test_bridge',ROOT/'system/bridge/tagger_bridge.py')
bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)

def png():
 def chunk(k,d):return struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d)&0xffffffff)
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',32,24,8,6,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+bytes([80,120,160,255])*32)*24))+chunk(b'IEND',b'')

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--serve',action='store_true');parser.add_argument('--batch',action='store_true');args=parser.parse_args()
 state={'mode':'both','jobs':{},'submissions':[],'uploads':0,'upload_sizes':[],'tags':None,'scores':None,'fail_next':0}
 def nodes():
  result={}
  if state['mode'] in ('both','wd'):
   result[bridge.WD_TAGGER_NODE]={'input':{'required':{'model':[['wd-eva02-large-tagger-v3','wd-v1-4-moat-tagger-v2']]}}}
  if state['mode'] in ('both','wd'):
   result[bridge.WD_SCORED_NODE]={'input':{'required':{'image':['IMAGE']}},'output_node':True}
  if state['mode'] in ('both','kagami'):
   result['WorkbenchKagami24kTagger']={'input':{'required':{'image':['IMAGE'],
    'model_path':['STRING',{'default':'/fixture/model_prob.onnx'}],'tags_path':['STRING',{'default':'/fixture/selected_tags.csv'}],
    'threshold':['FLOAT',{'default':.37}],'replace_underscore':['BOOLEAN',{'default':True}]}},'output_node':True}
  return result
 class Comfy(BaseHTTPRequestHandler):
  def reply(self,data,status=200):
   raw=json.dumps(data).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
  def do_GET(self):
   if self.path.startswith('/object_info'):self.reply(nodes());return
   pid=self.path.rsplit('/',1)[-1];self.reply({pid:state['jobs'][pid]} if pid in state['jobs'] else {})
  def do_POST(self):
   raw=self.rfile.read(int(self.headers.get('Content-Length',0)))
   if self.path=='/upload/image':
    state['uploads']+=1
    offset=raw.find(b'\x89PNG\r\n\x1a\n')
    if offset>=0:state['upload_sizes'].append(list(struct.unpack('>II',raw[offset+16:offset+24])))
    self.reply({'name':'fixture.png','subfolder':'tagger_wd'});return
   graph=json.loads(raw)['prompt'];state['submissions'].append(graph);pid='wd-test-'+str(len(state['submissions']))
   outputs={'1':{'tags':['solo, standing'] if graph['1']['class_type'] in (bridge.WD_TAGGER_NODE,bridge.WD_SCORED_NODE) else ['solo, blue_hair, smile']}}
   if state['tags'] is not None:outputs={'1':{'tags':state['tags']}}
   if state['scores'] is not None:outputs['1']['tag_scores']=state['scores']
   state['jobs'][pid]={'outputs':outputs,'status':{'completed':True,'status_str':'success'}}
   if state['fail_next']:
    state['fail_next']-=1;state['jobs'][pid]={'outputs':{},'status':{'status_str':'error','messages':[['execution_error',{'exception_message':'fixture analysis failure'}]]}}
   self.reply({'prompt_id':pid})
  def log_message(self,*a):pass
 upstream=ThreadingHTTPServer(('127.0.0.1',0),Comfy);threading.Thread(target=upstream.serve_forever,daemon=True).start()
 with tempfile.TemporaryDirectory(prefix='wd-camie-test-') as folder:
  temp=Path(folder);shutil.copytree(ROOT/'system/defaults',temp/'system/defaults');shutil.copytree(ROOT/'workflow',temp/'workflow')
  server=bridge.create_server(temp,0)
  work=temp/'batch-images'
  if args.batch:
   work.mkdir();(work/'nested').mkdir()
   for name,text in [('a','old_a, solo'),('b','old_b, standing'),('c','old_c, smile')]:
    (work/(name+'.png')).write_bytes(png());(work/(name+'_tag.txt')).write_text(text,encoding='utf-8')
   (work/'empty.png').write_bytes(png())
   (work/'nested/a.png').write_bytes(png());(work/'nested/a_tag.txt').write_text('nested_old',encoding='utf-8')
   (work/'notes.prompt.txt').write_text('document_only',encoding='utf-8')
   bridge._write_storage(temp,file_updates={'last_working_directory':str(work),'last_image_path':'a.png'})
  class Handler(bridge.TaggerHandler):
   def translate_path(self, path):
    candidate=Path(super().translate_path(path))
    relative=candidate.relative_to(temp)
    # Serve source assets read-only while every API keeps its storage in temp.
    if relative.parts and (relative.parts[0] in {'assets','system','workflow'} or relative.as_posix() in {'index.html','favicon.ico'}):
     return str(ROOT/relative)
    return str(candidate)
   def do_GET(self):
    path=urllib.parse.urlsplit(self.path)
    if path.path=='/__wd_test__/fail-next':
     state['fail_next']=int(urllib.parse.parse_qs(path.query).get('count',['1'])[0]);self._send_json(200,{'ok':True});return
    if path.path=='/__wd_test__/state':self._send_json(200,state);return
    if path.path=='/__wd_test__/scores':
     state['scores']=json.loads(urllib.parse.parse_qs(path.query)['value'][0]);self._send_json(200,{'ok':True});return
    if path.path=='/__wd_test__/tags':
     state['tags']=json.loads(urllib.parse.parse_qs(path.query)['value'][0]);self._send_json(200,{'ok':True});return
    if path.path=='/__wd_test__/mode':
     state['mode']=urllib.parse.parse_qs(path.query)['mode'][0];self._send_json(200,{'ok':True});return
    super().do_GET()
  server.RequestHandlerClass=lambda *a,**kw:Handler(*a,directory=str(temp),**kw)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  base='http://127.0.0.1:'+str(server.server_port);comfy='http://127.0.0.1:'+str(upstream.server_port)
  def call(payload=None,pid=None):
   query=urllib.parse.urlencode({'comfyui_address':comfy,**({'prompt_id':pid} if pid else {})})
   data=None if payload is None else json.dumps({'comfyui_address':comfy,**payload}).encode()
   req=Request(base+'/api/comfy/wd?'+query,data=data,headers={'Content-Type':'application/json'})
   try:
    with urlopen(req) as reply:return reply.status,json.load(reply)
   except HTTPError as error:return error.code,json.load(error)
  try:
   if args.serve:
    print(json.dumps({'url':base,'comfy':comfy,'png':base64.b64encode(png()).decode(),**({'workdir':str(work)} if args.batch else {})}),flush=True);threading.Event().wait()
   else:
    code,data=call();assert code==200 and data['models']==['wd-eva02-large-tagger-v3','kagami-24k']
    image='data:image/png;base64,'+base64.b64encode(png()).decode()
    wd_payload={'model':bridge.WD_EVA_MODEL,'threshold':.35,'character_threshold':.85,'image':image}
    code,data=call(wd_payload);assert code==200,data
    assert state['submissions'][-1]['1']['inputs']['model']==bridge.WD_EVA_MODEL
    assert state['submissions'][-1]['1']['inputs']['character_threshold']==.85
    assert call(pid=data['prompt_id'])[1]['text']=='solo, standing'
    assert call({**wd_payload,'character_threshold':2})[0]==400
    payload={'model':'kagami-24k','threshold':.37,'image':image}
    code,data=call(payload);assert code==200,data
    graph=state['submissions'][-1];assert graph['1']['class_type']=='WorkbenchKagami24kTagger'
    assert graph['1']['inputs']['model_path']=='/fixture/model_prob.onnx' and '3' not in graph
    assert 'character_threshold' not in graph['1']['inputs']
    assert call(pid=data['prompt_id'])[1]['text']=='solo, blue_hair, smile'
    # The scored WD adapter is used only when requested, and actual probabilities survive polling.
    state['scores']=[{'tag':'solo','score':.97,'category':0},{'tag':'blue hair','score':.18,'category':0},{'tag':'invalid','score':2}]
    code,scored=call({**wd_payload,'include_scores':True});assert code==200
    assert state['submissions'][-1]['1']['class_type']==bridge.WD_SCORED_NODE
    assert len(call(pid=scored['prompt_id'])[1]['scores'])==2
    state['scores']=None
    # A browser cannot replace the prepared server-side model paths.
    assert call({**payload,'kagami_model_path':'/custom/ignored.onnx'})[0]==200
    assert state['submissions'][-1]['1']['inputs']['model_path']=='/fixture/model_prob.onnx'
    count=state['uploads'];assert call({**payload,'threshold':2})[0]==400 and state['uploads']==count
    assert call({**payload,'model':'camie-tagger-v2'})[0]==400
    assert call(pid='pending')[1]['done'] is False
    state['jobs']['failed']={'outputs':{},'status':{'status_str':'error','messages':[['execution_error',{'exception_message':'model missing'}]]}}
    assert call(pid='failed')[1]['error']=='model missing'
    state['jobs']['bad-output']={'outputs':{},'status':{'completed':True,'status_str':'success'}}
    assert call(pid='bad-output')[0]==400
    state['mode']='wd';assert call()[1]['models']==[bridge.WD_EVA_MODEL];assert call(payload)[0]==400
    state['mode']='kagami';assert call()[1]['models']==['kagami-24k']
    state['mode']='missing';code,data=call();assert code==200 and data['models']==[]
    assert data['model_details'][bridge.WD_EVA_MODEL]['available'] is False
    print('PASS WD EVA02 + Kagami discovery, automatic paths, result polling, pending/errors and validation')
  finally:server.shutdown();server.server_close();upstream.shutdown();upstream.server_close()
if __name__=='__main__':main()
