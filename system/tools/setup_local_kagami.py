"""Prepare the bundled Kagami node and official probability model for local ComfyUI."""
import hashlib,json,shutil,time,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
settings=json.loads((ROOT/'user_data/settings.json').read_text(encoding='utf-8'))
output=Path(settings['comfyui']['output_directory']).resolve()
comfy=output.parent
if comfy.name.lower()!='comfyui' or not (comfy/'main.py').is_file():
 raise RuntimeError('Saved ComfyUI output directory does not identify a local ComfyUI installation.')
repo='https://huggingface.co/Redstonexs/kagami-24k'
with urllib.request.urlopen('https://huggingface.co/api/models/Redstonexs/kagami-24k',timeout=30) as response:
 revision=json.load(response)['sha']
model_dir=comfy/'models/taggers/kagami-24k';model_dir.mkdir(parents=True,exist_ok=True)

def download(relative,target):
 url=repo+'/resolve/'+revision+'/'+relative
 with urllib.request.urlopen('https://huggingface.co/api/models/Redstonexs/kagami-24k/tree/'+revision+'/'+relative.rsplit('/',1)[0] if '/' in relative else 'https://huggingface.co/api/models/Redstonexs/kagami-24k/tree/'+revision,timeout=30) as r:
  item=next(row for row in json.load(r) if row['path']==relative)
 def valid(path):
  if not path.is_file() or path.stat().st_size!=item['size']:return False
  if 'lfs' in item:
   with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()==item['lfs']['oid']
  data=path.read_bytes();return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==item['oid']
 if valid(target):print('Already verified: '+target.name,flush=True);return
 temporary=target.with_suffix(target.suffix+'.part')
 offset=temporary.stat().st_size if temporary.exists() else 0
 request=urllib.request.Request(url,headers={'Range':'bytes='+str(offset)+'-'} if offset else {})
 with urllib.request.urlopen(request,timeout=120) as response:
  append=bool(offset and response.status==206)
  if not append:offset=0
  with temporary.open('ab' if append else 'wb') as stream:
   last=time.monotonic()
   while True:
    chunk=response.read(1024*1024)
    if not chunk:break
    stream.write(chunk);offset+=len(chunk)
    if time.monotonic()-last>8:
     print(json.dumps({'file':relative,'received':offset,'total':item['size']}),flush=True);last=time.monotonic()
 if not valid(temporary):raise RuntimeError('Downloaded model checksum mismatch: '+relative)
 temporary.replace(target);print('Verified: '+target.name,flush=True)

download('onnx/model_prob.onnx',model_dir/'model_prob.onnx')
download('selected_tags.csv',model_dir/'selected_tags.csv')
source=ROOT/'system/comfyui_nodes/WorkbenchTaggers'
target=comfy/'custom_nodes/WorkbenchTaggers'
if target.exists():
 backup=ROOT/'build/kagami-setup-20261207/previous-node'
 if not backup.exists():shutil.copytree(target,backup)
shutil.copytree(source,target,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__'))
receipt={'comfy_root':str(comfy),'model_directory':str(model_dir),'revision':revision,'node':str(target)}
(ROOT/'build/kagami-setup-20261207/receipt.json').write_text(json.dumps(receipt,indent=2)+'\n',encoding='utf-8')
print(json.dumps(receipt),flush=True)
