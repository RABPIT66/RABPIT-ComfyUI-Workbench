from pathlib import Path
import importlib.util,threading,tempfile,shutil,json,struct,zlib,urllib.parse,os,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer

def png(w,h):
 def chunk(kind,data):return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,6,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+bytes([80,120,160,255])*w)*h))+chunk(b'IEND',b'')
root=Path(__file__).resolve().parents[2];destination=Path(tempfile.mkdtemp(prefix='tagger-generation-'))/'app';shutil.copytree(root,destination,ignore=shutil.ignore_patterns('__pycache__','backup-*','user_data','logs','dist','build'))
output=destination/'user_data'/'generated';output.mkdir(parents=True);work=destination/'user_data'/'templates';work.mkdir(parents=True,exist_ok=True);(work/'sample.prompt.txt').write_text('standing, smile')
source=destination/'system'/'bridge'/'tagger_bridge.py';spec=importlib.util.spec_from_file_location('tagger_server',source);bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
models=destination/'user_data/upscale_models';models.mkdir(parents=True,exist_ok=True)
for name in ['2x-AnimeSharpV4_RCAN.safetensors','4x-UltraSharp.pth','RealESRGAN_x4plus.safetensors']:(models/name).write_bytes(b'fixture')
bridge.UPSCALE_MODELS_DIRECTORY=models
history={}
class Comfy(BaseHTTPRequestHandler):
 def do_POST(self):
  raw=self.rfile.read(int(self.headers.get('Content-Length',0)))
  if self.path=='/prompt':
   graph=json.loads(raw)['prompt'];pid='job_'+str(len(history)+1);outputs={}
   for key,node in graph.items():
    if node['class_type']=='SaveImage':
     rel=node['inputs']['filename_prefix']+'_'+pid+'.png';target=output/rel;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(png(624,912));outputs[key]={'images':[{'filename':target.name,'subfolder':str(target.parent.relative_to(output)) if target.parent!=output else '', 'type':'output'}]}
   history[pid]={'outputs':outputs,'status':{'completed':True,'status_str':'success'}};self.reply({'prompt_id':pid})
  else:self.reply({'name':'input.png','subfolder':'tagger_inpaint'})
 def do_GET(self):
  if self.path.startswith('/object_info'):
   names=['anima-turbo-lora-v0.2.safetensors']
   nodes={k:{'input':{'required':{'lora_name':[names]}}} for k in ('LoraLoader','LoraLoaderModelOnly')}
   nodes['UpscaleModelLoader']={'input':{'required':{'model_name':[['2x-AnimeSharpV4_RCAN.safetensors','4x-UltraSharp.pth','RealESRGAN_x4plus.safetensors']]}}}
   self.reply(nodes);return
  pid=self.path.rsplit('/',1)[-1];self.reply({pid:history[pid]} if pid in history else {})
 def reply(self,data):
  raw=json.dumps(data).encode();self.send_response(200);self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
 def log_message(self,*a):pass
upstream=ThreadingHTTPServer(('127.0.0.1',0),Comfy);threading.Thread(target=upstream.serve_forever,daemon=True).start()
server=bridge.create_server(destination,0);bridge._store(server).set_root('output',str(output))
if os.environ.get('TAGGER_UI_FIXTURE'):
 bridge._choose_work_directory=lambda *a,**kw:str(work)
 (work/'second.prompt.txt').write_text('smile')
 (work/'source.png').write_bytes(png(624,912))
 lib=bridge._library(server);store=bridge._store(server)
 for template,count in [('sample.prompt.txt',8),('second.prompt.txt',1),('source.png',1)]:
  lib.register_source(work,template);store.request_epoch=lib.state['epoch']
  for i in range(count):
   file=output/(template+'_'+str(i)+'.png');file.write_bytes(png(32+i,48+i))
   store.upsert(work,template,[{'id':template+'-result-'+str(i),'status':'done','startedAt':int(time.time()*1000)+i+1,'finishedAt':int(time.time()*1000)+i+1,'imageInfoMetadata':{'filename':file.name,'subfolder':'','type':'output'},'url':'/api/comfy/image?filename='+file.name,'snapshot':{'prompt':'standing','state':{}}}])
if os.environ.get('TAGGER_BULK_FIXTURE'):
 other=destination/'user_data/other_templates';other.mkdir();(other/'sample.prompt.txt').write_text('blue hat')
 server.current_workdir=other;bridge._template_root(server);server.current_workdir=work;bridge._template_root(server)
 picks=iter([str(work),str(other),str(work),str(other)])
 bridge._choose_work_directory=lambda *a,**kw:next(picks,str(work))
threading.Thread(target=server.serve_forever,daemon=True).start();print(json.dumps({'url':'http://127.0.0.1:'+str(server.server_port),'root':str(destination),'comfy':'http://127.0.0.1:'+str(upstream.server_port),'output':str(output)}),flush=True);threading.Event().wait()
