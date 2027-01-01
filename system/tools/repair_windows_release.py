import hashlib,json,shutil,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'dist/windows-standalone'
APP='RABPIT ComfyUI Workbench'
stage=BASE/'RABPIT-ComfyUI-Workbench-2026-11-23-files'/APP
built=ROOT/'build/windows-exe/output/Tagger'
manifest_path=stage/'PACKAGE_MANIFEST.json'
manifest=json.loads(manifest_path.read_text(encoding='utf-8'))
previous={row['path']:row['sha256'] for row in manifest['files']}
shutil.copy2(built/'Tagger.exe',stage/'Tagger.exe')
for source in (built/'runtime').rglob('*'):
 if source.is_file():
  target=stage/source.relative_to(built)
  if target.is_file() and source.read_bytes()==target.read_bytes():continue
  target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,target)
shutil.copy2(ROOT/'system/bridge/tagger_bridge.py',stage/'system/bridge/tagger_bridge.py')
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
rows=[]
paths=set(previous)
paths.update(p.relative_to(built).as_posix() for p in (built/'runtime').rglob('*') if p.is_file())
for relative in sorted(paths):
 p=stage/relative
 if p.is_file() and p!=manifest_path:
  assert relative.split('/')[0] not in {'user_data','logs'}
  rows.append({'path':relative,'bytes':p.stat().st_size,'sha256':sha(p)})
manifest['files']=rows
manifest['fix']='Include SSL initialization CA data required by the bundled Python runtime.'
manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
changed=[row['path'] for row in rows if previous.get(row['path'])!=row['sha256']]+['PACKAGE_MANIFEST.json']
patch=BASE/'Tagger-ComfyUI-fix.zip'
with zipfile.ZipFile(patch,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
 for relative in changed:z.write(stage/relative,relative)
archive=BASE/'RABPIT-ComfyUI-Workbench-2026-11-23.zip'
temporary=BASE/'standalone-fixed.tmp.zip'
with zipfile.ZipFile(temporary,'w',allowZip64=True) as z:
 for row in rows+[{'path':'PACKAGE_MANIFEST.json'}]:
  p=stage/row['path']
  compression=zipfile.ZIP_STORED if p.suffix.lower() in {'.pak','.png','.jpg','.webp','.ogg','.ico'} else zipfile.ZIP_DEFLATED
  z.write(p,APP+'/'+row['path'],compress_type=compression,compresslevel=6)
temporary.replace(archive)
(BASE/(archive.name+'.sha256')).write_text(sha(archive)+'  '+archive.name+'\n',encoding='ascii')
print(json.dumps({'changed':changed,'patch':str(patch),'patch_bytes':patch.stat().st_size,'archive':str(archive)},ensure_ascii=False),flush=True)
