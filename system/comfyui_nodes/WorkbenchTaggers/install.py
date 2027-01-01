"""Install verified Kagami model files into this ComfyUI installation."""
import hashlib,sys,time,urllib.request
from pathlib import Path
COMFY=Path(__file__).resolve().parents[2]
REVISION='fbf04252c68c9cbf03c8b343e537e3cd7594c8a1'
FILES=[('onnx/model_prob.onnx','model_prob.onnx',659930533,'d7dc9b48a47668cffaff185dcc81cc6903173a29f27cca8a80a918fd7071ef92'),
       ('selected_tags.csv','selected_tags.csv',867626,'37282c29f2971e025ca3ba31f00ff131d36a05abac0b0d7c7327c7c5caaa5b0f')]

def digest(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
 return h.hexdigest()

def main():
 if not (COMFY/'main.py').is_file() or Path(__file__).parent.parent.name!='custom_nodes':
  raise ValueError('Extract WorkbenchTaggers into ComfyUI/custom_nodes first, then run install.bat.')
 target=COMFY/'models/taggers/kagami-24k';target.mkdir(parents=True,exist_ok=True)
 for relative,name,size,sha in FILES:
  file=target/name
  if file.is_file() and file.stat().st_size==size and digest(file)==sha:
   print('Already verified: '+str(file),flush=True);continue
  temporary=file.with_suffix(file.suffix+'.part');offset=temporary.stat().st_size if temporary.is_file() else 0
  url='https://huggingface.co/Redstonexs/kagami-24k/resolve/'+REVISION+'/'+relative
  request=urllib.request.Request(url,headers={'Range':'bytes='+str(offset)+'-'} if offset else {})
  print('Downloading '+name+' to '+str(file),flush=True)
  with urllib.request.urlopen(request,timeout=120) as response:
   append=offset>0 and response.status==206
   if not append:offset=0
   with temporary.open('ab' if append else 'wb') as stream:
    last=0.
    while True:
     chunk=response.read(1024*1024)
     if not chunk:break
     stream.write(chunk);offset+=len(chunk)
     if time.monotonic()-last>3:
      print(str(round(offset*100/size))+'%',flush=True);last=time.monotonic()
  if temporary.stat().st_size!=size or digest(temporary)!=sha:
   raise ValueError('File verification failed: '+name+'. Remove the .part file and try again.')
  temporary.replace(file)
 print('Kagami is ready. Restart ComfyUI, then refresh the Workbench page.',flush=True)

if __name__=='__main__':
 try:main()
 except Exception as error:
  print('Setup failed: '+str(error),file=sys.stderr);raise SystemExit(1)
