"""Create a redistributable package using an explicit runtime allowlist."""
import argparse,datetime,hashlib,json,re,shutil,sys,zipfile
from pathlib import Path
from package_tagger_node import package_node
from build_windows_exe import application_version
ROOT=Path(__file__).resolve().parents[2]
VERSION=application_version()
NAME='RABPIT-ComfyUI-Workbench-'+VERSION
APP='RABPIT ComfyUI Workbench'
def digest(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
 return h.hexdigest()
def build(output, windows_runtime=None):
 output=output.resolve();output.mkdir(parents=True,exist_ok=True)
 stage=output/(NAME+'-files')/APP
 if stage.parent.exists():raise RuntimeError('Build destination already exists; choose another output directory.')
 stage.mkdir(parents=True)
 def copy(relative):
  source=ROOT/relative
  if source.is_symlink():raise RuntimeError('Symlink is not a release input: '+relative)
  target=stage/relative;target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,target)
 def tree(relative):
  for p in sorted((ROOT/relative).rglob('*')):
   if p.is_file() and not any(part.startswith('.') or part=='__pycache__' for part in p.relative_to(ROOT/relative).parts) and p.suffix.lower() not in {'.pyc','.pyo','.log','.bak'}:copy(p.relative_to(ROOT).as_posix())
 for f in ['index.html','favicon.ico','help.html','start.bat','start_lan.bat','start.sh']:copy(f)
 if windows_runtime is not None:
  windows_runtime=windows_runtime.resolve()
  if not (windows_runtime/'Tagger.exe').is_file() or not (windows_runtime/'runtime').is_dir():
   raise RuntimeError('Windows runtime must contain Tagger.exe and runtime/.')
  shutil.copy2(windows_runtime/'Tagger.exe',stage/'Tagger.exe')
  shutil.copytree(windows_runtime/'runtime',stage/'runtime')
 for folder in ['system/src','system/styles','system/bridge','system/defaults','assets/icons','assets/se','assets/js']:tree(folder)
 tree('system/comfyui_nodes/WorkbenchTaggers')
 package_node(stage/'system/comfyui_nodes/WorkbenchTaggers.zip')
 copy('system/docs/wd-taggers.md')
 copy('system/docs/third-party-danbooru-taxonomy.md')
 for name in ['tag_dictionary.json','character_dictionary.json','search_dictionary.json','tag_recommendations.json','pose_catalog.json','pose_compatibility.json','wd_tag_taxonomy.json','i2i_kagami_4cat_regex.json']:copy('assets/json/'+name)
 for name in ['tag_img.pak','pose_img.pak']:copy('assets/'+name)
 for folder in ['tag_img','pose_img']:
  for p in (ROOT/'assets'/folder).glob('README.*'):copy(p.relative_to(ROOT).as_posix())
 for f in ['workflow/registry.json','workflow/catalog.js','workflow/browser-bundle.js']:copy(f)
 registry=json.loads((ROOT/'workflow/registry.json').read_text(encoding='utf-8'))
 for entry in registry['packages']:
  relative=Path('workflow')/entry['path'];config=json.loads((ROOT/relative).read_text(encoding='utf-8'));copy(relative.as_posix())
  for key in ['graph','uiGraph']:
   if config.get(key):copy((relative.parent/config[key]).as_posix())
 # Strip example prompts/references and layout contents from shipped workflow data.
 bundle=[]
 for entry in registry['packages']:
  file=stage/'workflow'/entry['path'];config=json.loads(file.read_text(encoding='utf-8'));base=file.parent
  graph_file=base/config['graph'];graph=json.loads(graph_file.read_text(encoding='utf-8'))
  for binding in config.get('bindings',{}).get('positive',[]):
   if binding.get('input') in graph.get(binding['node'],{}).get('inputs',{}):graph[binding['node']]['inputs'][binding['input']]=''
  for node in graph.values():
   if node['class_type']=='CreateBoundingBoxes':
    node['inputs']['editor_state']={'__value__':[]};node['inputs']['last_incoming']={'__value__':[]};node['inputs'].pop('bboxes',None)
   if node['class_type']=='MOSSImageLayoutPrompt':node['inputs']['character_boxes']=''
  graph_file.write_text(json.dumps(graph,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
  ui=json.loads((base/config['uiGraph']).read_text(encoding='utf-8')) if config.get('uiGraph') else None
  if ui:
   for node in ui['nodes']:
    actual=graph.get(str(node['id']))
    if actual and actual['class_type']=='CLIPTextEncode' and isinstance(actual['inputs'].get('text'),str):
     node['widgets_values']=[actual['inputs']['text']];node.setdefault('widgets_values_named',{})['text']=actual['inputs']['text']
   (base/config['uiGraph']).write_text(json.dumps(ui,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
  bundle.append({**config,'enabled':entry.get('enabled',True) and config.get('enabled',True),'graph':graph,'ui':ui})
 (stage/'workflow/browser-bundle.js').write_text('window.TaggerWorkflowBundle='+json.dumps(bundle,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
 for f in ['help/help.html','help/help_server.py','help/start_help.bat','help/start_help.sh']:copy(f)
 defaults=json.loads((ROOT/'help/help_defaults.json').read_text(encoding='utf-8'));defaults['savedAt']=0
 default_text=json.dumps(defaults,ensure_ascii=False,indent=2)+'\n'
 (stage/'help/help_defaults.json').write_text(default_text,encoding='utf-8')
 help_html=(stage/'help/help.html').read_text(encoding='utf-8')
 embedded=json.dumps(defaults,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
 help_html,count=re.subn(r'(<script\b[^>]*id="manualData"[^>]*>)[\s\S]*?(</script>)',lambda m:m[1]+embedded+m[2],help_html,count=1,flags=re.I)
 if count!=1:raise RuntimeError('Unable to reset embedded help content.')
 (stage/'help/help.html').write_text(help_html,encoding='utf-8')
 references=set(re.findall(r'help_assets/[a-zA-Z0-9_.-]+',default_text))
 for relative in references:copy('help/'+relative)
 if re.search(r'data:image/[a-z+]+;base64,',help_html):raise RuntimeError('Unexpected embedded help image.')
 readme='''# RABPIT ComfyUI Workbench VERSION_PLACEHOLDER

개인 데이터를 포함하지 않은 배포본입니다.

## 실행
- Windows: 압축을 모두 푼 뒤 start_lan.bat 실행
- macOS / Linux: 터미널에서 sh start.sh 실행
- Python 3.10 이상을 권장합니다. 로컬 브리지는 Python 표준 라이브러리로 실행합니다.
- Windows에서 Python을 찾지 못하면 제한된 브라우저 모드로 열립니다.
- Pillow는 선택 사항입니다. 설치하지 않으면 라이브러리 썸네일에 원본 이미지를 사용합니다.

## 이미지 태그 분석
태그 분석 창에서 WD EVA02 Large v3 또는 Kagami-24k를 선택합니다.
창 안의 설치 · 다운로드 안내에서 노드 ZIP, 모델 링크, 정확한 파일명과 저장 위치를 확인하세요.
Kagami 노드 ZIP에는 ComfyUI Python 자동 탐색 및 모델 설치용 install.bat가 들어 있습니다.
자세한 안내: system/docs/wd-taggers.md

## ComfyUI 이미지 생성
ComfyUI와 모델 파일은 포함하지 않습니다. ComfyUI를 별도로 실행하고 이 프로그램의
ComfyUI 주소와 output 폴더를 설정하세요. 고급 설정의 '모델 다운로드'에서 선택한
워크플로의 모델 링크와 저장 폴더, 필요한 커스텀 노드를 확인할 수 있습니다.
WD 태그 검출을 사용하려면 ComfyUI 쪽의 WD 태거 노드와 모델을 준비하세요.

## 포함 내용
- 기본 태그·캐릭터·검색 사전, 추천 데이터와 레퍼런스 태그 분류 목록
- 기본 카드 이미지 및 자세 이미지·좌표 PAK, 아이콘, 효과음
- ANIMA / ANIMA REF (SnapRef v3) / MOSS / 인페인트 기본 워크플로
- 좌측 i2i 패널 (비율 고정 · 디노이즈 · Kagami-24k 3종 자동 태그 결합) 및 샘플러 Turbo / turbo lora 토글
- 기본 와일드카드와 기본 도움말

## 사용자 데이터
설정, 템플릿, 커스텀 카드, 레퍼런스 이미지, 라이브러리와 변경 기록은 포함하지 않습니다.
첫 실행 시 user_data/ 및 logs/ 등에 새 데이터가 생성됩니다.
이후 프로그램을 업데이트할 때는 본인이 사용한 user_data/와 logs/를 별도로 백업하세요.
기존 환경에 새 배포본의 초기 데이터를 덮어쓰지 마세요.

## 에셋
assets/tag_img.pak과 assets/pose_img.pak에 기본 이미지와 자세 좌표가 들어 있습니다.
PAK을 사용하는 기능은 start.bat 또는 start.sh로 실행해야 정상적으로 읽을 수 있습니다.

## 배포 구성 확인
PACKAGE_MANIFEST.json에는 배포 파일 목록과 SHA-256이 기록되어 있습니다.
Node.js, Playwright, 개발용 테스트·백업 파일은 사용자 실행에 필요하지 않습니다.
'''
 if windows_runtime is not None:
  readme=readme.replace('- Windows: 압축을 모두 푼 뒤 start_lan.bat 실행','- Windows 64비트: 압축을 모두 푼 뒤 start_lan.bat 실행 (EXE 사용, Python 설치 불필요, 모바일 LAN 접속 지원)')
  readme=readme.replace('- Python 3.10 이상을 권장합니다. 로컬 브리지는 Python 표준 라이브러리로 실행합니다.','- Windows 실행 환경은 runtime/에 포함되어 있습니다. Tagger.exe와 runtime/을 함께 보관하세요.\n- macOS / Linux에서 start.sh로 실행하려면 Python 3.10 이상이 필요합니다.')
  readme=readme.replace('- Windows에서 Python을 찾지 못하면 제한된 브라우저 모드로 열립니다.','- Windows에서는 포함된 EXE가 로컬 브리지를 실행하므로 PAK, 파일 저장, ComfyUI 연결을 사용할 수 있습니다.')
  readme=readme.replace('- Pillow는 선택 사항입니다. 설치하지 않으면 라이브러리 썸네일에 원본 이미지를 사용합니다.','- Windows 배포본에는 Pillow 썸네일 처리와 파일 선택 창도 포함됩니다.')
 (stage/'README.md').write_text(readme.replace('VERSION_PLACEHOLDER',VERSION),encoding='utf-8')
 blocked={'user_data','logs','tests','__pycache__','.git','.codex','.agents','tag_img1','pose_img1'}
 rows=[]
 for p in sorted(stage.rglob('*')):
  if not p.is_file():continue
  relative=p.relative_to(stage).as_posix()
  if any(part in blocked or part.startswith('backup-') for part in p.relative_to(stage).parts):raise RuntimeError('Forbidden release path: '+relative)
  if p.suffix.lower() in {'.json','.js','.py','.html','.css','.md','.txt','.bat','.sh'}:
   text=p.read_text(encoding='utf-8-sig',errors='replace')
   if re.search(r'[A-Za-z]:[\\/](?:Users|Documents and Settings)[\\/]',text,re.I):raise RuntimeError('Personal absolute path: '+relative)
  rows.append({'path':relative,'bytes':p.stat().st_size,'sha256':digest(p)})
 manifest={'application':APP,'version':VERSION,'date':datetime.date.today().isoformat(),'files':rows,'excluded':['user_data','logs','custom help data/screenshots/embedded edits','backup copies','development tests/tools','loose duplicate assets','model weights']}
 (stage/'PACKAGE_MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
 archive=output/(NAME+'.zip')
 if archive.exists():raise RuntimeError('Archive already exists.')
 print(json.dumps({'stage':'copy complete','files':len(rows)+1,'bytes':sum(r['bytes'] for r in rows)}),flush=True)
 with zipfile.ZipFile(archive,'w',allowZip64=True) as z:
  for p in sorted(stage.rglob('*')):
   if p.is_file():
    compression=zipfile.ZIP_STORED if p.suffix.lower() in {'.pak','.png','.jpg','.webp','.ogg','.ico'} else zipfile.ZIP_DEFLATED
    z.write(p,APP+'/'+p.relative_to(stage).as_posix(),compress_type=compression,compresslevel=6)
 checksum=digest(archive)
 (output/(archive.name+'.sha256')).write_text(checksum+'  '+archive.name+'\n',encoding='ascii')
 print(json.dumps({'archive':str(archive),'bytes':archive.stat().st_size,'sha256':checksum,'files':len(rows)+1},ensure_ascii=False),flush=True)
 return archive
if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--output',type=Path,default=ROOT/'dist')
 parser.add_argument('--windows-runtime',type=Path,help='PyInstaller output folder containing Tagger.exe and runtime/')
 args=parser.parse_args();build(args.output,args.windows_runtime)
