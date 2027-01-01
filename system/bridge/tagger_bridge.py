#!/usr/bin/env python3
"""Local bridge/server for image_tagger.

- Serves the tagging HTML and its local assets.
- Exposes GET  /api/bridge/status for feature detection.
- Exposes POST /api/comfy/run to forward a workflow to ComfyUI /prompt.
- Exposes POST /api/comfy/cancel to delete a queued prompt or interrupt it if running.
- Exposes GET  /api/comfy/result to poll ComfyUI /history and normalize image outputs.
- Exposes GET  /api/comfy/preview/events for bounded live latent previews.
- Exposes GET  /api/comfy/image to serve configured local ComfyUI output/temp files without ComfyUI.

Uses only the Python standard library.
"""

from __future__ import annotations

import base64
import struct
import uuid
import argparse
import importlib.util
import json
import mimetypes
import subprocess
import socket
from collections import OrderedDict
from functools import lru_cache
from zipfile import BadZipFile, ZIP_STORED, ZipFile
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

APP_VERSION = '1.1.1'
APP_TITLE = 'RABPIT ComfyUI Workbench ' + APP_VERSION

UPSCALE_MODELS_DIRECTORY = Path.home() / 'ComfyUI' / 'ComfyUI_windows_portable' / 'ComfyUI' / 'models' / 'upscale_models'

def _local_upscale_models(directory=None):
    directory = Path(directory) if directory is not None else UPSCALE_MODELS_DIRECTORY
    extensions = {'.safetensors', '.pth', '.pt', '.ckpt', '.bin', '.sft'}
    if not directory.is_dir():
        return []
    return sorted({p.relative_to(directory).as_posix() for p in directory.rglob('*')
                   if p.is_file() and p.suffix.lower() in extensions}, key=str.casefold)


_HELP_MODULE = None


def _help_route(handler):
    global _HELP_MODULE
    if not urllib.parse.urlsplit(handler.path).path.startswith('/help/api/'):
        return False
    root = handler.server.project_root / 'help'
    if _HELP_MODULE is None:
        import importlib.util
        spec = importlib.util.spec_from_file_location('tagger_independent_help', root / 'help_server.py')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        _HELP_MODULE = module
    return _HELP_MODULE.route(handler, root, '/help')



_CARD_MODULE = None

def _card_route(handler, write=False):
    global _CARD_MODULE
    if urllib.parse.urlsplit(handler.path).path != '/api/cards':
        return False
    if _CARD_MODULE is None:
        spec = importlib.util.spec_from_file_location('tagger_card_store', Path(__file__).with_name('card_store.py'))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        _CARD_MODULE = module
    return _CARD_MODULE.route(handler, write)

MAX_REQUEST_BYTES = 16 * 1024 * 1024
MAX_COMFY_REQUEST_BYTES = 128 * 1024 * 1024
MAX_INPAINT_PIXELS = 16_000_000

_COMFY_UPLOAD_LOCK = threading.Lock()
_COMFY_UPLOAD_CACHE = {}
_SNAPREF_MODE_LOCK = threading.Lock()
_SNAPREF_MODE_CACHE = {}
_I2I_REGEX_LOCK = threading.Lock()
_I2I_REGEX_CACHE = {"mtime": None, "data": None}
_KAGAMI_DEFAULTS_LOCK = threading.Lock()
_KAGAMI_DEFAULTS_CACHE = {}


def _upload_comfy_png_bytes(base_url, data, name, *, subfolder="tagger_inpaint", use_cache=True):
    if len(data) < 24 or data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("올바른 PNG 파일이 아닙니다.")
    width, height = struct.unpack(">II", data[16:24])
    if not (1 <= width <= 8192 and 1 <= height <= 8192 and width * height <= MAX_INPAINT_PIXELS):
        raise ValueError("인페인트 작업 이미지 크기를 확인하세요.")
    digest = hashlib.sha256(data).hexdigest() if use_cache else None
    cache_key = (base_url, subfolder, digest) if digest else None
    if cache_key:
        with _COMFY_UPLOAD_LOCK:
            cached = _COMFY_UPLOAD_CACHE.get(cache_key)
            if cached:
                return cached
    upload_name = (digest[:24] + ".png") if digest else name
    overwrite = "true" if digest else "false"
    boundary = "TaggerInpaint" + uuid.uuid4().hex
    parts = []
    for key, value in [("type", "input"), ("subfolder", subfolder), ("overwrite", overwrite)]:
        parts.append(("--"+boundary+"\r\nContent-Disposition: form-data; name=\""+key+"\"\r\n\r\n"+value+"\r\n").encode())
    parts.append(("--"+boundary+'\r\nContent-Disposition: form-data; name="image"; filename="'+upload_name+'"\r\nContent-Type: image/png\r\n\r\n').encode()+data+b"\r\n")
    parts.append(("--"+boundary+"--\r\n").encode())
    request = urllib.request.Request(base_url+"/upload/image", data=b"".join(parts), headers={"Content-Type": "multipart/form-data; boundary="+boundary}, method="POST")
    with _open_url(request, timeout=60) as response:
        result = json.loads(response.read())
    if not isinstance(result, dict) or not result.get("name"):
        raise ValueError("ComfyUI 업로드 응답에 파일명이 없습니다.")
    uploaded = str(result.get("subfolder") or "").strip("/")+"/"+result["name"] if result.get("subfolder") else result["name"]
    if cache_key:
        with _COMFY_UPLOAD_LOCK:
            if len(_COMFY_UPLOAD_CACHE) >= 256:
                _COMFY_UPLOAD_CACHE.pop(next(iter(_COMFY_UPLOAD_CACHE)))
            _COMFY_UPLOAD_CACHE[cache_key] = uploaded
    return uploaded


def _upload_inpaint_png(base_url, data_url, name, *, subfolder="tagger_inpaint"):
    if not isinstance(data_url, str) or not data_url.startswith("data:image/png;base64,"):
        raise ValueError("PNG 이미지가 필요합니다.")
    try:
        data = base64.b64decode(data_url.split(",", 1)[1], validate=True)
    except Exception as exc:
        raise ValueError("PNG 인코딩이 올바르지 않습니다.") from exc
    return _upload_comfy_png_bytes(base_url, data, name, subfolder=subfolder, use_cache=True)


SETTINGS_FILENAME = "user_data/settings.json"
CUSTOM_PRESETS_RELATIVE = Path("user_data") / "presets.json"
TAG_LOG_RELATIVE = Path("logs") / "tag_change_logs.json"
SUPPORTED_WORK_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".txt", ".json"}


def _replace_after_sharing_violation(source, target):
    # Windows may briefly deny replacement while a reader holds the destination.
    delays = (0.04, 0.08, 0.16, 0.32)
    for attempt in range(len(delays) + 1):
        try:
            os.replace(source, target)
            return
        except OSError as exc:
            if getattr(exc, 'winerror', None) not in (32, 33) or attempt == len(delays):
                raise
            time.sleep(delays[attempt])


def _atomic_write_text(path: Path, text: str) -> None:
    import tempfile
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=path.name+'.', suffix='.tmp', dir=path.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as stream:
            stream.write(text); stream.flush(); os.fsync(stream.fileno())
        _replace_after_sharing_violation(name, path)
    finally:
        try: os.unlink(name)
        except FileNotFoundError: pass


_PERSISTED_FIELD_ALIASES = {
    'extendedDictionaryMode377': 'extendedDictionaryMode',
    'tagDeleteMode377': 'tagDeleteMode',
    'followGeneration389': 'followGeneration',
    'comfyImageRoots374': 'comfyImageRoots',
    'comfyImageRootsMetadata': 'comfyImageRoots',
    'librarySort399': 'librarySort',
    'generationTiming375': 'generationTiming',
    'customTagTranslations385': 'customTagTranslations',
    'loraSlots366': 'loraSlots', 'loraRoot367': 'loraRoot',
    'workflowProfiles364': 'workflowProfiles',
    'uiVersion365': 'uiVersion', 'defaultNegative414': 'defaultNegative',
    'imageInfo374': 'imageInfoMetadata', 'fileIdentity391': 'fileIdentity',
    'localPath391': 'localPath', 'generation374': 'generationMetadata',
    'loras366': 'loras',
    'library400': 'libraryIndex', 'epoch400': 'epoch',
    'revision400': 'revisionIndex',
    'libraryIndex400Initialized': 'libraryIndexInitialized',
    'template_instances397': 'template_instances',
    'retired_documents397': 'retired_documents',
    'source397': 'sourceRegistry', 'libraryKey397': 'libraryKeyRegistry',
    'favorite397': 'favoriteRegistry', 'trash397': 'trashRegistry',
    'deleted397': 'deletedRegistry', 'record399': 'recordLibrary',
    'metadataOnly404': 'metadataOnly', 'deletedAt404': 'deletedAt',
    'trashRoot407': 'trashRoot', 'fileWarnings407': 'fileWarnings',
    'childKeys404': 'childKeys', 'pending407': 'pendingTrashPanel',
    'pendingTrash415': 'pendingTrash',
    'trashBeforeMetadata415': 'trashBeforeMetadata',
    'trashKey397': 'trashKeyRegistry', 'fileStatus399': 'fileStatus',
}
_PERSISTED_PROTECTED_FIELDS = {'graph', 'ui', 'inputs', 'widgets_values', 'widgets_values_named',
             'customTagTranslations', 'customTagTranslations385',
             'tagWeights', 'checked', 'free', 'radio'}


def _restore_persisted_fields(value):
    """Read established data fields after internal symbols were renamed.

    Copy explicit aliases only; current values win and original fields survive.
    Never rewrite model names, arbitrary text, node inputs or user tag keys.
    """
    if isinstance(value, list):
        return [_restore_persisted_fields(item) for item in value]
    if not isinstance(value, dict):
        return value
    result = {key: item if key in _PERSISTED_PROTECTED_FIELDS else _restore_persisted_fields(item)
              for key, item in value.items()}
    for old in list(result):
        current = _PERSISTED_FIELD_ALIASES.get(old)
        if current and current not in result:
            result[current] = result[old]
    return result


def _load_json_file(path: Path, default):
    try:
        if not path.is_file():
            return default
        return _restore_persisted_fields(json.loads(path.read_text(encoding="utf-8")))
    except Exception:
        return default


def _save_json_file(path: Path, value) -> None:
    _atomic_write_text(path, json.dumps(value, ensure_ascii=False, indent=2))


def _settings_path(root: Path) -> Path:
    return root / SETTINGS_FILENAME


def _read_storage(root: Path):
    state = _load_json_file(_settings_path(root), {})
    if not isinstance(state, dict):
        raise ValueError('설정 JSON은 객체여야 합니다.')
    files = {'last_working_directory': '', 'last_image_path': ''}
    files.update(state.get('files', {}))
    if not files.get('last_working_directory'):
        folder = root / 'user_data' / 'templates'
        folder.mkdir(parents=True, exist_ok=True)
        files['last_working_directory'] = str(folder)
    return state.get('settings', {}), files


def _write_storage(root: Path, *, settings=None, file_updates=None):
    state = _load_json_file(_settings_path(root), {})
    if settings is not None:
        state['settings'] = settings
    if file_updates:
        state.setdefault('files', {}).update(file_updates)
    _save_json_file(_settings_path(root), state)



# Reference uploads are immutable assets, separate from inpaint masks and library IDs.

@lru_cache(maxsize=32)
def _translate_main_text(text):
    if not isinstance(text,str) or not text.strip() or len(text)>5000:
        raise ValueError('번역할 문장을 1~5000자 이내로 입력하세요.')
    chunks=[];remaining=text.strip()
    while remaining:
        end=min(800,len(remaining))
        if end<len(remaining):
            boundary=max(remaining.rfind('\n',0,end),remaining.rfind(' ',0,end))
            if boundary>400:end=boundary
        chunks.append(remaining[:end]);remaining=remaining[end:].lstrip()
    translated=[];deadline=time.monotonic()+20
    for chunk in chunks:
        if time.monotonic()>=deadline:raise TimeoutError('translation deadline')
        query=urllib.parse.urlencode({'client':'gtx','sl':'auto','tl':'en','dt':'t','q':chunk})
        request=urllib.request.Request('https://translate.googleapis.com/translate_a/single?'+query,headers={'User-Agent':'Mozilla/5.0'})
        with urllib.request.urlopen(request,timeout=max(.5,min(6,deadline-time.monotonic()))) as response:
            result=json.loads(response.read(1024*1024).decode('utf-8'))
        if not isinstance(result,list) or not result or not isinstance(result[0],list):raise ValueError('번역 응답 형식이 변경되었습니다.')
        value=''.join(part[0] for part in result[0] if isinstance(part,list) and part and isinstance(part[0],str))
        if not value.strip():raise ValueError('번역 결과가 비어 있습니다.')
        translated.append(value)
    return '\n'.join(translated)


def _translation_route(handler,path):
    if path!='/api/translate':return False
    try:
        req=handler._read_json()
        if not isinstance(req,dict):raise ValueError('invalid translation request')
        text=req.get('text')
        if not isinstance(text,str) or not text.strip() or len(text)>5000:raise ValueError('번역할 문장을 1~5000자 이내로 입력하세요.')
        handler._send_json(HTTPStatus.OK,{'ok':True,'text':_translate_main_text(text),'provider':'Google Translate web'})
    except (OSError,ValueError,TimeoutError) as exc:
        handler._send_json(HTTPStatus.BAD_GATEWAY,{'ok':False,'error':'자동 번역에 연결하지 못했습니다. Google 웹 번역을 열어 결과를 영어 입력란에 붙여넣어 주세요.'})
    return True


def _reference_path(root,token):
    if not isinstance(token,str) or len(token)!=64 or any(c not in '0123456789abcdef' for c in token):
        raise ValueError('레퍼런스 이미지 식별자를 확인하세요.')
    p=Path(root)/'user_data/reference_images'/(token+'.png')
    if not p.is_file():raise FileNotFoundError('레퍼런스 이미지를 다시 선택하세요.')
    return p


def _reference_route(handler,path,post=False):
    if path not in ('/api/reference/upload','/api/reference/image'):return False
    try:
        if post and path=='/api/reference/upload':
            req=handler._read_json(MAX_COMFY_REQUEST_BYTES);value=req.get('image')
            if not isinstance(value,str) or not value.startswith('data:image/png;base64,'):raise ValueError('PNG 레퍼런스 이미지를 선택하세요.')
            raw=base64.b64decode(value.split(',',1)[1],validate=True)
            if len(raw)<24 or len(raw)>32*1024*1024 or raw[:8]!=b'\x89PNG\r\n\x1a\n':raise ValueError('레퍼런스 이미지 크기 또는 형식을 확인하세요.')
            width,height=struct.unpack('>II',raw[16:24])
            if not (1<=width<=8192 and 1<=height<=8192 and width*height<=MAX_INPAINT_PIXELS):raise ValueError('레퍼런스 해상도를 확인하세요.')
            token=hashlib.sha256(raw).hexdigest();folder=handler.server.project_root/'user_data/reference_images';folder.mkdir(parents=True,exist_ok=True);target=folder/(token+'.png')
            if not target.exists():
                temp=folder/(token+'.'+uuid.uuid4().hex+'.tmp');temp.write_bytes(raw);temp.replace(target)
            handler._send_json(HTTPStatus.OK,{'ok':True,'reference':{'token':token,'name':str(req.get('name') or 'reference.png')[:256],'url':'/api/reference/image?token='+token,'width':width,'height':height}})
        elif not post and path=='/api/reference/image':
            q=urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query)
            handler._send_local_file(_reference_path(handler.server.project_root,q.get('token',[''])[0]),cache_control='private, max-age=31536000, immutable')
        else:raise ValueError('지원하지 않는 레퍼런스 요청입니다.')
    except FileNotFoundError as exc:handler._send_json(HTTPStatus.NOT_FOUND,{'ok':False,'error':str(exc)})
    except (ValueError,TypeError,OSError) as exc:handler._send_json(HTTPStatus.BAD_REQUEST,{'ok':False,'error':str(exc)})
    return True


def _apply_reference_assets(server,req,workflow,base_url):
    assets=req.get('reference_assets')
    if assets is None:return
    if not isinstance(assets,dict):raise ValueError('레퍼런스 입력을 확인하세요.')
    node=workflow.get(str(assets.get('adapter_node')), {})
    if node.get('class_type')!='SnapRefSimple':
        raise ValueError('SnapRefSimple 노드를 확인하세요.')
    inputs=node['inputs']
    if inputs.get('two_characters') and not assets.get('token_2'):
        raise ValueError('투 캐릭터 모드에는 2번 이미지가 필요합니다.')
    sources=[_reference_path(server.project_root,assets.get('token'))]
    if assets.get('token_2'):
        sources.append(_reference_path(server.project_root,assets['token_2']))
    # Resolve display spelling against the installed node's enum (cached per base_url).
    if inputs.get('mode') in ('Character & Style','Mix'):
        now=time.monotonic()
        with _SNAPREF_MODE_LOCK:
            cached=_SNAPREF_MODE_CACHE.get(base_url)
        if cached and now-cached[0]<300:
            choices=cached[1]
        else:
            spec=_comfy_json(base_url+'/object_info/SnapRefSimple').get('SnapRefSimple',{}).get('input',{})
            choices={**spec.get('optional',{}),**spec.get('required',{})}.get('mode',[[]])[0]
            with _SNAPREF_MODE_LOCK:
                _SNAPREF_MODE_CACHE[base_url]=(now,choices if isinstance(choices,list) else [])
        if isinstance(choices,list) and choices:
            key='mix' if inputs['mode']=='Mix' else 'characterstyle'
            for choice in choices:
                if re.sub('[^a-z]','',choice.lower()).replace('and','')==key:
                    inputs['mode']=choice
                    break
    inputs['reference_2']='none'
    for key,source in zip(('reference','reference_2'),sources):
        inputs[key]=_upload_comfy_png_bytes(base_url,source.read_bytes(),source.name,subfolder='tagger_reference',use_cache=True)


def _apply_i2i_assets(server,req,workflow,base_url):
    assets=req.get('i2i_assets')
    if assets is None:return
    if not isinstance(assets,dict):raise ValueError('i2i 입력을 확인하세요.')
    node=workflow.get(str(assets.get('image_node')),{})
    if node.get('class_type')!='LoadImage':
        raise ValueError('i2i LoadImage 노드를 확인하세요.')
    source=_reference_path(server.project_root,assets.get('token'))
    node['inputs']['image']=_upload_comfy_png_bytes(base_url,source.read_bytes(),source.name,subfolder='tagger_i2i',use_cache=True)


def _load_i2i_regex_spec(project_root: Path):
    spec_path=project_root/'assets'/'json'/'i2i_kagami_4cat_regex.json'
    if not spec_path.is_file():return None
    mtime=spec_path.stat().st_mtime_ns
    with _I2I_REGEX_LOCK:
        if _I2I_REGEX_CACHE['mtime']==mtime and _I2I_REGEX_CACHE['data'] is not None:
            return _I2I_REGEX_CACHE['data']
        data=json.loads(spec_path.read_text(encoding='utf-8'))
        _I2I_REGEX_CACHE['mtime']=mtime
        _I2I_REGEX_CACHE['data']=data
        return data


def _kagami_node_defaults(base_url: str):
    now=time.monotonic()
    with _KAGAMI_DEFAULTS_LOCK:
        cached=_KAGAMI_DEFAULTS_CACHE.get(base_url)
    if cached and now-cached[0]<300:
        return cached[1]
    info=_comfy_json(base_url+'/object_info/WorkbenchKagami24kTagger').get('WorkbenchKagami24kTagger',{})
    inp=info.get('input',{})
    fields=inp.get('required',{})
    opt=inp.get('optional',{})
    defaults={key:val[1].get('default','') for key,val in fields.items() if isinstance(val,list) and len(val)>1 and isinstance(val[1],dict)}
    defaults['__has_include_scores__']='include_scores' in opt or 'include_scores' in fields
    with _KAGAMI_DEFAULTS_LOCK:
        _KAGAMI_DEFAULTS_CACHE[base_url]=(now,defaults)
    return defaults


def _expand_i2i_regex_nodes(server,workflow,base_url=''):
    prefix='__TAGGER_I2I_GROUPS__:'
    spec=None
    kagami_defaults=None
    for node in workflow.values():
        if not isinstance(node,dict):continue
        ctype=node.get('class_type')
        inputs=node.get('inputs')
        if not isinstance(inputs,dict):continue
        if ctype=='WorkbenchKagami24kTagger' and base_url:
            if kagami_defaults is None:
                kagami_defaults=_kagami_node_defaults(base_url)
            if not inputs.get('model_path') and kagami_defaults.get('model_path'):
                inputs['model_path']=kagami_defaults['model_path']
            if not inputs.get('tags_path') and kagami_defaults.get('tags_path'):
                inputs['tags_path']=kagami_defaults['tags_path']
            if kagami_defaults.get('__has_include_scores__'):
                inputs.setdefault('include_scores',False)
            continue
        if ctype!='RegexExtract':continue
        pat=inputs.get('regex_pattern')
        if not isinstance(pat,str) or not pat.startswith(prefix):continue
        if spec is None:
            spec=_load_i2i_regex_spec(server.project_root)
        if not isinstance(spec,dict):
            raise ValueError('i2i 정규식 설정 파일을 찾을 수 없습니다.')
        keys=[k.strip() for k in pat[len(prefix):].split(',') if k.strip()]
        groups=spec.get('groups') if isinstance(spec.get('groups'),dict) else {}
        parts=[groups[k] for k in keys if k in groups and groups[k]]
        if not parts:
            raise ValueError('선택된 i2i 태그 분류가 없습니다.')
        inputs['regex_pattern']=r'(?:^|,\s*)('+'|'.join(parts)+r')(?=,|$)'


def _slim_comfy_history(data,prompt_id):
    if not isinstance(data,dict):return data
    entry=data.get(prompt_id)
    if not isinstance(entry,dict):return data
    outputs=entry.get('outputs')
    if isinstance(outputs,dict):
        for out in outputs.values():
            if isinstance(out,dict) and 'tag_scores' in out:
                out.pop('tag_scores',None)
    prompt=entry.get('prompt')
    if isinstance(prompt,list) and len(prompt)>=3 and isinstance(prompt[2],dict):
        for node in prompt[2].values():
            if isinstance(node,dict) and isinstance(node.get('inputs'),dict):
                pat=node['inputs'].get('regex_pattern')
                if isinstance(pat,str) and len(pat)>4096:
                    node['inputs']['regex_pattern']='[omitted:' + str(len(pat)) + ' chars]'
    return data


def _user_store_paths(root):
    folder = root / 'user_data'
    return {
        'tagger.wildcards.templates': folder / 'wildcards' / 'templates.json',
        'tagger.wildcards.folders': folder / 'wildcards' / 'folders.json',
        'tagger.wildcards.blocks': folder / 'wildcards' / 'blocks.json',
        'tagger.wildcards.blocks.inpaint': folder / 'wildcards' / 'inpaint_blocks.json',
        'record:generation-history': root / 'logs' / 'generation_history.json',
        'tagger.workflow': folder / 'workflows.json',
        'tagger.workflow-inputs': folder / 'workflow_inputs.json',
        'tagger.i2i': folder / 'i2i.json',
        'tagger.inpaint': folder / 'inpaint.json',
        'tagger.tag-order': folder / 'tag_order.json',
        'tagger.dependencies': folder / 'dependencies.json',
        'tagger.lora': folder / 'lora.json',
        'tagger.help.manual': folder / 'help_manual.json',
    }


def _read_user_store(root):
    runtime = _load_json_file(root / 'user_data' / 'runtime.json', {})
    if not isinstance(runtime, dict):
        raise ValueError('runtime.json 형식이 올바르지 않습니다.')
    result = {str(key): (json.dumps(item['value'], ensure_ascii=False) if item['encoding']=='json' else item['value']) for key,item in runtime.get('entries', {}).items()}
    for key, path in _user_store_paths(root).items():
        if path.exists():
            result[key] = json.dumps(_load_json_file(path, None), ensure_ascii=False)
    for old, current in {
        'tagger.splitTrial.workflow364.v1': 'tagger.workflow',
        'tagger.splitTrial.loras366': 'tagger.lora',
    }.items():
        if old in result and current not in result:
            result[current] = result[old]
    return result


def _save_user_store(root, changes):
    runtime_path = root / 'user_data' / 'runtime.json'
    runtime = _load_json_file(runtime_path, {})
    paths = _user_store_paths(root)
    for key, raw in changes.items():
        if not isinstance(key, str) or len(key)>256:
            raise ValueError('저장 키를 확인하세요.')
        try:
            value = json.loads(raw) if isinstance(raw, str) else raw
            encoding = 'json'
        except (ValueError,TypeError):
            value = str(raw)
            encoding = 'text'
        if key in paths:
            if (key.startswith('tagger.wildcards.') or key=='record:generation-history') and not isinstance(value,list):
                raise ValueError('와일드카드 데이터는 JSON 배열이어야 합니다.')
            _save_json_file(paths[key], value)
        else:
            runtime.setdefault('entries', {})[key] = {'encoding': encoding, 'value': value}
    _save_json_file(runtime_path, runtime)


def _safe_relative_work_path(server, relative: str) -> Path:
    workdir = getattr(server, "current_workdir", None)
    if not isinstance(workdir, Path):
        raise ValueError("현재 작업 폴더가 설정되어 있지 않습니다.")
    workdir = workdir.resolve()
    raw = str(relative or "").replace("\\", "/").lstrip("/")
    candidate = (workdir / raw).resolve()
    try:
        candidate.relative_to(workdir)
    except ValueError as exc:
        raise ValueError("작업 폴더 밖의 경로는 사용할 수 없습니다.") from exc
    return candidate


def _scan_workdir(workdir: Path):
    rows = []
    def candidates():
        for folder, dirs, names in os.walk(workdir, followlinks=False):
            dirs[:] = [d for d in dirs if d.lower() not in {'log', 'logs', '.tagger-cache', '_delete-image', '_favorites-image'} and not d.startswith('.tagger-delete-')]
            for name in names:
                yield Path(folder) / name
    for path in candidates():
        if path.suffix.lower() not in SUPPORTED_WORK_EXTENSIONS or not path.is_file():
            continue
        try:
            stat = path.stat()
        except OSError:
            continue
        if path.name.lower().endswith('_mask.png'):
            continue
        rel = path.relative_to(workdir).as_posix()
        if any(part.lower() in {"log", "logs", ".tagger-cache"} or part.startswith(".tagger-delete-") for part in Path(rel).parts[:-1]):
            continue
        rows.append({
            "path": rel,
            "name": path.name,
            "size": int(stat.st_size),
            "mtime_ms": int(stat.st_mtime * 1000),
            "type": mimetypes.guess_type(path.name)[0] or "application/octet-stream",
        })
    rows.sort(key=lambda item: item["path"].lower())
    return rows


# Template files and durable per-template journals.
IMAGE_EXTENSIONS_ = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'}


def _template_root(server, directory=''):
    current = getattr(server, 'current_workdir', None)
    allowed = getattr(server, 'template_allowed_roots', set())
    if isinstance(current, Path):
        allowed.add(str(current.resolve()))
    server.template_allowed_roots = allowed
    root = Path(directory).expanduser().resolve() if directory else current
    if not isinstance(root, Path) or str(root.resolve()) not in allowed:
        raise ValueError('먼저 작업 폴더를 열어 주세요.')
    return root.resolve()


def _inside(root, relative):
    raw = str(relative or '').replace('\\', '/')
    if not raw or raw.startswith('/') or ':' in raw or any(part in ('..', '') for part in raw.split('/')):
        raise ValueError('잘못된 파일 경로입니다.')
    target = (root / raw).resolve()
    if not target.is_relative_to(root.resolve()):
        raise ValueError('작업 폴더 밖의 경로는 사용할 수 없습니다.')
    return target


def _read_journal(path):
    if not path.exists():
        return {}
    try:
        data = _restore_persisted_fields(json.loads(path.read_text(encoding='utf-8')))
    except (ValueError, OSError) as exc:
        raise ValueError('로그를 읽을 수 없어 덮어쓰기를 중단했습니다: ' + path.name) from exc
    if not isinstance(data, dict):
        raise ValueError('잘못된 로그 형식입니다: ' + path.name)
    return data


def _template_name(name):
    name = str(name or '').strip()
    if not name or len(name) > 150 or any(c in name for c in '/\\:*?"<>|') or any(ord(c) < 32 for c in name) or name.endswith(('.', ' ')) or name in ('.', '..'):
        raise ValueError('경로와 특수문자 없이 새 이름을 입력하세요.')
    if name.split('.')[0].upper() in {'CON', 'PRN', 'AUX', 'NUL', *(f'COM{i}' for i in range(1,10)), *(f'LPT{i}' for i in range(1,10))}:
        raise ValueError('예약된 파일 이름입니다.')
    return name


def _template_action(server, req):
    if req.get('action') == 'delete':
        return _library(server).template_action(_template_root(server, req.get('directory', '')), dict(req, children=req.get('children', 'preserve')))
    root = _template_root(server, req.get('directory', ''))
    relative = str(req.get('template_path') or '')
    source = _inside(root, relative)
    if not source.is_file() or not (source.suffix.lower() in IMAGE_EXTENSIONS_ or source.name.lower().endswith('.prompt.txt')):
        raise ValueError('템플릿 파일을 찾을 수 없습니다.')
    action = req.get('action')
    document = source.name.lower().endswith('.prompt.txt')
    companions = [] if document else list(dict.fromkeys(p for p in [source.with_name(source.stem + '_tag.txt'), source.with_suffix('.txt'), *sorted(source.parent.glob(source.stem + '_tag_[0-9]*.txt'))] if p.is_file()))
    if action not in ('duplicate', 'rename'):
        raise ValueError('지원하지 않는 템플릿 작업입니다.')
    name = _template_name(req.get('name'))
    ext = '.prompt.txt' if document else source.suffix
    if name.lower().endswith(ext.lower()):
        name = name[:-len(ext)]
    name = _template_name(name)
    target = source.with_name(name + ext)
    pairs = [(source, target)]
    for companion in companions:
        suffix = companion.name[len(source.stem):]
        pairs.append((companion, source.with_name(name + suffix)))
    if not companions and not document:
        pairs.append((None, source.with_name(name + '_tag.txt')))
    for _, dst in pairs:
        if dst.exists():
            raise ValueError('같은 이름의 파일이 이미 있습니다: ' + dst.name)
    new_relative = target.relative_to(root).as_posix()
    import shutil
    completed = []
    try:
        for src, dst in pairs:
            dst.parent.mkdir(parents=True, exist_ok=True)
            if src is None:
                dst.write_text('', encoding='utf-8')
            elif action == 'duplicate':
                # Exclusive creation prevents an existing file being overwritten.
                with dst.open('xb') as out, src.open('rb') as stream:
                    shutil.copyfileobj(stream, out)
            else:
                src.rename(dst)
            completed.append((src, dst))
    except Exception:
        for src, dst in reversed(completed):
            if action == 'rename' and src is not None and dst.exists():
                dst.rename(src)
            elif dst.exists():
                dst.unlink()
        raise
    return {'ok': True, 'path': new_relative, 'files': _scan_workdir(root)}


_file_dialog_lock = threading.Lock()


def _native_file_dialog(kind, title, initial=''):
    if not _file_dialog_lock.acquire(blocking=False):
        raise ValueError('파일 선택 창이 이미 열려 있습니다.')
    try:
        request = json.dumps({'kind': kind, 'title': title, 'initial': initial})
        command = ([sys.executable, '--file-dialog', request] if getattr(sys, 'frozen', False)
                   else [sys.executable, str(Path(__file__).with_name('file_dialog.py')), request])
        result = subprocess.run(
            command,
            capture_output=True, timeout=300, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        if result.returncode:
            raise ValueError('파일 선택 창을 열 수 없습니다. ' + result.stderr.decode(errors='replace').strip().split('\n')[-1])
        return json.loads(result.stdout)
    except subprocess.TimeoutExpired as exc:
        raise ValueError('파일 선택 시간이 초과되었습니다. 다시 열어 주세요.') from exc
    finally:
        _file_dialog_lock.release()


def _choose_work_directory(initial: str = "", title: str = "이미지 작업 폴더 선택") -> str:
    return _native_file_dialog('folder', title, initial)


def _scan_lora_library(root_text: str) -> dict:
    root = Path(root_text).expanduser()
    if not root.is_absolute() or not root.is_dir():
        raise ValueError("존재하는 LoRA 절대경로 폴더를 지정하세요.")
    root = root.resolve()
    files = []
    for path in root.rglob("*"):
        if path.suffix.lower() not in {".safetensors", ".pt", ".ckpt", ".bin"} or not path.is_file():
            continue
        try:
            path.resolve().relative_to(root)
        except ValueError:
            continue
        files.append(path.relative_to(root).as_posix())
    return {"root": str(root), "name": root.name, "files": sorted(files, key=str.casefold)}


def _resolve_lora_path(value: str, names: list[str]) -> str:
    def normalized(text):
        return str(text).replace(chr(92), "/").strip().strip("\"'").removeprefix("./")
    path = normalized(value)
    # Exact relative paths win; suffix matches allow local absolute paths while
    # ComfyUI continues to load only its own registered models.
    exact = [name for name in names if normalized(name) == path]
    if len(exact) == 1:
        return exact[0]
    folded = path.casefold()
    matches = [name for name in names if folded == normalized(name).casefold() or folded.endswith("/" + normalized(name).casefold())]
    if matches:
        longest = max(len(normalized(name)) for name in matches)
        matches = [name for name in matches if len(normalized(name)) == longest]
    else:
        matches = [name for name in names if normalized(name).casefold().endswith("/" + folded)]
    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1:
        raise ValueError("동일한 이름의 LoRA가 여러 개 있습니다. ComfyUI loras 기준 상대경로를 입력하세요: " + path)
    raise ValueError("ComfyUI에서 LoRA를 찾지 못했습니다. loras 폴더에 넣거나 extra_model_paths.yaml에 등록하세요: " + path)


_LORA_INFO_CACHE = {}
_LORA_INFO_LOCK = threading.Lock()
_LORA_INFO_TTL = 30


def _lora_info(base_url: str, refresh: bool = False):
    with _LORA_INFO_LOCK:
        cached = _LORA_INFO_CACHE.get(base_url)
        if not refresh and cached and time.monotonic() - cached[0] < _LORA_INFO_TTL:
            return cached[1], True
    with _open_url(base_url + "/object_info", timeout=20) as response:
        info = _decode_json_bytes(response.read())
    with _LORA_INFO_LOCK:
        _LORA_INFO_CACHE[base_url] = (time.monotonic(), info)
    return info, False


def _resolve_workflow_loras(workflow: dict, base_url: str) -> None:
    nodes = [node for node in workflow.values() if isinstance(node, dict) and node.get("_meta", {}).get("tagger_lora") is True and node.get("class_type") in {"LoraLoader", "LoraLoaderModelOnly"}]
    if not nodes:
        return
    info, cached = _lora_info(base_url)
    for node in nodes:
        definition = info.get(node["class_type"], {})
        choices = definition.get("input", {}).get("required", {}).get("lora_name", [])
        names = choices[0] if choices and isinstance(choices[0], list) else []
        if not names:
            raise ValueError("ComfyUI의 LoRA 목록을 불러오지 못했습니다. 모델 폴더와 LoRA 노드를 확인하세요.")
        value = node["inputs"]["lora_name"]
        library_root = node.get("_meta", {}).get("tagger_lora_root")
        if library_root:
            value = str(library_root).rstrip("/" + chr(92)) + "/" + str(value).replace(chr(92), "/")
        try:
            resolved = _resolve_lora_path(value, names)
        except ValueError:
            if not cached:
                raise
            info, cached = _lora_info(base_url, refresh=True)
            definition = info.get(node["class_type"], {})
            choices = definition.get("input", {}).get("required", {}).get("lora_name", [])
            names = choices[0] if choices and isinstance(choices[0], list) else []
            resolved = _resolve_lora_path(value, names)
        node["inputs"]["lora_name"] = resolved
        node.get("_meta", {}).pop("tagger_lora_root", None)


def _json_bytes(value) -> bytes:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def _normalize_comfy_url(value: str) -> str:
    if not isinstance(value, str):
        raise ValueError("ComfyUI 주소를 확인하세요.")
    parsed = urllib.parse.urlsplit((value or "http://127.0.0.1:8188").strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.query or parsed.fragment:
        raise ValueError("ComfyUI 서버의 http:// 또는 https:// 기본 주소를 입력하세요.")
    return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path.rstrip('/'), '', ''))


def _decode_json_bytes(raw: bytes):
    text = raw.decode("utf-8", "replace")
    try:
        return json.loads(text) if text else {}
    except json.JSONDecodeError:
        return {"raw": text}


def _open_url(request: urllib.request.Request | str, timeout: int = 30):
    return urllib.request.urlopen(request, timeout=timeout)


def _extract_execution_elapsed_ms(history_payload, prompt_id: str):
    if not isinstance(history_payload, dict):
        return None
    prompt_entry = history_payload.get(prompt_id)
    if not isinstance(prompt_entry, dict):
        return None
    status = prompt_entry.get("status")
    messages = status.get("messages") if isinstance(status, dict) else None
    if not isinstance(messages, list):
        return None
    started = None
    finished = None
    for message in messages:
        if not isinstance(message, (list, tuple)) or len(message) < 2:
            continue
        event = str(message[0] or "")
        payload = message[1] if isinstance(message[1], dict) else {}
        try:
            timestamp = float(payload.get("timestamp"))
        except (TypeError, ValueError):
            continue
        if event == "execution_start":
            started = timestamp
        elif event in {"execution_success", "execution_error", "execution_interrupted"}:
            finished = timestamp
    if started is None or finished is None or finished < started:
        return None
    elapsed = finished - started
    # ComfyUI currently reports epoch milliseconds; keep compatibility with second-based timestamps.
    if max(abs(started), abs(finished)) < 100_000_000_000:
        elapsed *= 1000.0
    return int(max(0.0, elapsed))


def _queue_prompt_ids(queue_payload, key: str):
    if not isinstance(queue_payload, dict):
        return set()
    entries = queue_payload.get(key)
    if not isinstance(entries, list):
        return set()
    ids = set()
    for entry in entries:
        if isinstance(entry, (list, tuple)) and len(entry) > 1:
            value = str(entry[1] or "").strip()
            if value:
                ids.add(value)
        elif isinstance(entry, dict):
            value = str(entry.get("prompt_id") or entry.get("id") or "").strip()
            if value:
                ids.add(value)
    return ids


def _post_json_to_comfy(url: str, payload, timeout: int = 20):
    request = urllib.request.Request(
        url,
        data=_json_bytes(payload),
        method="POST",
        headers={"Content-Type": "application/json; charset=utf-8"},
    )
    with _open_url(request, timeout=timeout) as response:
        raw = response.read()
        return getattr(response, "status", 200), _decode_json_bytes(raw)


def _comfy_completion(history, prompt_id):
    entry = history.get(prompt_id)
    if not isinstance(entry, dict):
        return False, ''
    status = entry.get('status')
    if not isinstance(status, dict):
        return 'outputs' in entry, ''
    name = str(status.get('status_str') or '').lower()
    if name in {'error', 'failed'}:
        messages = status.get('messages')
        for message in reversed(messages if isinstance(messages, list) else []):
            if isinstance(message, (list, tuple)) and len(message) == 2 and message[0] == 'execution_error' and isinstance(message[1], dict):
                if message[1].get('exception_message'):
                    return True, str(message[1]['exception_message'])
        return True, 'ComfyUI 작업 실패'
    return bool(status.get('completed')) or name == 'success', ''


KAGAMI_NODE = 'WorkbenchKagami24kTagger'
WD_TAGGER_NODE = 'WD14Tagger|pysssss'
WD_SCORED_NODE = 'WorkbenchWDScoredTagger'
WD_EVA_MODEL = 'wd-eva02-large-tagger-v3'


def _comfy_json(url):
    with _open_url(url, timeout=20) as response:
        data = _decode_json_bytes(response.read())
    if not isinstance(data, dict) or 'raw' in data:
        raise ValueError('ComfyUI 응답 형식을 확인하세요.')
    return data


def _wd_model_catalog(base_url):
    def node_info(name):
        try:
            return _comfy_json(base_url + '/object_info/' + urllib.parse.quote(name, safe='')).get(name, {})
        except urllib.error.HTTPError as error:
            if error.code != 404:raise
            return {}
    wd = node_info(WD_TAGGER_NODE)
    scored_wd = node_info(WD_SCORED_NODE)
    field = wd.get('input', {}).get('required', {}).get('model', [])
    names = field[0] if field and isinstance(field[0], list) else (field[1].get('options', []) if len(field)>1 and isinstance(field[1], dict) else [])
    node = node_info(KAGAMI_NODE)
    fields = node.get('input', {}).get('required', {})
    defaults = {key: value[1].get('default', '') for key, value in fields.items()
                if isinstance(value, list) and len(value) > 1 and isinstance(value[1], dict)}
    kagami_ready = all(key in fields for key in ('image', 'model_path', 'tags_path', 'threshold', 'replace_underscore'))
    return {
        WD_EVA_MODEL: {'label': 'WD EVA02 Large v3', 'available': WD_EVA_MODEL in names,
            'threshold': .22, 'character_threshold': True, 'scores': bool(scored_wd)},
        'kagami-24k': {'label': 'Kagami-24k', 'available': kagami_ready,
            'threshold': .22, 'character_threshold': False, 'defaults': defaults},
    }


def _wd_models(base_url):
    return [name for name, item in _wd_model_catalog(base_url).items() if item['available']]


def _wd_request(handler, req, *, submit=False):
    try:
        if not isinstance(req, dict):
            raise ValueError('분석 요청 형식을 확인하세요.')
        base_url = _normalize_comfy_url(req.get('comfyui_address') or '')
        if submit:
            model = req.get('model', WD_EVA_MODEL)
            catalog = _wd_model_catalog(base_url)
            if not isinstance(model, str) or model not in catalog:
                raise ValueError('WD EVA02 Large v3 또는 Kagami-24k를 선택하세요.')
            if not catalog[model]['available']:
                raise ValueError(catalog[model]['label'] + ' 노드가 없습니다. 태그 분석 창의 설치·다운로드 안내를 확인하고 ComfyUI를 다시 시작하세요.')
            threshold = req.get('threshold', catalog[model]['threshold'])
            if type(threshold) not in (int, float) or not 0 <= threshold <= 1:
                raise ValueError('threshold는 0~1 사이로 입력하세요.')
            if model == WD_EVA_MODEL:
                character_threshold = req.get('character_threshold', .85)
                if type(character_threshold) not in (int, float) or not 0 <= character_threshold <= 1:
                    raise ValueError('character_threshold는 0~1 사이로 입력하세요.')
                inputs = {'model': WD_EVA_MODEL, 'threshold': threshold, 'character_threshold': character_threshold,
                    'replace_underscore': True, 'trailing_comma': False, 'exclude_tags': '', 'image': ['2', 0]}
                node_type = WD_SCORED_NODE if req.get('include_scores') and catalog[model].get('scores') else WD_TAGGER_NODE
            else:
                defaults = catalog[model]['defaults']
                paths = {key: defaults.get(key) for key in ('model_path', 'tags_path')}
                if any(not isinstance(value, str) or not value.strip() for value in paths.values()):
                    raise ValueError('Kagami 모델 기본 경로가 준비되지 않았습니다. 설치 안내를 확인하세요.')
                inputs = {**paths, 'threshold': threshold, 'replace_underscore': True, 'image': ['2', 0]}
                node_type = KAGAMI_NODE
            image = _upload_inpaint_png(base_url, req.get('image'), uuid.uuid4().hex + '.png', subfolder='tagger_wd')
            graph = {'1': {'class_type': node_type, 'inputs': inputs},
                '2': {'class_type': 'LoadImage', 'inputs': {'image': image}}}
            _, data = _post_json_to_comfy(base_url + '/prompt', {'prompt': graph}, timeout=30)
            if not isinstance(data, dict) or not data.get('prompt_id'):
                raise ValueError('ComfyUI에서 분석 작업 번호를 받지 못했습니다.')
            result = {'prompt_id': data['prompt_id']}
        elif not req.get('prompt_id'):
            catalog = _wd_model_catalog(base_url)
            result = {'models': [name for name, item in catalog.items() if item['available']],
                'model_details': {name: {key: value for key, value in item.items() if key != 'defaults'} for name, item in catalog.items()}}
        else:
            prompt_id = str(req['prompt_id'])
            try:
                history = _comfy_json(base_url + '/history/' + urllib.parse.quote(prompt_id, safe=''))
            except urllib.error.HTTPError as error:
                if error.code != 404:raise
                history = {}
            done, error = _comfy_completion(history, prompt_id)
            result = {'done': done}
            if error:result.update(failed=True, error=error)
            elif done:
                tags = history[prompt_id].get('outputs', {}).get('1', {}).get('tags')
                if not isinstance(tags, list) or any(not isinstance(tag, str) for tag in tags):
                    raise ValueError('태거에서 분석 결과를 받지 못했습니다.')
                result['text'] = ', '.join(tags)
                scores = history[prompt_id].get('outputs', {}).get('1', {}).get('tag_scores')
                if isinstance(scores, list):
                    result['scores'] = [row for row in scores if isinstance(row, dict) and isinstance(row.get('tag'), str) and type(row.get('score')) in (int, float) and 0 <= row['score'] <= 1 and row.get('category', 0) in (0, 4)]
        handler._send_json(HTTPStatus.OK, {'ok': True, **result})
    except urllib.error.HTTPError as error:
        data = _decode_json_bytes(error.read())
        detail = data.get('error') if isinstance(data, dict) else None
        message = detail.get('message') if isinstance(detail, dict) else detail
        handler._send_json(HTTPStatus.BAD_GATEWAY, {'ok': False, 'error': message or f'ComfyUI 분석 요청 실패 (HTTP {error.code})'})
    except OSError as error:
        handler._send_json(HTTPStatus.BAD_GATEWAY, {'ok': False, 'error': f'ComfyUI에 연결할 수 없습니다. {error}'})
    except ValueError as error:
        handler._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': str(error)})


def _collect_images_from_history_payload(history_payload, base_url: str, prompt_id: str, output_nodes=()):
    if not isinstance(history_payload, dict):
        return []
    prompt_entry = history_payload.get(prompt_id)
    if not isinstance(prompt_entry, dict):
        return []
    outputs = prompt_entry.get("outputs")
    if not isinstance(outputs, dict):
        return []

    items = []
    seen = set()
    for node_id, node_data in outputs.items():
        if not isinstance(node_data, dict):
            continue
        for bucket in ("images", "gifs", "animated"):
            images = node_data.get(bucket)
            if not isinstance(images, list):
                continue
            for index, info in enumerate(images):
                if not isinstance(info, dict):
                    continue
                filename = str(info.get("filename") or "").strip()
                if not filename:
                    continue
                subfolder = str(info.get("subfolder") or "")
                img_type = str(info.get("type") or "output")
                if img_type not in {"output", "temp"}:
                    continue
                if output_nodes and img_type != "output" and str(node_id) not in output_nodes:
                    continue
                key = (filename, subfolder, img_type)
                if key in seen:
                    continue
                seen.add(key)
                query = urllib.parse.urlencode({"filename": filename, "subfolder": subfolder, "type": img_type})
                items.append({
                    "filename": filename,
                    "subfolder": subfolder,
                    "type": img_type,
                    "node_id": node_id,
                    "index": index,
                    "url": f"/api/comfy/image?{query}&comfyui_address=" + urllib.parse.quote(base_url, safe=""),
                })
    return items


# Low-resolution ComfyUI preview transport. Standard library only.
import base64
import hashlib
import os
import re
import socket
import ssl
import struct
import time

_PREVIEW_FRAME_LIMIT = 4 * 1024 * 1024
_PREVIEW_INTERVAL = 0.25


class _PreviewSocket:
    """Small RFC6455 receive client: masking, fragments, ping/pong, bounded frames."""
    def __init__(self, base_url, client_id, stopped):
        parsed = urllib.parse.urlsplit(base_url)
        self.stopped = stopped
        self.sock = socket.create_connection((parsed.hostname, parsed.port or (443 if parsed.scheme == 'https' else 80)), timeout=3)
        try:
            if parsed.scheme == 'https':
                self.sock = ssl.create_default_context().wrap_socket(self.sock, server_hostname=parsed.hostname)
            key = base64.b64encode(os.urandom(16)).decode('ascii')
            request = ('GET ' + parsed.path.rstrip('/') + '/ws?clientId=' + urllib.parse.quote(client_id, safe='') + ' HTTP/1.1\r\n'
                       'Host: ' + parsed.netloc + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                       'Sec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Version: 13\r\n\r\n')
            self.sock.sendall(request.encode('ascii'))
            header = bytearray()
            while not header.endswith(b'\r\n\r\n'):
                byte = self.sock.recv(1)
                if not byte or len(header) > 16384:
                    raise OSError('ComfyUI WebSocket 응답이 올바르지 않습니다.')
                header.extend(byte)
            lines = bytes(header).decode('latin-1').split('\r\n')
            headers = dict((k.strip().lower(), v.strip()) for k, v in (line.split(':', 1) for line in lines[1:] if ':' in line))
            expected = base64.b64encode(hashlib.sha1((key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode('ascii')).digest()).decode('ascii')
            if len(lines[0].split()) < 2 or lines[0].split()[1] != '101' or headers.get('sec-websocket-accept') != expected:
                raise OSError('ComfyUI가 WebSocket 연결을 허용하지 않았습니다.')
            self.sock.settimeout(1)
            self.last_ping = time.monotonic()
        except Exception:
            self.sock.close()
            raise

    def close(self):
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        self.sock.close()

    def send(self, opcode, payload=b''):
        mask = os.urandom(4)
        n = len(payload)
        head = bytes((0x80 | opcode, 0x80 | n)) if n < 126 else bytes((0x80 | opcode, 0x80 | 126)) + struct.pack('>H', n)
        self.sock.sendall(head + mask + bytes(value ^ mask[i % 4] for i, value in enumerate(payload)))

    def read(self, size):
        data = bytearray()
        while len(data) < size:
            if self.stopped():
                raise OSError('미리보기 연결 종료')
            try:
                part = self.sock.recv(size - len(data))
            except socket.timeout:
                if time.monotonic() - self.last_ping > 15:
                    self.send(9, b'tagger')
                    self.last_ping = time.monotonic()
                continue
            if not part:
                raise OSError('ComfyUI 미리보기 연결이 닫혔습니다.')
            data.extend(part)
        return bytes(data)

    def receive(self):
        fragments, message_opcode = bytearray(), None
        while True:
            first, second = self.read(2)
            final, opcode = bool(first & 0x80), first & 15
            if first & 0x70 or second & 0x80:
                raise OSError('지원하지 않는 WebSocket 프레임')
            size = second & 127
            if size == 126:
                size = struct.unpack('>H', self.read(2))[0]
            elif size == 127:
                size = struct.unpack('>Q', self.read(8))[0]
            if size > _PREVIEW_FRAME_LIMIT or len(fragments) + size > _PREVIEW_FRAME_LIMIT:
                raise OSError('미리보기 프레임 용량 초과')
            if opcode >= 8 and (not final or size > 125):
                raise OSError('잘못된 WebSocket 제어 프레임')
            payload = self.read(size)
            if opcode == 8:
                raise OSError('ComfyUI 미리보기 연결 종료')
            if opcode == 9:
                self.send(10, payload)
                continue
            if opcode == 10:
                continue
            if opcode in (1, 2):
                if message_opcode is not None:
                    raise OSError('잘못된 WebSocket 조각 순서')
                message_opcode = opcode
            elif opcode != 0 or message_opcode is None:
                raise OSError('잘못된 WebSocket 메시지')
            fragments.extend(payload)
            if final:
                return message_opcode, bytes(fragments)


class _PreviewSession:
    def __init__(self, base_url, session_id):
        self.base_url, self.client_id = base_url, 'tagger-' + session_id
        self.condition = threading.Condition()
        self.stop = threading.Event()
        self.ready = threading.Event()
        self.subscribers = 0
        self.touched = time.monotonic()
        self.version = 0
        self.frame_seq = 0
        self.frame = None
        self.last_frame_at = 0
        self.state = {'connection': 'connecting', 'prompt_id': '', 'step': 0, 'total': 0, 'status': 'waiting'}
        self.ws = None
        self.thread = threading.Thread(target=self.run, daemon=True, name='comfy-preview')
        self.thread.start()

    def stopping(self):
        if not self.subscribers and time.monotonic() - self.touched > 30:
            self.stop.set()
        return self.stop.is_set()

    def publish(self, **updates):
        with self.condition:
            self.state.update(updates)
            self.version += 1
            self.condition.notify_all()

    def text(self, payload):
        try:
            message = json.loads(payload)
        except (ValueError, UnicodeDecodeError):
            return
        kind, data = message.get('type'), message.get('data') or {}
        if not isinstance(data, dict):
            return
        prompt = data.get('prompt_id')
        if kind in ('execution_start', 'executing', 'progress'):
            if prompt and prompt != self.state['prompt_id']:
                with self.condition:
                    self.frame = None
                self.publish(prompt_id=prompt, step=0, total=0, status='running')
            if kind == 'progress':
                self.publish(step=data.get('value', 0), total=data.get('max', 0), status='sampling')
            elif kind == 'executing':
                self.publish(node=data.get('node'), status='finishing' if data.get('node') is None else 'running')
        elif kind in ('execution_success', 'execution_error', 'execution_interrupted') and prompt == self.state['prompt_id']:
            with self.condition:
                self.frame = None
            self.publish(status={'execution_success': 'finished', 'execution_error': 'failed', 'execution_interrupted': 'cancelled'}[kind])

    def binary(self, payload):
        if len(payload) < 8:
            return
        event = struct.unpack('>I', payload[:4])[0]
        if event == 1:
            offset = 8
        elif event == 4:
            length = struct.unpack('>I', payload[4:8])[0]
            if length > 65536 or len(payload) <= 8 + length:
                return
            try:
                metadata = json.loads(payload[8:8 + length].decode('utf-8'))
                if not isinstance(metadata, dict):
                    return
            except (ValueError, UnicodeDecodeError):
                return
            offset = 8 + length
            prompt = metadata.get('prompt_id')
            if prompt and prompt != self.state.get('prompt_id'):
                with self.condition:
                    self.frame = None
                self.publish(prompt_id=prompt, step=0, total=0, status='running')
        else:
            return
        def detect(image):
            if image.startswith(b'\xff\xd8\xff'):
                return 'image/jpeg'
            if image.startswith(b'\x89PNG\r\n\x1a\n'):
                return 'image/png'
            if len(image) >= 12 and image[:4] == b'RIFF' and image[8:12] == b'WEBP':
                return 'image/webp'
            return None
        image = payload[offset:]
        mime = detect(image)
        if not mime:
            for candidate in ((4, 12, 16) if event == 1 else (offset + 4, offset + 8)):
                if detect(payload[candidate:]):
                    image = payload[candidate:]
                    mime = detect(image)
                    break
        if not mime or not self.state.get('prompt_id') or self.state.get('status') not in ('sampling', 'running'):
            return
        now = time.monotonic()
        if now - self.last_frame_at < _PREVIEW_INTERVAL:
            return
        self.last_frame_at = now
        with self.condition:
            self.frame_seq += 1
            self.frame = (self.frame_seq, mime, image)
            self.version += 1
            self.condition.notify_all()

    def run(self):
        delay = 1
        while not self.stopping():
            try:
                self.publish(connection='connecting')
                self.ws = _PreviewSocket(self.base_url, self.client_id, self.stopping)
                self.ready.set()
                self.publish(connection='connected')
                delay = 1
                while not self.stopping():
                    opcode, payload = self.ws.receive()
                    self.text(payload) if opcode == 1 else self.binary(payload)
            except Exception:
                if not self.stopping():
                    self.publish(connection='reconnecting')
            finally:
                if self.ws:
                    self.ws.close()
                    self.ws = None
                self.ready.clear()
            if self.stop.wait(delay):
                break
            delay = min(delay * 2, 5)
        self.publish(connection='closed')

    def close(self):
        self.stop.set()
        if self.ws:
            try:
                self.ws.close()
            except OSError:
                pass
        with self.condition:
            self.condition.notify_all()


def _get_preview_session(server, base_url, session_id):
    if not re.fullmatch(r'[a-zA-Z0-9_-]{8,96}', str(session_id)):
        raise ValueError('올바르지 않은 미리보기 세션 ID')
    key = (base_url, session_id)
    with server.preview_lock:
        for old_key, session in list(server.preview_sessions.items()):
            if session.stopping():
                session.close()
                del server.preview_sessions[old_key]
        session = server.preview_sessions.get(key)
        if session is None:
            if len(server.preview_sessions) >= 16:
                raise ValueError('미리보기 연결 수가 너무 많습니다.')
            session = _PreviewSession(base_url, session_id)
            server.preview_sessions[key] = session
        session.touched = time.monotonic()
        return session


def _serve_preview_events(handler):
    query = urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query)
    try:
        base_url = _normalize_comfy_url((query.get('comfyui_address') or [''])[0])
        session = _get_preview_session(handler.server, base_url, (query.get('session_id') or [''])[0])
    except ValueError as exc:
        handler._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': str(exc)})
        return
    handler.send_response(HTTPStatus.OK)
    handler.send_header('Content-Type', 'text/event-stream; charset=utf-8')
    handler.send_header('Cache-Control', 'no-cache, no-store')
    handler.send_header('X-Accel-Buffering', 'no')
    handler.end_headers()
    handler.connection.settimeout(5)
    version, last_frame, last_send = -1, 0, 0
    with session.condition:
        session.subscribers += 1
    try:
        while not session.stop.is_set():
            session.touched = time.monotonic()
            with session.condition:
                if version == session.version:
                    session.condition.wait(5)
                version = session.version
                data, frame = dict(session.state), session.frame
            now = time.monotonic()
            if frame and frame[0] != last_frame:
                data.update(frame_seq=frame[0], mime=frame[1], image=base64.b64encode(frame[2]).decode('ascii'))
                last_frame = frame[0]
            # At most four state/image events per second; only the newest snapshot survives.
            body = ('event: preview\ndata: ' + json.dumps(data, separators=(',', ':')) + '\n\n').encode('utf-8')
            handler.wfile.write(body)
            handler.wfile.flush()
            last_send = now
            if session.stop.wait(_PREVIEW_INTERVAL):
                break
    except (OSError, ValueError):
        pass  # A closed browser tab is a normal end of this stream.
    finally:
        with session.condition:
            session.subscribers -= 1
            session.touched = time.monotonic()
            if not session.subscribers:
                session.close()
        handler.close_connection = True


def _find_generated_image(root_text: str, subfolder: str, filename: str, image_type: str = "output"):
    if not root_text:
        raise ValueError("생성 이미지 폴더를 선택하세요.")
    root = Path(root_text).expanduser().resolve()
    if not root.is_dir():
        raise FileNotFoundError("선택한 폴더가 없습니다.")
    def parts(value):
        text = str(value or "").replace("\\", "/")
        if text.startswith("/") or ":" in text or "\0" in text:
            raise ValueError("이미지 경로는 선택한 폴더 안의 상대 경로여야 합니다.")
        values = tuple(p for p in text.split("/") if p and p != ".")
        if ".." in values:
            raise ValueError("선택한 폴더 밖의 이미지는 열 수 없습니다.")
        return values
    sub, name = parts(subfolder), parts(filename)
    if not name:
        raise ValueError("생성 이미지의 파일명 정보가 없습니다.")
    overlap = max((n for n in range(1, min(len(sub), len(name))+1) if sub[-n:] == name[:n]), default=0)
    relative = sub + name[overlap:]
    kind = "temp" if image_type == "temp" else "output"
    bases = [root, root / kind, root / "ComfyUI" / kind]
    for base in bases:
        base = base.resolve()
        if not base.is_relative_to(root):
            continue
        candidates = [relative]
        if relative and relative[0].casefold() == base.name.casefold():
            candidates.append(relative[1:])
        if base == root and not sub:
            candidates.append(name)
        for components in candidates:
            file = base.joinpath(*components).resolve()
            try:
                file.relative_to(base)
            except ValueError:
                continue
            if file.is_file():
                return base, file
    raise FileNotFoundError("선택한 폴더에서 생성 이미지 '" + str(filename) + "'를 찾지 못했습니다. 이미지가 있는 폴더 또는 ComfyUI output/temp 폴더를 선택하세요.")


def _open_generated_image_directory(folder: Path) -> None:
    if sys.platform == "win32":
        os.startfile(str(folder))
    else:
        import subprocess
        subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", str(folder)])


# : content-addressed journals and local ComfyUI image delivery.
import hashlib
import time
import copy
import os

HASH_INDEX = 'image_hash_index.json'

class ImageStore:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.index_path = self.root / 'user_data' / 'library' / HASH_INDEX
        self.index = _load_json_file(self.index_path, {})
        if not isinstance(self.index, dict) or self.index.get('version') != 1:
            self.index = {'version': 1, 'entries': {}, 'migrated_roots': [], 'reset_at': 0, 'log_seen': False}
        self.index.setdefault('entries', {})
        self.hash_reads = 0
        self.dirty = False
        self.sync_reset()

    def sync_reset(self):
        exists = (self.root / 'logs').is_dir()
        if self.index.get('log_seen') and not exists:
            self.index['reset_at'] = int(time.time() * 1000)
            self.index['migration_disabled'] = True
            self.dirty = True
        if self.index.get('log_seen') != exists:
            self.index['log_seen'] = exists
            self.dirty = True

    def flush(self):
        if self.dirty:
            _atomic_write_text(self.index_path, json.dumps(self.index, ensure_ascii=False, separators=(',', ':')) + '\n')
            self.dirty = False

    def identity(self, path):
        path = Path(path).resolve()
        stat = path.stat()
        key = str(path)
        cached = self.index['entries'].get(key)
        if cached and cached.get('size') == stat.st_size and cached.get('mtime_ns') == stat.st_mtime_ns and cached.get('ctime_ns') == stat.st_ctime_ns:
            return dict(cached)
        md5 = hashlib.md5()
        with path.open('rb') as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                md5.update(chunk)
        self.hash_reads += 1
        after = path.stat()
        if (stat.st_size, stat.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
            raise ValueError('이미지 파일이 변경 중입니다. 저장이 끝난 뒤 다시 시도하세요.')
        row = {'filename': path.name, 'size': stat.st_size, 'mtime_ns': stat.st_mtime_ns, 'ctime_ns': stat.st_ctime_ns, 'md5': md5.hexdigest(), 'path': key}
        self.index['entries'][key] = row
        self.dirty = True
        return dict(row)

    def log_path(self, md5):
        if len(str(md5)) != 32 or any(c not in '0123456789abcdef' for c in str(md5)):
            raise ValueError('잘못된 이미지 해시입니다.')
        return self.root / 'logs' / (md5 + '.log.json')


    def write_log(self, identity, data):
        data.update(version=2, md5=identity['md5'])
        data.setdefault('source', {k: identity[k] for k in ('filename', 'size', 'md5')})
        _save_json_file(self.log_path(identity['md5']), data)
        self.index['log_seen'] = True
        self.dirty = True

    def roots(self):
        state = _load_json_file(_settings_path(self.root), {})
        saved = state.get('settings', {}).get('comfyImageRoots', {})
        result = {}
        for kind in ('output', 'temp'):
            text = str(state.get('comfyui', {}).get(kind+'_directory') or saved.get(kind) or '').strip()
            if text:
                base = Path(text).expanduser()
                if not base.is_absolute():
                    base = self.root / base
                result[kind] = base.resolve()
        output = result.get('output')
        if 'temp' not in result and output and output.name.casefold() == 'output':
            install = output.parent
            temp = install / 'temp'
            if temp.is_dir():
                result['temp'] = temp.resolve()
        return result

    def lora_root(self, fallback=''):
        state = _load_json_file(_settings_path(self.root), {})
        comfy = state.get('comfyui', {})
        explicit = comfy.get('loras_directory') if 'loras_directory' in comfy else (fallback or state.get('settings', {}).get('loraRoot'))
        if explicit:
            return Path(explicit).expanduser()
        output = self.roots().get('output')
        return output.parent / 'models' / 'loras' if output else None

    def set_lora_root(self, text):
        state = _load_json_file(_settings_path(self.root), {})
        if text:
            base = Path(text).expanduser()
            if not base.is_absolute() or not base.is_dir():
                raise ValueError('존재하는 LoRA 절대경로 폴더를 지정하세요.')
            text = str(base.resolve())
        state.setdefault('comfyui', {})['loras_directory'] = text
        _save_json_file(_settings_path(self.root), state)

    def lora_settings(self):
        state = _load_json_file(_settings_path(self.root), {})
        comfy = state.get('comfyui', {})
        override = comfy.get('loras_directory', state.get('settings', {}).get('loraRoot', ''))
        return {'override': override, 'effective': str(self.lora_root() or '')}

    def set_root(self, kind, text):
        if not str(text).strip():
            raise ValueError('ComfyUI 이미지 폴더를 지정하세요.')
        base = Path(str(text)).expanduser().resolve()
        if not base.is_dir():
            raise ValueError('존재하는 ComfyUI 이미지 폴더를 지정하세요.')
        state = _load_json_file(_settings_path(self.root), {})
        comfy = state.setdefault('comfyui', {})
        if kind == 'output':
            previous = self.roots().get('output')
            legacy = state.get('settings', {}).get('loraRoot', '')
            if 'loras_directory' not in comfy:
                inferred = previous / '..' / 'models' / 'loras' if previous else None
                comfy['loras_directory'] = legacy if legacy and Path(legacy).is_dir() and (inferred is None or Path(legacy).resolve() != inferred.resolve()) else ''
            old_temp = previous.parent / 'temp' if previous else None
            for mapping, key in ((comfy, 'temp_directory'), (state.get('settings', {}).get('comfyImageRoots', {}), 'temp')):
                if old_temp and mapping.get(key) and Path(mapping[key]).resolve() == old_temp.resolve():
                    mapping.pop(key, None)
        comfy[kind+'_directory'] = str(base)
        _save_json_file(_settings_path(self.root), state)
        return base

    @staticmethod
    def inside(path, roots):
        return any(path.resolve().is_relative_to(root.resolve()) for root in roots)


    def image_info(self, item):
        info = dict(item.get('imageInfoMetadata') or {})
        if not info.get('filename'):
            q = urllib.parse.parse_qs(urllib.parse.urlsplit(item.get('originalUrl') or item.get('url') or '').query)
            for key in ('filename', 'subfolder', 'type', 'md5', 'size'):
                if q.get(key):
                    info[key] = q[key][0]
        return info

    def prepare_item(self, row, workdir=None, relative=None, resolve=True):
        row = copy.deepcopy(row)
        info = self.image_info(row)
        identity = row.get('fileIdentity')
        if info.get('filename'):
            if resolve:
                try:
                    path, identity = self.resolve_generated(info, identity)
                    roots = self.roots()
                    base = roots['temp' if info.get('type') == 'temp' else 'output']
                    info.update(filename=path.name, subfolder='' if path.parent == base else path.parent.relative_to(base).as_posix())
                    row['fileIdentity'] = identity
                    row['imageInfoMetadata'] = info
                    row['localPath'] = str(path)
                except (FileNotFoundError, OSError):
                    pass
            params = {k: info.get(k, '') for k in ('filename', 'subfolder', 'type')}
            if identity:
                params.update(md5=identity.get('md5', ''), size=identity.get('size', ''))
            row['url'] = '/api/comfy/local-image?' + urllib.parse.urlencode(params)
            row.pop('originalUrl', None)
        if workdir is not None and relative is not None:
            owner = {'directory': str(workdir), 'path': relative, 'name': Path(relative).name, 'key': json.dumps([str(workdir).replace('\\', '/'), relative], ensure_ascii=False, separators=(',', ':'))}
            row['owner'] = owner
            if isinstance(row.get('snapshot'), dict):
                row['snapshot']['owner'] = copy.deepcopy(owner)
        return row

    def source_identity(self, workdir, relative):
        path = _inside(workdir, relative)
        if not path.is_file():
            raise ValueError('템플릿 파일을 찾지 못했습니다: ' + relative)
        identity = self.identity(path)
        instance = self.index.get('template_instances', {}).get(str(path))
        if instance:
            identity['md5'] = instance
            return identity
        # Text-only templates are mutable documents; retain their original journal identity.
        if path.name.lower().endswith('.prompt.txt'):
            old = self.index.setdefault('documents', {}).get(str(path))
            if old:
                identity['md5'] = old
            else:
                identity['md5'] = hashlib.md5(('tagger-document\0' + str(path) + (':' + __import__('uuid').uuid4().hex if str(path) in self.index.get('retired_documents', {}) else '')).encode('utf-8')).hexdigest()
                self.index['documents'][str(path)] = identity['md5']; self.dirty = True
        return identity




    def save_changes(self, workdir, relative, rows):
        self.migrate(workdir)
        identity = self.source_identity(workdir, relative)
        data = copy.deepcopy(self.read_log(identity['md5']))
        reset = self.index.get('reset_at', 0)
        data['changes'] = [r for r in rows if r.get('kind') != 'generate' and (not reset or (r.get('endTime') or r.get('time') or 0) > reset)]
        if data['changes'] or data.get('items') or self.log_path(identity['md5']).exists():
            self.write_log(identity, data)

    def read_log(self, md5):
        self.sync_reset()
        path=self.log_path(md5)
        cache=getattr(self,'journal_cache',None)
        if cache is None:
            cache=self.journal_cache={}
        try:
            stat=path.stat()
        except FileNotFoundError:
            cache.pop(md5,None)
            return {}
        signature=(stat.st_mtime_ns,stat.st_ctime_ns,stat.st_size)
        cached=cache.get(md5)
        if cached and cached[0]==signature:
            return cached[1]
        data=_read_journal(path)
        if len(cache)>=8:
            cache.pop(next(iter(cache)))
        cache[md5]=(signature,data)
        return data




# Read-only list projection: no image discovery, image hashing or full snapshots.
def _list_item(store, row, workdir, relative, compact=True):
    if compact:
        keys=('id','label','status','requestOrder','requestedAt','outputIndex','startedAt','finishedAt','elapsedMs','imageInfoMetadata','fileIdentity','localPath','baseUrl','url','originalUrl')
        item={k:row[k] for k in keys if k in row}
        snapshot=row.get('snapshot') or {}
        item['snapshot']={k:snapshot[k] for k in ('prompt','createdAt','generationMetadata') if k in snapshot}
        item['summarySource']=True
    else:
        item=row
    return store.prepare_item(item, workdir, relative, resolve=False)


# A failed/moved filename must not enumerate the whole output tree per thumbnail.


def _store(server):
    if not hasattr(server, 'image_store'):
        server.image_store = ImageStore(server.project_root)
    server.image_store.serverIndex=server
    server.image_store.sync_index()
    server.image_store.sync_reset()
    return server.image_store


def _get(handler, path):
    if path not in ('/api/templates/history', '/api/templates/tag-logs', '/api/comfy/image', '/api/comfy/local-image', '/api/comfy/local-roots'):
        return False
    try:
        q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query).items()}
        if path in ('/api/comfy/image', '/api/comfy/local-image'):
            with handler.server.storage_lock:
                _library(handler.server)
                store = _store(handler.server)
                image, identity = store.resolve_generated(q, {'md5': q.get('md5'), 'size': q.get('size')} if q.get('md5') else None)
                store.flush()
            handler._send_local_file(image, cache_control='private, max-age=300' if q.get('md5') else 'no-store')
            return True
        with handler.server.storage_lock:
            store = _store(handler.server)
            _library(handler.server)
            if path == '/api/comfy/local-roots':
                data = {'ok': True, 'roots': {k: str(v) for k, v in store.roots().items()}, 'loras': store.lora_settings(), 'reset_at': store.index.get('reset_at', 0),'index_epoch':_library(handler.server).state['epoch']}
            else:
                resolve_root = _known_library_root if path.endswith('/history') else _template_root
                root = resolve_root(handler.server, q.get('directory', ''))
                if path.endswith('/history'):
                    data = store.history_page(root, q.get('template_path', ''), limit=q.get('limit',48), offset=q.get('offset',0), compact=q.get('compact','1')!='0', detail_id=q.get('detail_id'))
                else:
                    data = {'ok': True, 'logs': store.tag_logs(root), 'reset_at': store.index.get('reset_at', 0)}
            store.flush()
        handler._send_json(HTTPStatus.OK, data)
    except FileNotFoundError as exc:
        handler._send_json(HTTPStatus.NOT_FOUND, {'ok': False, 'error': str(exc)})
    except (ValueError, OSError) as exc:
        handler._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': str(exc)})
    return True


def _post(handler, path):
    if path == '/api/comfy/favorite':
        try:
            req = handler._read_json()
            with handler.server.storage_lock:
                data = _favorite(handler, req)
            handler._send_json(HTTPStatus.OK, data)
        except (ValueError, OSError) as exc:
            handler._send_json(HTTPStatus.BAD_REQUEST, {'ok':False,'error':str(exc)})
        return True
    if path == '/api/templates/action':
        try:
            req = handler._read_json()
            with handler.server.storage_lock:
                root = _template_root(handler.server, req.get('directory', ''))
                data = _library(handler.server).template_action(root, dict(req, children=req.get('children', 'preserve')))
            handler._send_json(HTTPStatus.OK, data)
        except (ValueError, OSError) as exc:
            handler._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': str(exc)})
        return True
    if path not in ('/api/templates/history', '/api/logs/save', '/api/comfy/local-root'):
        return False
    try:
        req = handler._read_json()
        if path == '/api/comfy/local-root':
            kind = req.get('type') if req.get('type') in ('temp', 'loras') else 'output'
            text = str(req.get('root') or '')
            if req.get('choose'):
                with handler.server.storage_lock:
                    store = _store(handler.server)
                    initial = text or (store.lora_root() if kind == 'loras' else store.roots().get(kind)) or ''
                text = _choose_work_directory(str(initial), 'ComfyUI ' + kind + ' 폴더 선택')
                if not text:
                    handler._send_json(HTTPStatus.OK, {'ok': True, 'cancelled': True})
                    return True
        with handler.server.storage_lock:
            store = _store(handler.server)
            if path == '/api/comfy/local-root':
                if kind == 'loras':
                    store.set_lora_root(text.strip())
                    base = store.lora_root() or ''
                else:
                    base = store.set_root(kind, text or str(store.roots().get(kind) or ''))
                data = {'ok': True, 'root': str(base), 'roots': {k: str(v) for k, v in store.roots().items()}, 'loras': store.lora_settings()}
            else:
                resolve_root = _known_library_root if path.endswith('/history') else _template_root
                root = resolve_root(handler.server, req.get('directory', ''))
                if path.endswith('/history'):
                    store.request_epoch=req.get('index_epoch')
                    rows = store.upsert(root, req.get('template_path', ''), req.get('items'))
                    data = {'ok': True, 'count': len(rows), 'items': rows, 'index_epoch':_library(handler.server).state['epoch'], 'reset_at': store.index.get('reset_at', 0)}
                else:
                    logs = req.get('logs')
                    if req.get('template_path') and isinstance(logs, list):
                        store.save_changes(root, req['template_path'], logs)
                    elif isinstance(logs, dict):
                        for key, rows in logs.items():
                            if key.startswith(root.name + '::') and isinstance(rows, list):
                                store.save_changes(root, key.split('::', 1)[1], rows)
                    else:
                        raise ValueError('태그 변경 기록이 없습니다.')
                    data = {'ok': True, 'reset_at': store.index.get('reset_at', 0)}
            store.flush()
        handler._send_json(HTTPStatus.OK, data)
    except (ValueError, OSError) as exc:
        handler._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': str(exc)})
    return True


# : stable journal identities, managed file locations, library and global recent views.
def _recycle(paths):
    """Use the operating system recycle bin. Never fall back to unlink."""
    paths = [Path(p).resolve() for p in paths if Path(p).exists()]
    if not paths:
        return
    if os.name == 'nt':
        import ctypes
        from ctypes import wintypes
        class SHFILEOPSTRUCTW(ctypes.Structure):
            _fields_ = [('hwnd', wintypes.HWND), ('wFunc', wintypes.UINT), ('pFrom', wintypes.LPCWSTR), ('pTo', wintypes.LPCWSTR), ('fFlags', ctypes.c_ushort), ('fAnyOperationsAborted', wintypes.BOOL), ('hNameMappings', ctypes.c_void_p), ('lpszProgressTitle', wintypes.LPCWSTR)]
        for path in paths:
            if str(path).startswith('\\\\') or ctypes.windll.kernel32.GetDriveTypeW(str(path.anchor)) != 3:
                raise OSError('이 경로는 시스템 휴지통 이동을 보장할 수 없습니다. 이미지 휴지통으로 이동을 선택하세요.')
        joined = '\0'.join(str(p) for p in paths) + '\0\0'
        # WANTNUKEWARNING keeps the OS warning if a local recycle operation cannot be undone.
        op = SHFILEOPSTRUCTW(None, 3, joined, None, 0x0040 | 0x0010 | 0x0004 | 0x0400 | 0x4000, False, None, None)
        result = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
        if result or op.fAnyOperationsAborted:
            raise OSError('시스템 휴지통 이동을 완료하지 못했습니다. 원본을 확인한 뒤 다시 시도하세요.')
        return
    if sys.platform == 'darwin':
        import subprocess
        for path in paths:
            subprocess.run(['osascript', '-e', 'on run argv\ntell application "Finder" to delete POSIX file (item 1 of argv)\nend run', str(path)], check=True, capture_output=True)
        return
    # Freedesktop trash, including restore metadata; same filesystem is not required.
    import shutil, datetime
    trash = Path(os.environ.get('XDG_DATA_HOME') or (Path.home() / '.local/share')) / 'Trash'
    (trash / 'files').mkdir(parents=True, exist_ok=True); (trash / 'info').mkdir(exist_ok=True)
    for path in paths:
        name = path.name; i = 1
        while (trash / 'files' / name).exists() or (trash / 'info' / (name + '.trashinfo')).exists():
            name = path.stem + '_' + str(i) + path.suffix; i += 1
        dest = trash / 'files' / name; info = trash / 'info' / (name + '.trashinfo')
        info.write_text('[Trash Info]\nPath=' + urllib.parse.quote(str(path)) + '\nDeletionDate=' + datetime.datetime.now().strftime('%Y-%m-%dT%H:%M:%S') + '\n', encoding='utf-8')
        try: shutil.move(str(path), str(dest))
        except Exception:
            info.unlink(missing_ok=True); raise


def _move(source, destination, *, keep_source=False):
    """Create a unique destination, keeping an independent copy when requested."""
    import shutil
    source, destination = Path(source).resolve(), Path(destination)
    destination = destination.parent.resolve() / destination.name if keep_source else destination.resolve()
    if source == destination:
        return source
    destination.parent.mkdir(parents=True, exist_ok=True)
    for i in range(10000):
        target = destination if not i else destination.with_name(destination.stem + '_' + str(i).zfill(3) + destination.suffix)
        if not keep_source:
            try:
                # Exclusive hard-link + unlink is a fast same-volume move without overwrite races.
                os.link(source, target)
            except FileExistsError:
                continue
            except OSError:
                pass  # Different volumes or filesystems without hard links use exclusive copying.
            else:
                try: source.unlink()
                except Exception:
                    target.unlink(missing_ok=True); raise
                return target
        try: out = target.open('xb')
        except FileExistsError: continue
        try:
            with out, source.open('rb') as inp: shutil.copyfileobj(inp, out, 1024 * 1024)
            shutil.copystat(source, target)
            if not keep_source: source.unlink()
            return target
        except Exception:
            target.unlink(missing_ok=True); raise
    raise ValueError('겹치지 않는 파일 이름을 만들 수 없습니다.')


class LibraryRegistry:
    """The management registry inside image_hash_index.json is authoritative.

    Journals contain details only. Listing/reading never enrolls a file or imports a log.
    Deleting registry entries, or the index file, disconnects them immediately.
    """
    def __init__(self,server):
        self.server=server;self.store=_store(server);self.cache={};self.sources={}
        self.ensureIndex()

    @property
    def state(self):return self.store.index['libraryIndex']
    @property
    def path(self):return self.store.index_path

    def ensureIndex(self):
        self.store.sync_index()
        if isinstance(self.store.index.get('libraryIndex'),dict):return
        settings,_=_read_storage(self.server.project_root)
        first=not settings.get('libraryIndexInitialized')
        registry={'version':1,'epoch':__import__('uuid').uuid4().hex,'createdAt':int(time.time()*1000),'assets':{},'sources':{},'templates':{},'retired':[]}
        self.store.index['libraryIndex']=registry
        # A missing index is a disconnect, never a request to rebuild from logs/backups.
        if first and self.store.index.get('entries'):
            self.import_legacy();self.store.index['reset_at']=0
        else:
            self.store.index['reset_at']=registry['createdAt']
            self.store.index['migration_disabled']=True
        self.store.dirty=True;self.store.flush()
        if first:
            for legacy in [self.server.project_root/'image_library_state.json',self.server.project_root/'image_library_state.json.bak',self.server.project_root/'logs'/'library_assets.json',self.server.project_root/'logs'/'library_assets.json.bak']:
                legacy.unlink(missing_ok=True)
        _write_storage(self.server.project_root,settings={'libraryIndexInitialized':True})
        self.prune_saved_favorites()

    def import_legacy(self):
        # One upgrade only, and only when the user's original index still exists.
        old_path=self.server.project_root/'image_library_state.json'
        if not old_path.exists():old_path=self.server.project_root/'logs'/'library_assets.json'
        old=_load_json_file(old_path,{});old_assets=old.get('assets',{}) if isinstance(old,dict) else {}
        rows={}
        for p in (self.server.project_root/'logs').glob('*.log.json'):
            md5=p.name[:-9]
            if len(md5)!=32:continue
            try:data=_read_journal(p)
            except (ValueError,OSError):continue
            for item in data.get('items',[]):
                if not isinstance(item,dict) or not item.get('id'):continue
                key=md5+':'+str(item['id']);row=copy.deepcopy(item);row.update(libraryKeyRegistry=key,sourceRegistry=md5);rows[key]=row
        for key,asset in old_assets.items():
            if key not in rows and isinstance(asset.get('recordLibrary'),dict):rows[key]=copy.deepcopy(asset['recordLibrary'])
        for key,row in rows.items():
            md5=key.split(':',1)[0];asset=copy.deepcopy(old_assets.get(key) or {})
            if asset.get('state') in ('purged','system-trash'):continue
            row.update(libraryKeyRegistry=key,sourceRegistry=md5)
            owner=row.get('owner') or (row.get('snapshot') or {}).get('owner') or asset.get('owner') or {}
            if not owner.get('directory') or not owner.get('path'):continue
            source_path=str((Path(owner['directory'])/owner['path']).resolve())
            entries=self.store.index.get('entries',{})
            if source_path not in entries:continue
            identity=asset.get('identity') or row.get('fileIdentity') or {}
            paths=[asset.get('location'),row.get('localPath'),identity.get('path'),self.direct_path(row)]
            indexed=any(path and str(Path(path).resolve()) in entries and (not identity.get('md5') or entries[str(Path(path).resolve())].get('md5')==identity['md5']) for path in paths)
            if not indexed:continue
            owner=dict(owner);owner['sourceRegistry']=md5;row['owner']=owner
            self.state['sources'].setdefault(md5,{'sourceRegistry':md5,'owner':owner,'state':'active','name':owner.get('name') or Path(owner['path']).name,'document':str(owner['path']).lower().endswith('.prompt.txt')})
            asset.update(record=row,owner=owner,sourceRegistry=md5,state=asset.get('state') or 'active')
            asset.pop('recordLibrary',None);asset['location']=asset.get('location') or row.get('localPath') or self.direct_path(row)
            asset['identity']=asset.get('identity') or row.get('fileIdentity') or {}
            self.state['assets'][key]=asset
        if isinstance(old,dict):self.state['templates']=copy.deepcopy(old.get('templates') or {})
        for token,record in self.state['templates'].items():
            if str((Path(record.get('directory') or '.')/record.get('path','')).resolve()) not in self.store.index.get('entries',{}):continue
            sid=record.get('sourceRegistry');owner=self.owner_for(Path(record.get('directory') or '.'),record.get('path',''),sid)
            self.state['sources'].setdefault(sid,{'sourceRegistry':sid,'owner':owner,'state':'trash','name':Path(record.get('path','')).name,'document':str(record.get('path','')).endswith('.prompt.txt')})
            if sid in self.state['sources']:self.state['sources'][sid]['state']='trash'
        self.state['templates']={k:r for k,r in self.state['templates'].items() if r.get('sourceRegistry') in self.state['sources']}
        # Enroll only source paths already present in the pre-upgrade index, not a folder scan.
        settings,files=_read_storage(self.server.project_root)
        root=getattr(self.server,'current_workdir',None) or Path(files.get('last_working_directory') or '.')
        for text in list(self.store.index.get('entries',{})):
            p=Path(text)
            if p.parent!=root or not (p.suffix.lower() in IMAGE_EXTENSIONS_ or p.name.endswith('.prompt.txt')):continue
            if any(a.get('location')==text for a in self.state['assets'].values()):continue
            if p.is_file():self.register_source(root,p.relative_to(root).as_posix(),save=False)
        # Legacy restore manifests are retired after a successful import, never read again.

    def save(self):
        self.state['revisionIndex']=self.state.get('revisionIndex',0)+1
        self.store.dirty=True
        if not getattr(self,'_batch_saving',False):self.store.flush()

    def output_root(self):
        root=self.store.roots().get('output')
        if not root or not root.is_dir():raise ValueError('ComfyUI output 폴더를 설정하세요.')
        return root

    def owner_for(self,root,relative,md5):
        return {'directory':str(root),'path':relative,'name':Path(relative).name,'key':json.dumps([str(root).replace('\\','/'),relative],ensure_ascii=False,separators=(',',':')),'sourceRegistry':md5}

    def register_source(self,root,relative,save=True,source_ids=None):
        p=_inside(root,relative)
        existing=source_ids.get(relative) if source_ids is not None else next((sid for sid,source in self.state['sources'].items() if source['owner']['directory']==str(root) and source['owner']['path']==relative),None)
        if existing and self.state['sources'][existing].get('state')=='active':return existing
        if not p.is_file():raise FileNotFoundError('등록할 템플릿 파일이 없습니다.')
        # Source identity is independent of image content and filename.
        sid=uuid.uuid4().hex
        self.store.index.setdefault('documents' if p.name.endswith('.prompt.txt') else 'template_instances',{})[str(p)]=sid
        owner=self.owner_for(root,relative,sid)
        self.state['sources'][sid]={'sourceRegistry':sid,'owner':owner,'state':'active','name':p.name,'document':p.name.lower().endswith('.prompt.txt'),'lastWork':int(p.stat().st_mtime*1000)}
        if save:self.save()
        return sid

    def register_manifest(self, root, manifest):
        source_ids = {}
        for sid, source in self.state['sources'].items():
            if source['owner']['directory'] == str(root):
                source_ids.setdefault(source['owner']['path'], sid)
        generated = {asset.get('location') for asset in self.state['assets'].values()}
        count, changed = 0, False
        for entry in manifest:
            relative = entry['path']
            if str(root / relative) in generated:
                continue
            if Path(relative).suffix.lower() not in IMAGE_EXTENSIONS_ and not relative.endswith('.prompt.txt'):
                continue
            prior = source_ids.get(relative)
            try:
                sid = self.register_source(root, relative, False, source_ids)
            except FileNotFoundError:
                continue
            source_ids[relative] = sid
            changed |= prior != sid
            count += 1
        if changed:
            self.save()
        return count

    def direct_path(self,row):
        info=self.store.image_info(row);root=self.store.roots().get('temp' if info.get('type')=='temp' else 'output')
        if not root or not info.get('filename'):return ''
        p=(root/str(info.get('subfolder') or '')/str(info['filename'])).resolve()
        return str(p) if self.store.inside(p,[root]) else ''

    def project(self,row,summary=False,roots=None):
        key=row['libraryKeyRegistry'];a=self.state['assets'].get(key)
        if a is None:raise FileNotFoundError('인덱스에서 연결 해제된 항목입니다.')
        if summary:
            item={k:copy.deepcopy(v) for k,v in row.items() if k!='snapshot'}
            snap=row.get('snapshot') or {};item['snapshot']={k:copy.deepcopy(snap[k]) for k in ('prompt','createdAt','generationMetadata') if k in snap}
        else:item=copy.deepcopy(row)
        source=self.state['sources'].get(a['sourceRegistry'],{});owner=copy.deepcopy(source.get('owner') or a.get('owner') or {})
        item.update(owner=owner,libraryKeyRegistry=key,sourceRegistry=a['sourceRegistry'],favoriteRegistry=bool(a.get('favorite')),trashRegistry=a.get('state')=='trash',deletedRegistry=False)
        if a.get('location'):item.update(localPath=a['location'],label=Path(a['location']).name)
        if a.get('identity'):item['fileIdentity']=copy.deepcopy(a['identity'])
        item['url']='/api/library/image?'+urllib.parse.urlencode({'key':key,'epochIndex':self.state['epoch'],'state':a.get('state','active'),'version':(a.get('identity') or {}).get('md5','')});item.pop('originalUrl',None)
        if summary:
            snap=item.get('snapshot') or {};item['snapshot']={k:copy.deepcopy(snap[k]) for k in ('prompt','createdAt','generationMetadata') if k in snap};item['summaryRegistry']=True
        item['fileWarnings']=copy.deepcopy(a.get('fileWarnings',[]));item['metadataOnly']=bool(a.get('metadataOnly'));item['deletedAtShell']=a.get('deletedAt',0)
        if not summary:item['sourceImages']=self.source_info(a['sourceRegistry'])
        item['fileStatus']=self.healthLibrary(item,roots);item['missingRegistry']=item['fileStatus']=='missing';item['unavailableLibrary']=item['fileStatus']=='unavailable'
        return item

    def scan(self):
        return [self.project(a['record'],True) for a in self.state['assets'].values() if a.get('record') and a.get('sourceRegistry') in self.state['sources']]

    def row(self,key,full=False):
        self.ensureIndex();a=self.state['assets'].get(str(key))
        if not a or a.get('sourceRegistry') not in self.state['sources']:raise FileNotFoundError('인덱스에서 제거된 항목입니다.')
        return self.project(a['record'],not full)

    def healthLibrary(self,item,roots=None):
        a=self.state['assets'].get(item['libraryKeyRegistry'])
        if not a:return 'disconnected'
        if a.get('metadataOnly'):return 'missing'
        try:
            roots=list(self.store.roots().values()) if roots is None else roots;p=Path(a.get('location') or '.').resolve()
            relevant=next((root for root in roots if p.is_relative_to(root)),None)
            if not relevant or not relevant.is_dir():return 'unavailable'
            return 'available' if p.is_file() else 'missing'
        except (OSError,ValueError):return 'unavailable'

    def file(self,item):
        # Lookup is by index key. No filename/hash discovery here.
        a=self.state['assets'].get(item['libraryKeyRegistry'])
        if not a:raise FileNotFoundError('인덱스 연결이 없습니다.')
        if a.get('metadataOnly'):raise FileNotFoundError('파일 연결 없이 기록만 보관 중입니다.')
        p=Path(a.get('location') or '.').resolve();roots=list(self.store.roots().values())
        if not self.store.inside(p,roots) or not p.is_file():raise FileNotFoundError('연결된 파일이 없습니다.')
        expected=a.get('identity') or {};ident=self.store.identity(p)
        if expected.get('md5') and ident['md5']!=expected['md5']:raise FileNotFoundError('기록된 위치에 다른 파일이 있습니다.')
        return p

    def detail(self,key):
        return self.row(key,True)

    def templates(self,root):
        rows=self.scan();result=[]
        for sid,source in self.state['sources'].items():
            if source.get('state')!='active' or Path(source.get('owner',{}).get('directory') or '.')!=root:continue
            owner=source['owner'];p=_inside(root,owner['path']);missing=not p.is_file()
            children=[r for r in rows if r['sourceRegistry']==sid and not r['trashRegistry']]
            live=sorted((r for r in children if r['fileStatus']=='available'),key=lambda r:(bool(r['favoriteRegistry']),_sort(r)),reverse=True)
            doc=source.get('document');url=(live[0]['url'] if live else '') if doc or missing else '/api/library/source?'+urllib.parse.urlencode({'sourceIndex':sid,'directory':str(root),'path':owner['path']})
            result.append({'sourceRegistry':sid,'owner':owner,'name':source.get('name') or p.name,'path':owner['path'],'count':len(children),'lastWork':max([source.get('lastWork',0)]+[_sort(r)[0] for r in children]),'document':bool(doc),'missingIndex':missing,'archived':missing,'url':url})
        return result

    def template_page(self,root,q):
        search=str(q.get('search','')).strip().casefold()
        sources={sid:s for sid,s in self.state['sources'].items() if s.get('state')=='active' and root and Path(s.get('owner',{}).get('directory') or '.')==root and search in str(s.get('name') or s.get('owner',{}).get('path','')).casefold()}
        stats={sid:{'count':0,'last':s.get('lastWork',0),'assets':[]} for sid,s in sources.items()}
        for asset in self.state['assets'].values():
            row=stats.get(asset.get('sourceRegistry'));record=asset.get('record')
            if row is not None and record and asset.get('state')!='trash':
                row['count']+=1;row['last']=max(row['last'],_sort(record)[0]);row['assets'].append(asset)
        names=lambda sid:(str(sources[sid].get('name') or sources[sid]['owner']['path']).casefold(),sid)
        order=sorted(sources,key=names if q.get('sort')=='name' else lambda sid:(-stats[sid]['last'],*names(sid)))
        offset=max(0,int(q.get('offset',0)));limit=max(1,min(48,int(q.get('limit',48))));selected=order[offset:offset+limit];end=offset+len(selected);result=[]
        for sid in selected:
            source=sources[sid];owner=source['owner'];p=_inside(root,owner['path']);missing=not p.is_file();doc=bool(source.get('document'));url=''
            if doc or missing:
                rows=[self.project(a['record'],True) for a in stats[sid]['assets']]
                live=sorted((r for r in rows if r['fileStatus']=='available'),key=lambda r:(bool(r['favoriteRegistry']),_sort(r)),reverse=True)
                if live:url=live[0]['url']
            else:url='/api/library/source?'+urllib.parse.urlencode({'sourceIndex':sid,'directory':str(root),'path':owner['path']})
            result.append({'sourceRegistry':sid,'owner':owner,'name':source.get('name') or p.name,'path':owner['path'],'count':stats[sid]['count'],'lastWork':stats[sid]['last'],'document':doc,'missingIndex':missing,'archived':missing,'url':url})
        return {'ok':True,'templates':result,'items':[],'total':len(order),'next_offset':end if end<len(order) else None,'index_epoch':self.state['epoch'],'reset_at':self.store.index.get('reset_at',0)}

    def list(self,q):
        self.ensureIndex();recent=q.get('view')=='recent';directory=q.get('directory')
        root=Path(directory).expanduser().resolve() if directory else getattr(self.server,'current_workdir',None)
        if q.get('view')=='templates':return self.template_page(root,q)
        templates=self.templates(root) if root and not recent else []
        mode=q.get('filter','all');sid=q.get('source');sources=self.state['sources']
        assets=[]
        for key,asset in self.state['assets'].items():
            record=asset.get('record');source_id=asset.get('sourceRegistry');source=sources.get(source_id)
            if not record or source is None or (sid and source_id!=sid):continue
            owner=source.get('owner') or asset.get('owner') or {}
            if not sid and not recent and root and Path(owner.get('directory') or '.')!=root:continue
            if (asset.get('state')=='trash')!=(mode=='trash'):continue
            if mode in ('favorites','ordinary') and bool(asset.get('favorite'))!=(mode=='favorites'):continue
            assets.append((key,asset))
        sort=q.get('sort','recent')
        if sort=='name':
            assets.sort(key=lambda entry:((Path(entry[1]['location']).name if entry[1].get('location') else str(entry[1]['record'].get('label',''))).casefold(),entry[0]))
        else:assets.sort(key=lambda entry:_command_sort(entry[1]['record']),reverse=sort!='oldest')
        offset=max(0,int(q.get('offset',0)));limit=max(1,min(96,int(q.get('limit',48))))
        page=list(enumerate(assets[offset:offset+limit],offset));end=offset+len(page)
        focus=q.get('focus_id')
        if focus and not any(key==focus or asset['record']['id']==focus for _,(key,asset) in page):
            target=next(((i,pair) for i,pair in enumerate(assets) if pair[0]==focus or pair[1]['record']['id']==focus),None)
            if target:page.append(target)
        selected=[];roots=list(self.store.roots().values());source_previews={}
        for position,(_,asset) in page:
            row=self.project(asset['record'],True,roots)
            row['orderIndex']=position
            source_id=row['sourceRegistry']
            if source_id not in source_previews:source_previews[source_id]=self.source_info(source_id)
            row['sourceImages']=source_previews[source_id]
            selected.append(row)
        trash=[dict(r,trashKeyRegistry=k) for k,r in self.state['templates'].items() if r.get('state')=='trash' and (not root or Path(r.get('directory') or '.')==root)]
        return {'ok':True,'templates':templates,'items':selected,'total':len(assets),'next_offset':end if end<len(assets) else None,'trashed_templates':trash,'revisionIndex':self.state.get('revisionIndex',0),'index_epoch':self.state['epoch'],'reset_at':self.store.index.get('reset_at',0)}

    def source_info(self,sid):
        source=self.state['sources'].get(sid)
        if not source:return None
        owner=source['owner'];document=bool(source.get('document'));original=''
        try:
            p=_inside(Path(owner['directory']),owner['path']);missing=not self.existsShell(p)
            if not document and not missing and source.get('state')=='active':original='/api/library/source?'+urllib.parse.urlencode({'sourceIndex':sid})
        except (OSError,ValueError):missing=True
        return {'sourceRegistry':sid,'name':source.get('name') or owner.get('path',''),'path':owner.get('path',''),'owner':copy.deepcopy(owner),'document':document,'missingIndex':missing,'originalUrlImages':original,'url':original}

    def matchingImages(self,q):
        mode=q.get('filter','all');sid=q.get('source') or ''
        if mode not in ('all','favorites','ordinary'):raise ValueError('이미지 필터가 올바르지 않습니다.')
        if sid and sid not in self.state['sources']:raise FileNotFoundError('템플릿을 찾을 수 없습니다.')
        return [key for key,a in self.state['assets'].items() if a.get('state')!='trash' and (not sid or a['sourceRegistry']==sid) and (mode=='all' or bool(a.get('favorite'))==(mode=='favorites'))]

    def delete_plan(self,q):
        import time,uuid
        now=time.time();plans=getattr(self.server,'delete_plans',{})
        plans={k:v for k,v in plans.items() if v['expires']>now};token=uuid.uuid4().hex
        plan={'epoch':self.state['epoch'],'keys':self.matchingImages(q),'filter':q.get('filter','all'),'source':q.get('source') or '', 'expires':now+300}
        plans[token]=plan;self.server.delete_plans=plans
        return {'ok':True,'token':token,'count':len(plan['keys']),'filter':plan['filter'],'source':plan['source']}

    def delete_matching(self,q):
        import time
        plan=getattr(self.server,'delete_plans',{}).pop(q.get('token'),None)
        if not plan or plan['expires']<time.time():raise ValueError('확인 시간이 지났습니다. 삭제 대상을 다시 확인해 주세요.')
        if plan['epoch']!=self.state['epoch']:raise ValueError('라이브러리가 변경되었습니다. 삭제 대상을 다시 확인해 주세요.')
        current=set(self.matchingImages(plan));keys=[key for key in plan['keys'] if key in current]
        result=self.bulkLibrary(keys,'trash');result.update(skipped=len(plan['keys'])-len(keys),requested=len(plan['keys']),deleted_keys=[key for key in keys if self.state['assets'].get(key,{}).get('state')=='trash'])
        return result

    def batch_plan(self,q):
        import uuid
        action=q.get('action');items=[]
        if action in ('trash','favorite'):
            if q.get('scope')=='template' and not q.get('source'):raise ValueError('생성 이미지를 관리할 템플릿을 선택하세요.')
            keys=self.matchingImages(q)
            if 'keys' in q:
                if not isinstance(q['keys'],list):raise ValueError('선택한 이미지 목록이 올바르지 않습니다.')
                requested=set(str(k) for k in q['keys']);keys=[key for key in keys if key in requested]
            items=[{'kind':'image','key':key,'label':Path(self.state['assets'][key].get('location') or '').name} for key in keys]
        elif action=='purge':
            token=q.get('template');rec=self.state['templates'].get(token) if token else None
            if token and (not rec or rec.get('state')!='trash'):raise ValueError('휴지통 템플릿을 찾을 수 없습니다.')
            keys=[key for key,a in self.state['assets'].items() if a.get('state')=='trash' and (not token or a['sourceRegistry']==rec['sourceRegistry'])]
            items=[{'kind':'image','key':key,'label':Path(self.state['assets'][key].get('location') or '').name} for key in keys]
            items += [{'kind':'template','key':key,'label':Path(r.get('path','')).name} for key,r in self.state['templates'].items() if r.get('state')=='trash' and (not token or key==token)]
        else:raise ValueError('지원하지 않는 일괄 작업입니다.')
        jobs=getattr(self.server,'batch_jobs',{});now=time.time();jobs={key:job for key,job in jobs.items() if job['expires']>now};token=uuid.uuid4().hex
        job={'enabled':bool(q.get('enabled',True)),'epoch':self.state['epoch'],'action':action,'items':items,'offset':0,'count':0,'failed':0,'skipped':0,'errors':[],'filter':q.get('filter','all'),'source':q.get('source') or '', 'expires':now+3600}
        jobs[token]=job;self.server.batch_jobs=jobs
        return {'ok':True,'token':token,'total':len(items),'images':sum(row['kind']=='image' for row in items),'templates':sum(row['kind']=='template' for row in items)}

    def batch_step(self,q):
        job=getattr(self.server,'batch_jobs',{}).get(q.get('token'))
        if not job or job['expires']<time.time():raise ValueError('작업 시간이 지났습니다. 남은 항목으로 다시 시작해 주세요.')
        if job['epoch']!=self.state['epoch']:raise ValueError('인덱스가 변경되어 작업을 중단했습니다.')
        limit=max(1,min(8,int(q.get('limit',1))));changed=[];label=''
        chunk=job['items'][job['offset']:job['offset']+limit]
        def valid(asset):
            return asset is not None and (asset.get('state')=='trash' if job['action']=='purge' else asset.get('state')!='trash' and (not job['source'] or asset['sourceRegistry']==job['source']) and (job['filter']=='all' or bool(asset.get('favorite'))==(job['filter']=='favorites')))
        before={}
        if job['action']=='trash':
            # Persist the complete chunk's logical intent before touching any physical file.
            # Per-file recovery journals survive until the final index commit succeeds.
            for row in chunk:
                asset=self.state['assets'].get(row['key'])
                if row['kind']!='image' or not valid(asset):continue
                before[row['key']]=copy.deepcopy(asset)
                pending=copy.deepcopy(asset)
                pending.update(state='trash',trash_return=asset.get('location',''),trash_favorite=bool(asset.get('favorite')),deletedAt=int(time.time()*1000),metadataOnly=True,fileWarnings=[],pendingTrash=True,trashBeforeMetadata=bool(asset.get('metadataOnly')))
                self.state['assets'][row['key']]=pending
            if before:self.save()
        self._batch_before=before;self._batch_saving=bool(before);self._batch_journals=[]
        try:
            for row in chunk:
                label=row['label'];key=row['key']
                try:
                    if row['kind']=='template':
                        rec=self.state['templates'].get(key)
                        if not rec or rec.get('state')!='trash':job['skipped']+=1
                        else:self.restore_template(key,True);job['count']+=1
                    else:
                        asset=before.get(key,self.state['assets'].get(key))
                        if not valid(asset):job['skipped']+=1
                        else:self.mutate(key,job['action'],{'enabled':job.get('enabled',True)});job['count']+=1;changed.append(key)
                except (OSError,ValueError) as exc:job['failed']+=1;job['errors'].append({'key':key,'error':str(exc)})
                job['offset']+=1
        finally:
            self._batch_saving=False
            try:
                if before:
                    self.save()
                    for path in self._batch_journals:
                        try:path.unlink(missing_ok=True)
                        except OSError:pass
            finally:self._batch_before={};self._batch_journals=[]
        job['expires']=time.time()+3600
        return {'ok':True,'done':job['offset']>=len(job['items']),'completed':job['offset'],'total':len(job['items']),'count':job['count'],'failed':job['failed'],'skipped':job['skipped'],'current':label,'errors':job['errors'][-5:],'changed_keys':changed}

    def output_status(self):
        root=self.store.roots().get('output')
        try:configured=bool(root and root.is_dir() and os.access(root,os.R_OK))
        except OSError:configured=False
        return {'ok':True,'configured':configured,'path':str(root or '')}

    def retiredIndex(self,key):return hashlib.sha256(str(key).encode()).hexdigest() in self.state['retired']

    def forget_many(self,keys,save=True,delete_sources=()):
        removed=[];identities=[];groups={};locations=[];retired=set(self.state['retired'])
        for key in keys:
            a=self.state['assets'].pop(str(key),None)
            if not a:continue
            self.state.setdefault('retiredOutputs',[]).append(hashlib.sha256(str(a['record']['id']).encode()).hexdigest())
            removed.append(str(key));identities.append({'id':str(a['record']['id']),'ownerKey':a['owner'].get('key')});retired.add(hashlib.sha256(str(key).encode()).hexdigest());locations.append(a.get('location'))
            groups.setdefault(a['sourceRegistry'],set()).add(str(a['record']['id']))
        self.state['retired']=sorted(retired)
        remaining={a.get('location') for a in self.state['assets'].values()}
        for location in locations:
            if location and location not in remaining:self.store.index['entries'].pop(location,None)
        for sid in delete_sources:
            source=self.state['sources'].pop(sid,None)
            if source:self.store.index['entries'].pop(str(Path(source['owner']['directory'])/source['owner']['path']),None)
            for token,rec in list(self.state['templates'].items()):
                if rec.get('sourceRegistry')==sid:self.state['templates'].pop(token,None)
        if save:self.save()  # The authoritative deletion survives optional journal/settings cleanup failures.
        for sid,ids in groups.items():
            try:
                if sid in delete_sources:self.store.log_path(sid).unlink(missing_ok=True);continue
                data=copy.deepcopy(self.store.read_log(sid));data['items']=[r for r in data.get('items',[]) if str(r.get('id')) not in ids]
                if data.get('items') or data.get('changes'):_save_json_file(self.store.log_path(sid),data)
                else:self.store.log_path(sid).unlink(missing_ok=True)
            except (ValueError,OSError):pass
        for sid in delete_sources:
            try:self.store.log_path(sid).unlink(missing_ok=True)
            except OSError:pass
        try:self.clear_caches();self.prune_saved_favorites()
        except (OSError,ValueError):pass
        if save:self.save()
        return {'ok':True,'removed_keys':removed,'removed_identities':identities,'removed_sources':list(delete_sources),'index_epoch':self.state['epoch']}

    def forgetIndex(self,key,save=True):
        result=self.forget_many([str(key)],save)
        if str(key) not in result['removed_keys']:result['removed_keys'].append(str(key))
        return result

    def forget_source(self,sid):
        keys=[k for k,a in self.state['assets'].items() if a['sourceRegistry']==sid]
        result=self.forget_many(keys,delete_sources=[sid]);result['removed_source']=sid;return result

    def clear_caches(self):
        self.store.journal_cache={};self.store.output_catalog=None
        for p in (self.server.project_root/'logs'/'image_file_operations').glob('*.json'):
            try:
                op=json.loads(p.read_text(encoding='utf-8'))
                if op.get('key') not in self.state['assets'] or op.get('epochIndex')!=self.state['epoch']:p.unlink()
            except (ValueError,OSError):pass

    def prune_saved_favorites(self):
        settings,_=_read_storage(self.server.project_root);favorites=settings.get('generationFavorites') or []
        by_owner={(a['owner'].get('key'),str(a['record']['id'])) for a in self.state['assets'].values() if a.get('favorite') and a.get('state')!='trash'}
        filtered=[r for r in favorites if ((r.get('owner') or (r.get('snapshot') or {}).get('owner') or {}).get('key'),str(r.get('id'))) in by_owner]
        if filtered!=favorites:_write_storage(self.server.project_root,settings={'generationFavorites':filtered})

    def source_from_req(self,root,req):
        sid=req.get('sourceIndex') or req.get('source')
        if sid and sid in self.state['sources']:return sid
        path=req.get('template_path','')
        return next((k for k,s in self.state['sources'].items() if Path(s['owner']['directory'])==root and s['owner']['path']==path),None)

    def _mutate_files(self,key,action,req):
        self.ensureIndex()
        if action in ('forget','disconnect'):return self.forgetIndex(key)
        item=self.row(key,True);a=self.state['assets'][key];health=self.healthLibrary(item)
        location=Path(a.get('location') or '.')
        exists=self.existsShell(location)
        if action in ('trash','restore','purge') and not exists:
            if action=='purge':
                if a.get('state')!='trash':raise ValueError('휴지통 항목만 완전히 삭제할 수 있습니다.')
                return self.forgetIndex(key)
            after=copy.deepcopy(a)
            if action=='trash':
                if a.get('state')=='trash':return {'ok':True,'item':item}
                after.update(state='trash',trash_return=str(location),trash_favorite=bool(a.get('favorite')),deletedAt=int(time.time()*1000),metadataOnly=True)
            else:
                if a.get('state')!='trash':raise ValueError('휴지통 항목이 아닙니다.')
                after.update(state='active',location=after.get('trash_return') or str(location),favorite=bool(after.get('trash_favorite')),metadataOnly=True)
            self.state['assets'][key]=after;self.save();return self.row(key,True)
        if action=='system-trash' and not exists:return self.forgetIndex(key)
        if action=='purge':
            if a.get('state')!='trash':raise ValueError('휴지통의 파일만 완전히 삭제할 수 있습니다.')
            p=self.file(item)
            if not p.is_relative_to(self.output_root()/'_Delete-Image'):raise ValueError('이미지 휴지통 밖의 파일입니다.')
            p.unlink();return self.forgetIndex(key)
        p=self.file(item)
        if action=='system-trash':_recycle([p]);return self.forgetIndex(key)
        after=copy.deepcopy(a);after.setdefault('original',str(p))
        if action=='favorite':
            if a.get('state')=='trash':raise ValueError('먼저 복원하세요.')
            enabled=bool(req.get('enabled',not a.get('favorite')));target=self.output_root()/'_Favorites-Image'/p.name if enabled else Path(after['original']);after.update(favorite=enabled,state='active')
        elif action=='trash':
            if a.get('state')=='trash':return {'ok':True,'item':item}
            target=self.output_root()/'_Delete-Image'/p.name;after.update(trash_return=str(p),trash_favorite=bool(a.get('favorite')),state='trash',deletedAt=int(time.time()*1000))
        elif action=='restore':
            if a.get('state')!='trash':raise ValueError('휴지통 항목이 아닙니다.')
            target=Path(a.get('trash_return') or after['original']);after.update(state='active',favorite=bool(a.get('trash_favorite')))
        elif action=='rename':
            name=_template_name(req.get('name'))
            if not Path(name).suffix:name+=p.suffix
            if Path(name).suffix.lower() not in IMAGE_EXTENSIONS_:raise ValueError('이미지 확장자를 유지하세요.')
            target=p.with_name(name);after['original']=str(Path(after['original']).with_name(name))
        else:raise ValueError('지원하지 않는 작업입니다.')
        folder=self.server.project_root/'logs'/'image_file_operations';folder.mkdir(parents=True,exist_ok=True)
        for i in range(10000):
            candidate=target if not i else target.with_name(target.stem+'_'+str(i).zfill(3)+target.suffix)
            if candidate==p or not candidate.exists():target=candidate;break
        op_path=folder/(__import__('uuid').uuid4().hex+'.json');op={'key':key,'epochIndex':self.state['epoch'],'source':str(p),'target':str(target),'after':after}
        _save_json_file(op_path,op)
        dest=_move(p,target);after['location']=str(dest);after['identity']=self.store.identity(dest);self.state['assets'][key]=after;self.save();op_path.unlink(missing_ok=True)
        self.store.output_catalog=None;return self.row(key,True)

    def recover_pending_trash(self):
        # A crash may happen after the chunk intent but before an individual move journal.
        # Finish only explicitly indexed pending actions; never discover unrelated files.
        for key,asset in list(self.state['assets'].items()):
            if not asset.get('pendingTrash'):continue
            original=copy.deepcopy(asset)
            original['state']='active';original['metadataOnly']=original.pop('trashBeforeMetadata',False)
            original.pop('pendingTrash',None)
            self.state['assets'][key]=original
            self.mutate(key,'trash',{})

    def recover(self):
        for p in (self.server.project_root/'logs'/'image_file_operations').glob('*.json'):
            try:
                op=json.loads(p.read_text(encoding='utf-8'));key=op.get('key');a=self.state['assets'].get(key)
                # An index disconnection always wins over a recovery record.
                if not a or op.get('epochIndex')!=self.state['epoch']:p.unlink();continue
                source=Path(op['source']);target=Path(op['target'])
                if not source.exists() and target.is_file():
                    ident=self.store.identity(target);expected=(a.get('identity') or {}).get('md5')
                    if expected and ident['md5']==expected:
                        after=op['after'];after.update(location=str(target),identity=ident);self.state['assets'][key]=after;self.save();p.unlink()
                elif source.exists():p.unlink()
            except (ValueError,OSError,KeyError):continue

    def bulkLibrary(self,keys,action):
        done=[];errors=[]
        for key in keys:
            try:self.mutate(key,action,{});done.append(key)
            except (OSError,ValueError) as exc:errors.append({'key':key,'error':str(exc)})
        return {'ok':True,'count':len(done),'failed':len(errors),'errors':errors}

    def safe_files(self,root):
        try:return _scan_workdir(root) if root.is_dir() else []
        except OSError:return []

    def verified_file(self,asset):
        # A logged filename is not permission to operate on a replacement file.
        if asset.get('metadataOnly'):raise FileNotFoundError('파일 연결 없이 기록만 보관 중입니다.')
        identity=asset.get('identity') or {}
        if not identity.get('md5'):raise FileNotFoundError('검증할 파일 식별 정보가 없습니다.')
        path=Path(asset.get('location') or '.').resolve()
        if not self.store.inside(path,list(self.store.roots().values())) or not path.is_file():raise FileNotFoundError('연결된 파일이 없습니다.')
        if self.store.identity(path)['md5']!=identity['md5']:raise FileNotFoundError('기록된 위치에 다른 파일이 있습니다.')
        return path

    def trash_path(self,path,hint=''):
        root=Path(hint) if hint else self.store.roots().get('output')
        if not root:return False
        return Path(path).resolve().is_relative_to((root/'_Delete-Image').resolve())

    def mutate(self,key,action,req):
        if action not in ('trash','restore','purge'):return self._mutate_files(key,action,req)
        self.ensureIndex();key=str(key);asset=getattr(self,'_batch_before',{}).get(key,self.state['assets'].get(key))
        if not asset:
            if action=='purge':return self.forgetIndex(key)
            raise FileNotFoundError('인덱스에서 제거된 항목입니다.')
        if action=='purge':
            if asset.get('state')!='trash':raise ValueError('휴지통 항목만 완전히 삭제할 수 있습니다.')
            warnings=[]
            try:
                path=self.verified_file(asset)
                if not self.trash_path(path,asset.get('trashRoot','')):raise ValueError('파일은 휴지통 밖에 있어 보존했습니다.')
                path.unlink()
            except (OSError,ValueError) as exc:warnings.append(str(exc))
            result=self.forgetIndex(key);result['fileWarnings']=warnings;return result
        trashing=action=='trash'
        if trashing and asset.get('state')=='trash':return self.row(key,True)
        if not trashing and asset.get('state')!='trash':raise ValueError('휴지통 항목이 아닙니다.')
        before=copy.deepcopy(asset);after=copy.deepcopy(asset)
        if trashing:
            after.update(state='trash',trash_return=asset.get('location',''),trash_favorite=bool(asset.get('favorite')),deletedAt=int(time.time()*1000))
        else:after.update(state='active',favorite=bool(asset.get('trash_favorite')))
        # Commit the user's action before any optional physical file operation.
        after['metadataOnly']=True;after['fileWarnings']=[]
        self.state['assets'][key]=after;self.save()
        dest=None;op_path=None
        try:
            # file() consults the current registry; use the unchanged identity/location.
            if before.get('metadataOnly'):raise FileNotFoundError('파일 연결 없이 기록만 보관 중입니다.')
            path=self.verified_file(before)
            if trashing:
                root=self.output_root();target=root/'_Delete-Image'/path.name;after['trashRoot']=str(root)
            else:target=Path(before.get('trash_return') or before.get('original') or '')
            if not trashing and not str(before.get('trash_return') or before.get('original') or ''):raise ValueError('복원할 파일 경로가 없습니다.')
            for i in range(10000):
                candidate=target if not i else target.with_name(target.stem+'_'+str(i).zfill(3)+target.suffix)
                if candidate==path or not candidate.exists():target=candidate;break
            folder=self.server.project_root/'logs'/'image_file_operations';folder.mkdir(parents=True,exist_ok=True)
            op_path=folder/(__import__('uuid').uuid4().hex+'.json')
            desired=copy.deepcopy(after);desired.update(location=str(target),identity=dict(before['identity'],path=str(target),filename=target.name),metadataOnly=False)
            op={'key':key,'epochIndex':self.state['epoch'],'source':str(path),'target':str(target),'after':desired}
            _save_json_file(op_path,op)
            dest=_move(path,target)
            after['location']=str(dest);after['identity']=dict(before['identity'],path=str(dest),filename=dest.name);after['metadataOnly']=False
            if dest!=target:
                op['target']=str(dest);op['after']['location']=str(dest);_save_json_file(op_path,op)
            after['location']=str(dest);after['identity']=dict(before.get('identity') or {},path=str(dest),filename=dest.name)
            after['metadataOnly']=False
        except (OSError,ValueError) as exc:
            after['fileWarnings']=[str(exc)]
            if not trashing and before.get('metadataOnly'):after['location']=before.get('trash_return') or before.get('location','')
        self.state['assets'][key]=after;self.save();self.store.output_catalog=None
        if op_path is not None:
            if getattr(self,'_batch_saving',False):self._batch_journals.append(op_path)
            else:
                try:op_path.unlink(missing_ok=True)
                except OSError:pass
        return self.row(key,not getattr(self,'_batch_saving',False))

    def trash_template(self,root,req):
        sid=self.source_from_req(root,req);source=self.state['sources'].get(sid)
        if not source:return {'ok':True,'files':self.safe_files(root)}
        owner=source['owner'];root=Path(owner['directory'])
        if source.get('state')=='trash':return {'ok':True,'files':self.safe_files(root)}
        token=__import__('uuid').uuid4().hex;keys=[k for k,a in self.state['assets'].items() if a['sourceRegistry']==sid and a.get('state')!='trash']
        rec={'state':'trash','directory':str(root),'path':owner['path'],'sourceRegistry':sid,'files':[],'childKeys':keys,'deletedAt':int(time.time()*1000),'metadataOnly':True,'fileWarnings':[],'pendingTrashPanel':True}
        source['state']='trash';self.state['templates'][token]=rec;self.save()
        # Every child is independent: a damaged file cannot veto a template action.
        if keys:
            plan=self.batch_plan({'action':'trash','scope':'template','source':sid,'keys':keys})
            while not self.batch_step({'token':plan['token'],'limit':8})['done']:pass
        try:
            original=_inside(root,owner['path'])
            expected=self.store.index.get('entries',{}).get(str(original))
            document=original.name.endswith('.prompt.txt') and self.store.index.get('documents',{}).get(str(original))==sid
            if self.existsShell(original) and not document and (not expected or self.store.identity(original)['md5']!=expected.get('md5')):raise ValueError('원본이 기록과 달라 원본과 태그 파일을 보존했습니다.')
            companions=[] if original.name.endswith('.prompt.txt') else [original.with_suffix('.txt'),original.with_name(original.stem+'_tag.txt'),*original.parent.glob(original.stem+'_tag_[0-9]*.txt')]
            paths=list(dict.fromkeys([original,*companions]));output=self.output_root();rec['trashRoot']=str(output)
        except (OSError,ValueError) as exc:
            paths=[];rec['fileWarnings'].append(str(exc))
        for path in paths:
            try:
                if not self.existsShell(path):continue
                expected=self.store.index.get('entries',{}).get(str(path))
                # Companion files are paired by the indexed template stem. Cache them before moving.
                if path==original and not expected and not document:raise FileNotFoundError('원본의 파일 식별 정보가 없어 파일을 보존했습니다.')
                actual=self.store.identity(path)
                if path==original and not document and expected and expected.get('md5')!=actual['md5']:raise FileNotFoundError('기록된 위치에 다른 파일이 있어 보존했습니다.')
                pair={'from':str(path),'to':str(output/'_Delete-Image'/'templates'/token/path.name),'identity':actual}
                rec['files'].append(pair);self.save()
                try:dest=_move(path,Path(pair['to']))
                except (OSError,ValueError):rec['files'].remove(pair);raise
                pair['to']=str(dest)
            except (OSError,ValueError) as exc:rec['fileWarnings'].append(str(exc))
            self.save()
        rec['metadataOnly']=not rec['files'];rec['pendingTrashPanel']=False;self.save()
        warnings=rec['fileWarnings']+[w for key in keys for w in self.state['assets'][key].get('fileWarnings',[])]
        return {'ok':True,'files':self.safe_files(root),'deleted':owner['path'],'child_result':{'count':len(keys),'errors':[]},'trashKeyRegistry':token,'fileWarnings':warnings,'metadataOnly':rec['metadataOnly']}

    def restore_template(self,token,purge=False):
        rec=self.state['templates'].get(token)
        if not rec or rec.get('state')!='trash':
            if purge:return {'ok':True}
            raise FileNotFoundError('휴지통에서 템플릿을 찾을 수 없습니다.')
        sid=rec['sourceRegistry'];source=self.state['sources'].get(sid);warnings=[]
        keys=[k for k,a in self.state['assets'].items() if a['sourceRegistry']==sid and a.get('state')=='trash']
        if purge:
            for key in keys:
                result=self.mutate(key,'purge',{});warnings.extend(result.get('fileWarnings',[]))
            for pair in rec.get('files',[]):
                try:
                    path=Path(pair['to'])
                    if not self.existsShell(path):continue
                    if not self.trash_path(path,rec.get('trashRoot','')):raise ValueError('파일은 휴지통 밖에 있어 보존했습니다.')
                    if self.store.identity(path)['md5']!=pair['identity']['md5']:raise ValueError('휴지통에 다른 파일이 있어 보존했습니다.')
                    path.unlink()
                except (OSError,ValueError) as exc:warnings.append(str(exc))
            self.state['templates'].pop(token,None)
            if not any(a['sourceRegistry']==sid for a in self.state['assets'].values()):result=self.forget_source(sid)
            else:
                if source:source['state']='active'
                self.save();result={'ok':True}
            result['fileWarnings']=warnings;return result
        # Restore records even if the original drive, directory or files are gone.
        newpath=None;moved=False
        try:
            root=Path(rec['directory']);original=_inside(root,rec['path']);ext='.prompt.txt' if original.name.endswith('.prompt.txt') else original.suffix;stem=original.name[:-len(ext)] if ext else original.name
            live=[pair for pair in rec.get('files',[]) if self.existsShell(Path(pair['to']))]
            for i in range(10000):
                newstem=stem+('_'+str(i).zfill(3) if i else '');newpath=original.with_name(newstem+ext)
                targets=[Path(pair['from']).with_name(newstem+Path(pair['from']).name[len(stem):]) for pair in live]
                if not any(p.exists() for p in [newpath,*targets]):break
            else:raise ValueError('복원할 파일 이름을 정하지 못했습니다.')
            for pair,target in zip(live,targets):
                try:
                    path=Path(pair['to'])
                    if not self.trash_path(path,rec.get('trashRoot','')):raise ValueError('휴지통 밖의 파일은 보존했습니다.')
                    if self.store.identity(path)['md5']!=pair['identity']['md5']:raise ValueError('휴지통에 다른 파일이 있어 보존했습니다.')
                    dest=_move(path,target);moved=True
                    self.store.identity(dest)
                except (OSError,ValueError) as exc:warnings.append(str(exc))
        except (OSError,ValueError) as exc:warnings.append(str(exc))
        if source:
            source['state']='active'
            if newpath is not None:
                root=Path(rec['directory']);source.update(name=newpath.name,owner=self.owner_for(root,newpath.relative_to(root).as_posix(),sid))
                self.store.index.setdefault('documents' if newpath.name.endswith('.prompt.txt') else 'template_instances',{})[str(newpath)]=sid
                for a in self.state['assets'].values():
                    if a['sourceRegistry']==sid:a['owner']=copy.deepcopy(source['owner']);a['record']['owner']=copy.deepcopy(source['owner'])
        for key in keys:
            row=self.mutate(key,'restore',{});warnings.extend(self.state['assets'][key].get('fileWarnings',[]))
        self.state['templates'].pop(token,None);self.save()
        return {'ok':True,'files':self.safe_files(Path(rec['directory'])),'path':source['owner']['path'] if source else '', 'metadataOnly':not moved,'fileWarnings':warnings}

    def recover_log_trash(self):
        changed=False
        for rec in self.state['templates'].values():
            if rec.get('state')!='trash' or not rec.get('pendingTrashPanel'):continue
            for key in rec.get('childKeys',[]):
                asset=self.state['assets'].get(key)
                if asset and asset.get('state')!='trash':self.mutate(key,'trash',{})
            rec['pendingTrashPanel']=False;rec['metadataOnly']=not rec.get('files');changed=True
        if changed:self.save()

    def template_action(self,root,req):
        if req.get('action')=='delete':return self.trash_template(root,req)
        sid=self.source_from_req(root,req);action=req.get('action')
        if not sid:
            if action in ('forget','disconnect','delete'):return {'ok':True,'files':_scan_workdir(root) if root.is_dir() else []}
            raise FileNotFoundError('인덱스에 연결된 템플릿이 없습니다.')
        source=self.state['sources'][sid];owner=source['owner'];p=_inside(root,owner['path'])
        if action in ('forget','disconnect'):
            result=self.forget_source(sid);result['files']=_scan_workdir(root) if root.is_dir() else [];return result
        if action in ('rename','duplicate'):
            result=_template_action(self.server,dict(req,template_path=owner['path'],directory=str(root)))
            if action=='duplicate':
                dest=_inside(root,result['path'])
                if not dest.name.endswith('.prompt.txt'):self.store.index.setdefault('template_instances',{})[str(dest)]=hashlib.md5(__import__('uuid').uuid4().bytes).hexdigest()
                self.register_source(root,result['path'])
            else:
                newp=_inside(root,result['path'])
                for group in ('documents','template_instances'):
                    d=self.store.index.setdefault(group,{})
                    if str(p) in d:d[str(newp)]=d.pop(str(p))
                source['owner']=self.owner_for(root,result['path'],sid);source['name']=newp.name
                for a in self.state['assets'].values():
                    if a['sourceRegistry']==sid:a['owner']=copy.deepcopy(source['owner']);a['record']['owner']=copy.deepcopy(source['owner'])
                self.save()
            return result
        raise ValueError('지원하지 않는 템플릿 작업입니다.')

    @staticmethod
    def existsShell(path):
        import stat
        try:return stat.S_ISREG(Path(path).stat().st_mode)
        except (OSError,ValueError):return False

    def trashShell(self,q):
        self.ensureIndex();kind=q.get('kind','all');query=str(q.get('search') or '').casefold();rows=[]
        parents={r['sourceRegistry'] for r in self.state['templates'].values() if r.get('state')=='trash'}
        if kind!='images':
            for token,rec in self.state['templates'].items():
                if rec.get('state')!='trash':continue
                children=[k for k,a in self.state['assets'].items() if a['sourceRegistry']==rec['sourceRegistry'] and a.get('state')=='trash']
                available=next((self.row(k) for k in children if self.healthLibrary(self.row(k))=='available'),None)
                rows.append({'kindShell':'template','trashKeyRegistry':token,'sourceRegistry':rec['sourceRegistry'],'name':Path(rec['path']).name,'owner':{'directory':rec['directory'],'path':rec['path']},'deletedAtShell':rec.get('deletedAt',0),'countShell':len(children),'url':available['url'] if available else '', 'metadataOnly':not any(self.existsShell(Path(p['to'])) for p in rec.get('files',[]))})
        if kind!='templates':
            for key,a in self.state['assets'].items():
                if a.get('state')!='trash':continue
                # Parent cards group their children by default. Image-only mode allows individual restoration.
                if kind=='all' and a['sourceRegistry'] in parents:continue
                row=self.row(key);row.update(kindShell='image',name=row.get('label') or str(row['id']));rows.append(row)
        rows=[r for r in rows if not query or query in (r.get('name','')+' '+r.get('owner',{}).get('path','')).casefold()]
        rows.sort(key=lambda r:r.get('deletedAtShell',0),reverse=True);offset=max(0,int(q.get('offset',0)));limit=max(1,min(96,int(q.get('limit',48))));end=min(len(rows),offset+limit)
        return {'ok':True,'items':rows[offset:end],'total':len(rows),'next_offset':end if end<len(rows) else None,'index_epoch':self.state['epoch']}

    def write_template_op(self,token,phase,sid,files,keys):
        folder=self.server.project_root/'logs'/'template_file_operations';folder.mkdir(parents=True,exist_ok=True)
        path=folder/(token+'.json');_save_json_file(path,{'epoch':self.state['epoch'],'token':token,'phase':phase,'sourceRegistry':sid,'files':files,'keys':keys});return path

    def recover_templates(self):
        for path in (self.server.project_root/'logs'/'template_file_operations').glob('*.json'):
            try:
                op=json.loads(path.read_text(encoding='utf-8'));sid=op['sourceRegistry'];token=op['token']
                # Removing the authoritative index always wins over recovery journals.
                if op['epoch']!=self.state['epoch'] or sid not in self.state['sources']:path.unlink();continue
                rec=self.state['templates'].get(token);trashing=op['phase']=='trash'
                if (trashing and rec and rec.get('state')=='trash') or (not trashing and not rec):path.unlink();continue
                for key in op['keys']:
                    asset=self.state['assets'].get(key)
                    if asset and (asset.get('state')=='trash')==trashing:self.mutate(key,'restore' if trashing else 'trash',{})
                for pair in reversed(op['files']):
                    source=Path(pair['from']);target=Path(pair['to'])
                    if not self.existsShell(target):continue
                    if self.store.identity(target)['md5']!=pair['identity']['md5']:raise ValueError('복원할 파일의 내용이 변경되었습니다.')
                    if self.existsShell(source):
                        if self.store.identity(source)['md5']!=pair['identity']['md5']:raise ValueError('원래 위치에 다른 파일이 있습니다.')
                        target.unlink()  # A hard-link/copy was completed before the interrupted unlink.
                    else:_move(target,source)
                path.unlink()
            except (OSError,ValueError,KeyError):continue


    def reconcileLibrary(self):
        # Explicit recovery checks only indexed assets. It never enrolls a discovered image.
        report={'available':0,'relinked':0,'missing':0,'unavailable':0,'deleted':0};errors=[];catalog={}
        for key,a in self.state['assets'].items():
            item=self.row(key);status=self.healthLibrary(item)
            if status=='unavailable':report['unavailable']+=1;continue
            try:self.file(item);report['available']+=1;continue
            except FileNotFoundError:pass
            wanted=(a.get('identity') or {}).get('md5');size=(a.get('identity') or {}).get('size')
            if not wanted:report['missing']+=1;continue
            bucket=(size,a.get('state')=='trash')
            if bucket not in catalog:
                matches={};root=self.store.roots().get('output')
                if root:
                    for folder,dirs,files in os.walk(root,followlinks=False):
                        dirs[:]=[d for d in dirs if not (Path(folder)/d).is_symlink() and (bucket[1] or d!='_Delete-Image')]
                        for name in files:
                            p=Path(folder)/name
                            if p.suffix.lower() not in IMAGE_EXTENSIONS_:continue
                            if bucket[1] and not p.is_relative_to(root/'_Delete-Image'):continue
                            try:
                                if size is not None and p.stat().st_size!=size:continue
                                ident=self.store.identity(p);matches.setdefault(ident['md5'],[]).append((p,ident))
                            except FileNotFoundError:continue
                catalog[bucket]=matches
            found=catalog[bucket].get(wanted,[])
            if len(found)==1:a.update(location=str(found[0][0]),identity=found[0][1]);report['relinked']+=1
            else:report['missing']+=1
        self.save();return {'ok':True,'report':report,'errors':errors,'index_epoch':self.state['epoch']}

    def cleanupIndex(self,root=None,sid=None):
        keys=[k for k,a in self.state['assets'].items() if (not sid or a['sourceRegistry']==sid) and (not root or Path(a['owner']['directory'])==root) and self.healthLibrary(self.row(k))=='missing']
        removed=[]
        for source_id,source in list(self.state['sources'].items()):
            if sid and source_id!=sid:continue
            if root and Path(source['owner']['directory'])!=root:continue
            p=Path(source['owner']['directory'])/source['owner']['path']
            if source.get('state')=='active' and p.parent.is_dir() and not p.exists():
                removed.append(source_id);keys.extend(k for k,a in self.state['assets'].items() if a['sourceRegistry']==source_id)
        result=self.forget_many(set(keys),delete_sources=removed);result['count']=len(result['removed_keys']);return result

def _sort(row):
    return (row.get('finishedAt') or row.get('startedAt') or 0,row.get('requestOrder') or 0,str(row.get('id','')))

def _command_sort(row):
    def number(value):
        try:
            return int(value or 0)
        except (TypeError, ValueError, OverflowError):
            return 0

    snapshot = row.get('snapshot') or {}
    stamp = (number(row.get('requestedAt')) or number(snapshot.get('createdAt'))
             or number(row.get('startedAt')) or number(row.get('finishedAt')))
    return stamp, number(row.get('requestOrder')), -number(row.get('outputIndex')), str(row.get('id') or '')


def _favorite(handler, req):
    lib = _library(handler.server)
    source = req.get('item') or {}; key = source.get('libraryKeyRegistry')
    if not key:
        owner = source.get('owner') or (source.get('snapshot') or {}).get('owner') or {}
        rows = lib.scan()
        match = next((r for r in rows if str(r['id']) == str(source.get('id')) and r.get('owner',{}).get('key') == owner.get('key')), None)
        if not match:
            info = lib.store.image_info(source)
            match = next((r for r in rows if r.get('owner',{}).get('key') == owner.get('key') and info.get('filename') and lib.store.image_info(r).get('filename') == info['filename']), None)
        if not match: raise ValueError('생성 기록 저장이 완료된 뒤 다시 시도해 주세요.')
        key = match['libraryKeyRegistry']
    item = lib.mutate(key, 'favorite', {'enabled':bool(req.get('enabled'))})
    path = lib.file(item); roots = lib.store.roots()
    kind = 'output' if path.is_relative_to(roots.get('output',path.parent)) else 'temp'
    base = roots.get(kind)
    if not base or not path.is_relative_to(base): raise ValueError('ComfyUI output/temp 경로를 확인해 주세요.')
    info = {'filename':path.name,'subfolder':path.parent.relative_to(base).as_posix(),'type':kind}
    if info['subfolder'] == '.': info['subfolder'] = ''
    identity = lib.store.identity(path)
    item.update(imageInfoMetadata=info, fileIdentity=identity, localPath=str(path), label=path.name)
    item['url'] = '/api/comfy/local-image?' + urllib.parse.urlencode(dict(info,md5=identity['md5'],size=identity['size'],keyIndex=item['libraryKeyRegistry']))
    item.pop('originalUrl',None); lib.store.flush()
    return {'ok':True,'item':item}


def _index_stamp(path):
    try:
        s=path.stat();return (s.st_mtime_ns,s.st_ctime_ns,s.st_size)
    except FileNotFoundError:return None

_init_store=ImageStore.__init__
def _init_index(self,root):
    _init_store(self,root);self.disk_stamp=_index_stamp(self.index_path)

def _sync_index(self):
    stamp=_index_stamp(self.index_path)
    if stamp==getattr(self,'disk_stamp',None):return False
    old=self.index;data=_load_json_file(self.index_path,{}) if stamp else {}
    if not isinstance(data,dict) or data.get('version')!=1:data={'version':1,'entries':{},'migrated_roots':[],'migration_disabled':True}
    data.setdefault('entries',{})
    prior_registry=old.get('libraryIndex') or {};prior_keys=set(prior_registry.get('assets',{}));prior_sources=set(prior_registry.get('sources',{}))
    changedIndex=False
    # Editing the hash index to remove a registered path disconnects it as well.
    registry=data.get('libraryIndex')
    if isinstance(registry,dict):
        for key,a in list(registry.get('assets',{}).items()):
            if a.get('sourceRegistry') not in registry.get('sources',{}):
                registry['assets'].pop(key,None);changedIndex=True;continue
            location=a.get('location')
            if location and location in old.get('entries',{}) and location not in data['entries']:
                registry['assets'].pop(key,None);changedIndex=True;token=hashlib.sha256(key.encode()).hexdigest()
                if token not in registry.setdefault('retired',[]):registry['retired'].append(token)
        for sid,source in list(registry.get('sources',{}).items()):
            location=str(Path(source['owner']['directory'])/source['owner']['path'])
            if source.get('state')=='active' and location in old.get('entries',{}) and location not in data['entries']:
                registry['sources'].pop(sid,None);changedIndex=True
                for key,a in list(registry.get('assets',{}).items()):
                    if a.get('sourceRegistry')==sid:registry['assets'].pop(key,None)
    if isinstance(registry,dict) and (prior_keys-set(registry.get('assets',{})) or prior_sources-set(registry.get('sources',{}))):
        changedIndex=True;registry['epoch']=__import__('uuid').uuid4().hex;registry['createdAt']=int(time.time()*1000)
    self.index=data;self.dirty=changedIndex;self.disk_stamp=stamp;self.journal_cache={};self.output_catalog=None
    return True

_flush_store=ImageStore.flush
def _flush_index(self):
    self.sync_index();_flush_store(self);self.disk_stamp=_index_stamp(self.index_path)
ImageStore.sync_reset=lambda self:None
ImageStore.__init__=_init_index
ImageStore.sync_index=_sync_index
ImageStore.flush=_flush_index

# Neither tag-log reads nor history reads discover membership.
ImageStore.migrate=lambda self,workdir:None

def _source_id(lib,root,path):
    return next((sid for sid,s in lib.state['sources'].items() if Path(s['owner']['directory'])==root and s['owner']['path']==path),None)

def _history_page(self,workdir,relative,limit=48,offset=0,compact=True,detail_id=None):
    lib=_library(self.serverIndex);sid=_source_id(lib,workdir,relative)
    rows=sorted((lib.row(k,not compact) for k,a in lib.state['assets'].items() if a['sourceRegistry']==sid and a.get('state')!='trash'),key=_command_sort,reverse=True)
    if detail_id is not None:rows=[r for r in rows if str(r['id'])==str(detail_id)]
    limit=max(0,min(96,int(limit)));offset=max(0,int(offset));selected=rows[offset:offset+limit] if limit else [];end=offset+len(selected)
    return {'ok':True,'items':selected,'total':len(rows),'offset':offset,'has_more':bool(limit and end<len(rows)),'next_offset':end if limit and end<len(rows) else None,'latest':rows[0] if not limit and rows else None,'index_epoch':lib.state['epoch'],'reset_at':self.index.get('reset_at',0)}
ImageStore.history_page=_history_page

def _history(self,workdir,relative):
    lib=_library(self.serverIndex);sid=_source_id(lib,workdir,relative)
    return [lib.row(k,True) for k,a in lib.state['assets'].items() if a['sourceRegistry']==sid and a.get('state')!='trash']
ImageStore.history=_history


def _upsert(self,workdir,relative,items):
    lib=_library(self.serverIndex)
    if not isinstance(items,list):raise ValueError('생성 이력 배열이 없습니다.')
    sid=_source_id(lib,workdir,relative);accepted=[]
    epoch=getattr(self,'request_epoch',None)
    for item in items:
        if not isinstance(item,dict) or not item.get('id'):continue
        if hashlib.sha256(str(item['id']).encode()).hexdigest() in lib.state.get('retiredOutputs',[]):continue
        # Existing records can be updated, but a disconnected record is not admitted again.
        candidate=(sid+':'+str(item['id'])) if sid else None
        known=lib.state['assets'].get(candidate) if candidate else None
        if not known:
            started=item.get('startedAt') or 0
            if epoch!=lib.state['epoch'] or started<lib.state['createdAt']:continue
            info = self.image_info(item)
            expected = item.get('fileIdentity') or {}
            if info.get('generation_id'):
                try:
                    p, identity = self.resolve_generated(info, expected)
                except (OSError, ValueError):
                    continue
            else:
                p = Path(item.get('localPath') or lib.direct_path(item) or '.')
                if not self.inside(p, list(self.roots().values())) or not p.is_file():
                    continue
                identity = self.identity(p)
                if expected.get('md5') and identity['md5'] != expected['md5']:
                    continue
            if not sid:
                sid=lib.register_source(workdir,relative,save=False);candidate=sid+':'+str(item['id'])
            if lib.retiredIndex(candidate):continue
            owner=lib.state['sources'][sid]['owner'];record=copy.deepcopy(item);record.update(owner=copy.deepcopy(owner),libraryKeyRegistry=candidate,sourceRegistry=sid)
            known={'assetId':uuid.uuid4().hex,'record':record,'sourceRegistry':sid,'owner':copy.deepcopy(owner),'location':str(p),'identity':identity,'state':'active','favorite':False}
            lib.state['assets'][candidate]=known
        else:
            # Accepted output snapshots are immutable; delayed browser history cannot
            # overwrite detail or re-admit a trashed output.
            if known.get('state')!='active':continue
        accepted.append(candidate)
    if accepted:
        # SQLite owns generated records; do not rewrite every prior snapshot into JSON.
        lib.save()
    return [lib.row(k,True) for k in accepted]
ImageStore.upsert=_upsert


def _tag_logs(self,workdir):
    lib=_library(self.serverIndex);result={}
    for sid,source in lib.state['sources'].items():
        if Path(source['owner']['directory'])!=workdir:continue
        try:data=self.read_log(sid)
        except (ValueError,OSError):continue
        if data.get('changes'):result[workdir.name+'::'+source['owner']['path']]=data['changes']
    return result
ImageStore.tag_logs=_tag_logs

_save_changes=ImageStore.save_changes
def _save_registered_changes(self,workdir,relative,rows):
    lib=_library(self.serverIndex)
    if not _source_id(lib,workdir,relative):return
    return _save_changes(self,workdir,relative,rows)
ImageStore.save_changes=_save_registered_changes


def _known_library_root(server,directory=''):
    root=Path(directory).expanduser().resolve() if directory else getattr(server,'current_workdir',None)
    if not isinstance(root,Path):raise ValueError('작업 폴더를 선택하세요.')
    lib=_library(server)
    if root==getattr(server,'current_workdir',None) or any(Path(s['owner']['directory'])==root for s in lib.state['sources'].values()):
        server.template_allowed_roots=getattr(server,'template_allowed_roots',set());server.template_allowed_roots.add(str(root));return root
    return _template_root(server,str(root))


def _library(server):
    _store(server)
    if not hasattr(server,'libraryRegistry'):server.libraryRegistry=LibraryRegistry(server)
    lib=server.libraryRegistry
    lib.ensureIndex()
    if time.monotonic() >= getattr(lib, '_recover_after', 0):
        lib._recover_after = time.monotonic() + 30
        lib.recover()
        lib.recover_pending_trash()
        lib.recover_log_trash()
        lib.recover_templates()
    return lib


def _route(handler,path,post=False):
    if not path.startswith('/api/library/'):return False
    try:
        q=handler._read_json() if post else {k:v[0] for k,v in urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query).items()}
        with handler.server.storage_lock:
            lib=_library(handler.server);data=None;file=None
            if not post:
                if path=='/api/library/output-status':data=lib.output_status()
                elif path=='/api/library/trash':data=lib.trashShell(q)
                elif path=='/api/library/index':data=lib.list(q)
                elif path=='/api/library/item':data={'ok':True,'item':lib.detail(q.get('key'))}
                elif path=='/api/library/image':
                    if q.get('epochIndex') and q['epochIndex']!=lib.state['epoch']:raise FileNotFoundError('인덱스 연결이 해제되었습니다.')
                    key=q.get('key');asset=lib.state['assets'].get(key)
                    if not asset or asset.get('sourceRegistry') not in lib.state['sources']:raise FileNotFoundError('인덱스에서 제거된 항목입니다.')
                    if asset.get('state','active')!=q.get('state','active'):raise FileNotFoundError('이미지 상태가 변경되었습니다.')
                    if q.get('version') and q['version']!=(asset.get('identity') or {}).get('md5'):raise FileNotFoundError('이미지 내용이 변경되었습니다.')
                    file=lib.file({'libraryKeyRegistry':key})
                elif path=='/api/library/source':
                    sid=q.get('sourceIndex') or _source_id(lib,Path(q.get('directory') or '.').resolve(),q.get('path',''))
                    source=lib.state['sources'].get(sid)
                    if not source or source.get('state')!='active':raise FileNotFoundError('인덱스에 연결된 원본이 없습니다.')
                    file=_inside(Path(source['owner']['directory']),source['owner']['path'])
                    if not file.is_file():raise FileNotFoundError('원본 파일이 없습니다.')
                elif path=='/api/library/revision':data={'ok':True,'index_epoch':lib.state['epoch'],'revisionIndex':lib.state.get('revisionIndex',0)}
                elif path=='/api/library/membership':
                    data={'ok':True,'items':[{'id':a['record']['id'],'owner':a['owner'],'libraryKeyRegistry':k,'favoriteRegistry':bool(a.get('favorite')),'trashRegistry':a.get('state')=='trash','url':'/api/library/image?'+urllib.parse.urlencode({'key':k,'epochIndex':lib.state['epoch']})} for k,a in lib.state['assets'].items() if a.get('record') and a.get('state')=='active' and a.get('sourceRegistry') in lib.state['sources']],'index_epoch':lib.state['epoch'],'revisionIndex':lib.state.get('revisionIndex',0),'sourcesIndex':list(lib.state['sources']),'reset_at':lib.store.index.get('reset_at',0)}
                else:raise ValueError('지원하지 않는 요청입니다.')
            elif path=='/api/library/register':
                root=_known_library_root(handler.server,q.get('directory',''))
                data={'ok':True,'count':lib.register_manifest(root,_scan_workdir(root))}
            elif path=='/api/library/reconcile':data=lib.reconcileLibrary()
            elif path=='/api/library/cleanup':
                root=Path(q['directory']).resolve() if q.get('directory') else None;data=lib.cleanupIndex(root,q.get('source'))
            elif path=='/api/library/reset':
                count=len(lib.state['assets']);old_epoch=lib.state['epoch'];lib.store.index.pop('libraryIndex',None);lib.store.index['entries']={};lib.store.index['documents']={};lib.store.index['template_instances']={};lib.store.dirty=True;lib.store.flush();lib.ensureIndex();lib.clear_caches();lib.prune_saved_favorites();data={'ok':True,'count':count,'index_epoch':lib.state['epoch'],'reset_at':lib.store.index.get('reset_at',0)}
            elif path=='/api/library/template':
                if q.get('action')=='forget' and q.get('token'):
                    record=lib.state['templates'].get(q['token']);data=lib.forget_source(record['sourceRegistry']) if record else {'ok':True}
                elif q.get('action') in ('restore','purge'):data=lib.restore_template(q.get('token'),q['action']=='purge')
                else:
                    source=lib.state['sources'].get(q.get('sourceIndex') or q.get('source'))
                    root=Path(source['owner']['directory']) if source else _known_library_root(handler.server,q.get('directory',''));data=lib.template_action(root,q)
            elif path=='/api/library/batch-plan':data=lib.batch_plan(q)
            elif path=='/api/library/batch-step':data=lib.batch_step(q)
            elif path=='/api/library/delete-plan':data=lib.delete_plan(q)
            elif path=='/api/library/delete-matching':data=lib.delete_matching(q)
            elif path=='/api/library/action':
                action=q.get('action')
                if action=='empty':
                    root=Path(q['directory']).resolve() if q.get('directory') else None;source=q.get('source');keys=[k for k,a in lib.state['assets'].items() if a.get('state')=='trash' and (not root or Path(a['owner']['directory'])==root) and (not source or a['sourceRegistry']==source)]
                    data=lib.bulkLibrary(keys,'purge')
                    for token,rec in list(lib.state['templates'].items()):
                        if (not root or Path(rec['directory'])==root) and (not source or rec.get('sourceRegistry')==source):
                            try:lib.restore_template(token,True);data['count']+=1
                            except (OSError,ValueError) as exc:data['errors'].append({'key':token,'error':str(exc)});data['failed']+=1
                else:
                    result=lib.mutate(q.get('key'),action,q);data=result if isinstance(result,dict) and result.get('ok') else {'ok':True,'item':result}
            elif path=='/api/library/workdir':
                if q.get('sourceIndex'):
                    source=lib.state['sources'].get(q['sourceIndex'])
                    if not source:raise FileNotFoundError('템플릿을 찾을 수 없습니다.')
                    owner=source['owner']
                else:owner=lib.row(q.get('key'),True)['owner']
                root=Path(owner['directory']);target=_inside(root,owner['path'])
                if not target.is_file():raise FileNotFoundError('템플릿 파일이 없습니다. 기록 삭제 또는 다른 템플릿을 선택하세요.')
                handler.server.current_workdir=root;_template_root(handler.server);_write_storage(handler.server.project_root,file_updates={'last_working_directory':str(root),'last_image_path':owner['path']});data={'ok':True,'path':str(root),'name':root.name,'owner':owner,'files':_scan_workdir(root)}
            elif path=='/api/library/open-folder':
                p=lib.file(lib.row(q.get('key')));_open_generated_image_directory(p.parent);data={'ok':True,'folder':str(p.parent)}
            else:raise ValueError('지원하지 않는 요청입니다.')
            lib.store.flush()
            if data is not None:
                data.setdefault('index_epoch',lib.state['epoch']);data.setdefault('reset_at',lib.store.index.get('reset_at',0))
        if file is not None:
            if q.get('thumbnail')=='1' and path=='/api/library/image':file=_library_thumbnail(handler.server.project_root,file,asset)
            handler._send_local_file(file, cache_control='private, max-age=300' if q.get('version') else 'no-store')
        else:handler._send_json(HTTPStatus.OK,data)
    except FileNotFoundError as exc:handler._send_json(HTTPStatus.NOT_FOUND,{'ok':False,'error':str(exc)})
    except (ValueError,OSError) as exc:handler._send_json(HTTPStatus.BAD_REQUEST,{'ok':False,'error':str(exc)})
    return True

COMFY_FILE_WAIT_SECONDS = 20


def _comfy_file_ready(path):
    size = path.stat().st_size
    if path.suffix.lower() != '.png':
        return size > 0
    if size < 20:
        return False
    with path.open('rb') as stream:
        stream.seek(-12, os.SEEK_END)
        return stream.read(12) == b'\x00\x00\x00\x00IEND\xae\x42\x60\x82'


def _bind_completed_images(server, images, base_url, prompt_id):
    # A filename is reusable after deletion. Bind this completion to the bytes
    # observed for this job, never to a historical filename alias.
    receipts = getattr(server, 'completed_images', None)
    if receipts is None:
        receipts = server.completed_images = {}
    store = _store(server)
    roots = store.roots()
    now = time.monotonic()
    waiting = False
    active_tokens = set()
    for image in images:
        token = hashlib.sha256(json.dumps([base_url, prompt_id, image['filename'], image.get('subfolder', ''), image.get('type', 'output')], ensure_ascii=False).encode()).hexdigest()
        active_tokens.add(token)
        receipt = receipts.setdefault(token, {'path': None, 'identity': None, 'until': now + COMFY_FILE_WAIT_SECONDS})
        root = roots.get('temp' if image.get('type') == 'temp' else 'output')
        if not receipt['identity'] and now < receipt.get('until', 0):
            if root:
                try:
                    _, path = _find_generated_image(str(root), image.get('subfolder'), image['filename'], image.get('type', 'output'))
                except ValueError:
                    receipt['until'] = 0
                except OSError:
                    pass
                else:
                    try:
                        if _comfy_file_ready(path):
                            receipt.update(path=str(path), identity=store.identity(path))
                    except (OSError, ValueError):
                        pass  # The output may still be arriving or locked by its writer.
            waiting = waiting or (not receipt['identity'] and now < receipt.get('until', 0))
        if receipt['identity']:
            image.update(fileIdentity=copy.deepcopy(receipt['identity']), localPath=receipt['path'])
        image['generation_id'] = token
        params = {k: image.get(k, '') for k in ('filename', 'subfolder', 'type', 'generation_id')}
        if receipt['identity']:
            params.update(md5=receipt['identity']['md5'], size=receipt['identity']['size'])
        image['url'] = '/api/comfy/image?' + urllib.parse.urlencode(params)
    excess = len(receipts) - max(512, len(active_tokens))
    if excess > 0:
        for key in [key for key in receipts if key not in active_tokens][:excess]:
            del receipts[key]
    store.flush()
    return waiting


def _rename_legacy_inpaint_images(server, images, job):
    targets, moved = job
    root = _store(server).roots().get('output')
    if root is None:
        return []
    warnings = []
    for image in images:
        node = image['node_id']
        if node not in targets or image['type'] != 'output':
            continue
        key = (node, image['subfolder'], image['filename'])
        if key not in moved:
            try:
                _, path = _find_generated_image(str(root), image['subfolder'], image['filename'], 'output')
                if not _comfy_file_ready(path):
                    continue
            except (OSError, ValueError):
                continue
            try:
                moved[key] = (_move(path, targets[node]), None)
            except (OSError, ValueError) as error:
                moved[key] = (path, f'{image["filename"]} 이름 변경 실패: {error}')
        path, warning = moved[key]
        if warning:
            warnings.append(warning)
        image.update(filename=path.name, subfolder=path.parent.relative_to(root).as_posix() if path.parent != root else '')
    return warnings


def _copy_completed_inpaint_images(images, job):
    folder, nodes, copied = job
    warnings = []
    for image in images:
        if image['node_id'] not in nodes or image['type'] != 'output' or not image.get('localPath'):
            continue
        token = image['generation_id']
        if token in copied:
            continue
        path = Path(image['localPath'])
        try:
            _move(path, folder / path.name, keep_source=True)
            copied.add(token)
        except (OSError, ValueError) as error:
            warnings.append(f'{path.name} 원본 폴더 저장 실패: {error}')
    return warnings


def _resolve_indexed(self,info,expected=None):
    lib=_library(self.serverIndex);expected=expected or {};wanted=expected.get('md5') or info.get('md5');key=info.get('keyIndex')
    generation = info.get('generation_id')
    if generation:
        receipt = getattr(self.serverIndex, 'completed_images', {}).get(generation)
        if not receipt:
            # After a bridge restart, the durable URL may recover only the exact
            # output path AND content hash, never a filename alias from the registry.
            root = self.roots().get('temp' if info.get('type') == 'temp' else 'output')
            if not root or not wanted:
                raise FileNotFoundError('이 생성 작업의 완료 이미지 파일을 찾을 수 없습니다.')
            _, path = _find_generated_image(str(root), info.get('subfolder'), filename=info.get('filename'), image_type=info.get('type', 'output'))
            identity = self.identity(path)
            if identity['md5'] != wanted or (info.get('size') and identity['size'] != int(info['size'])):
                raise FileNotFoundError('완료 이미지 경로에 다른 생성 작업의 파일이 있습니다.')
            return path, identity
        if not receipt.get('path'):
            raise FileNotFoundError('이 생성 작업의 완료 이미지 파일을 찾을 수 없습니다.')
        path = Path(receipt['path'])
        if not self.inside(path, list(self.roots().values())) or not path.is_file():
            raise FileNotFoundError('이 생성 작업의 완료 이미지가 이동되거나 삭제되었습니다.')
        identity = self.identity(path)
        if identity['md5'] != receipt['identity']['md5'] or identity['size'] != receipt['identity']['size']:
            raise FileNotFoundError('완료 이미지 경로에 다른 생성 작업의 파일이 있습니다.')
        return path, identity
    if key:return lib.file(lib.row(key,True)),lib.state['assets'][key].get('identity') or {}
    # Legacy URLs may resolve their exact path and expected content only.
    # Never substitute another registered image by filename or matching hash.
    root=self.roots().get('temp' if info.get('type')=='temp' else 'output')
    if root and wanted and info.get('filename'):
        _,p=_find_generated_image(str(root),info.get('subfolder'),filename=info['filename'],image_type=info.get('type','output'))
        if not p.is_relative_to(root/'_Delete-Image') and p.is_file():
            ident=self.identity(p)
            if ident['md5']==wanted:return p,ident
    raise FileNotFoundError('연결된 이미지 파일을 찾을 수 없습니다.')
ImageStore.resolve_generated=_resolve_indexed

def _inpaint_png(value):
    if not isinstance(value, str) or not value.startswith('data:image/png;base64,'):
        raise ValueError('PNG 이미지가 필요합니다.')
    raw = base64.b64decode(value.split(',', 1)[1], validate=True)
    if len(raw) < 24 or raw[:8] != b'\x89PNG\r\n\x1a\n':
        raise ValueError('올바른 PNG 파일이 아닙니다.')
    w, h = struct.unpack('>II', raw[16:24])
    if not (0 < w <= 8192 and 0 < h <= 8192 and w*h <= MAX_INPAINT_PIXELS):
        raise ValueError('인페인트 PNG 크기를 확인하세요.')
    return raw


def _write_inpaint(path, raw):
    import tempfile
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=path.name+'.', suffix='.tmp', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(raw); f.flush(); os.fsync(f.fileno())
        _replace_after_sharing_violation(tmp, path)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)


def _choose_image():
    return _native_file_dialog('image', '인페인트 이미지 업로드')


def _get_inpaint_source(server, token):
    with server.storage_lock:
        source = server.inpaint_sources.get(token)
        if source is not None:
            server.inpaint_sources.move_to_end(token)
        return source


def _inpaint_source_action(handler, req):
    if not isinstance(req, dict):
        raise ValueError('인페인트 요청을 확인하세요.')
    server = handler.server
    directory = server.project_root / 'user_data' / 'inpaint_mask'
    crop_file = directory / 'crop_area.json'
    recent_file = directory / 'recent.json'
    action = req.get('action')

    def read_map(path):
        try:
            data = json.loads(path.read_text(encoding='utf-8'))
            return data if isinstance(data, dict) else {}
        except FileNotFoundError:
            return {}

    def write_map(path, data):
        directory.mkdir(parents=True, exist_ok=True)
        _atomic_write_text(path, json.dumps(data, ensure_ascii=False, indent=2))

    def recents(data):
        rows = sorted(data.items(), key=lambda pair: pair[1]['updated'], reverse=True)
        return [{'hash': key, 'name': Path(row['path']).name} for key, row in rows[:30]]

    def data_url(file):
        mime = mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
        return 'data:'+mime+';base64,'+base64.b64encode(file.read_bytes()).decode()

    if action == 'list':
        with server.storage_lock:
            rows = recents(read_map(recent_file))
        handler._send_json(HTTPStatus.OK, {'ok': True, 'recent': rows})
        return

    if action == 'remove-recent':
        with server.storage_lock:
            recent = read_map(recent_file)
            if recent.pop(str(req.get('hash')), None) is not None:
                write_map(recent_file, recent)
        handler._send_json(HTTPStatus.OK, {'ok': True, 'recent': recents(recent)})
        return

    if action == 'thumbnail':
        digest = str(req.get('hash'))
        with server.storage_lock:
            row = read_map(recent_file).get(digest)
        if not row or len(digest) != 32 or any(c not in '0123456789abcdef' for c in digest):
            raise ValueError('최근 작업을 찾을 수 없습니다.')
        thumbnail = directory / 'thumbs' / (digest + '.png')
        image = thumbnail if thumbnail.is_file() else Path(row['path'])
        if not image.is_file():
            raise ValueError('최근 작업의 원본 파일을 찾을 수 없습니다.')
        handler._send_json(HTTPStatus.OK, {'ok': True, 'url': data_url(image)})
        return

    owner = (req.get('item') or {}).get('owner')
    if action == 'choose':
        chosen = _choose_image()
        if not chosen:
            handler._send_json(HTTPStatus.OK, {'ok': True, 'cancelled': True})
            return
        image = Path(chosen).resolve()
        if image.suffix.lower() not in IMAGE_EXTENSIONS_ or not image.is_file():
            raise ValueError('이미지 파일을 선택하세요.')
        with server.storage_lock:
            _library(server).register_source(image.parent, image.name, True)
            server.template_allowed_roots.add(str(image.parent))
    elif action == 'upload':
        raw = _inpaint_png(req.get('image'))
        name = Path(str(req.get('name') or '').replace('\\', '/')).stem
        name = re.sub(r'[<>:"|?*\x00-\x1f]', '_', name)[:96].strip('. ') or 'image'
        if re.fullmatch(r'(?i)(CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³])(?:\..*)?', name):
            name = '_' + name
        digest = hashlib.md5(raw, usedforsecurity=False).hexdigest()
        image = directory / 'uploads' / digest / (name + '.png')
        with server.storage_lock:
            if not image.is_file():
                _write_inpaint(image, raw)
            _library(server).register_source(image.parent, image.name, True)
            server.template_allowed_roots.add(str(image.parent))
    elif action == 'bind':
        with server.storage_lock:
            store = _store(server)
            item = req.get('item') or {}
            image, _ = store.resolve_generated(store.image_info(item), item.get('fileIdentity'))
            store.flush()
    elif action == 'reopen':
        with server.storage_lock:
            row = read_map(recent_file).get(str(req.get('hash')))
        if not row or not Path(row['path']).is_file():
            raise ValueError('최근 작업의 원본 파일을 찾을 수 없습니다.')
        image, owner = Path(row['path']), row.get('owner')
    elif action in ('save-mask', 'save-crop', 'touch'):
        token = str(req.get('token') or '')
        source = _get_inpaint_source(server, token)
        if source is None or not source[0].is_file():
            raise ValueError('원본 이미지를 다시 선택하세요.')
        image, digest, owner = source
        mask_bytes = _inpaint_png(req.get('mask')) if action == 'save-mask' else None
        with server.storage_lock:
            if action == 'save-mask':
                _write_inpaint(directory / (digest + '.png'), mask_bytes)
            elif action == 'save-crop':
                crop = req.get('crop')
                fields = ('position_x', 'position_y', 'width', 'height')
                if crop is not None and (not isinstance(crop, dict) or
                    any(type(crop.get(k)) is not int or not 0 <= crop[k] <= 8192 for k in fields)
                    or min(crop['width'], crop['height']) <= 0):
                    raise ValueError('크롭 좌표를 확인하세요.')
                data = read_map(crop_file)
                if crop is None: data.pop(digest, None)
                else: data[digest] = {k: crop[k] for k in fields}
                write_map(crop_file, data)
            thumbnail = req.get('thumbnail')
            thumb_path = directory / 'thumbs' / (digest + '.png')
            if thumbnail and not thumb_path.exists():
                if not isinstance(thumbnail, str) or len(thumbnail) > 100_000:
                    raise ValueError('최근 작업 썸네일 크기를 확인하세요.')
                raw = _inpaint_png(thumbnail)
                if max(struct.unpack('>II', raw[16:24])) > 128:
                    raise ValueError('최근 작업 썸네일 해상도를 확인하세요.')
                _write_inpaint(thumb_path, raw)
            recent = read_map(recent_file)
            recent[digest] = {'path': str(image), 'owner': owner, 'updated': time.time_ns()}
            keep = {row['hash'] for row in recents(recent)}
            write_map(recent_file, {k: v for k, v in recent.items() if k in keep})
        handler._send_json(HTTPStatus.OK, {'ok': True, 'recent': recents(recent)})
        return
    else:
        raise ValueError('지원하지 않는 인페인트 작업입니다.')

    digest = hashlib.md5(usedforsecurity=False)
    with image.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    digest = digest.hexdigest()
    token = uuid.uuid4().hex
    owner = owner or {'directory': str(image.parent), 'path': image.name, 'name': image.name,
        'key': json.dumps([str(image.parent), image.name], ensure_ascii=False, separators=(',', ':'))}
    with server.storage_lock:
        server.inpaint_sources[token] = (image, digest, owner)
        if len(server.inpaint_sources) > 256:
            server.inpaint_sources.popitem(last=False)
        crop = read_map(crop_file).get(digest)
        mask_path = directory / (digest + '.png')
        legacy = image.with_name(image.stem + '_mask.png')
        if not mask_path.exists() and legacy.is_file():
            _write_inpaint(mask_path, legacy.read_bytes())
    mask = data_url(mask_path) if mask_path.is_file() else None
    handler._send_json(HTTPStatus.OK, {'ok': True, 'token': token, 'hash': digest, 'name': image.name,
        'url': None if action == 'upload' else data_url(image), 'mask': mask, 'crop': crop, 'owner': owner,
        'has_original_directory': not image.is_relative_to(directory / 'uploads')})


import importlib.util as _pak_import
_pak_spec = _pak_import.spec_from_file_location("tagger_asset_pak", Path(__file__).with_name("asset_pak.py"))
_asset_pak = _pak_import.module_from_spec(_pak_spec)
_pak_spec.loader.exec_module(_asset_pak)


@lru_cache(maxsize=4)
def _open_asset_pack(path, modified_ns, size):
    # ZipFile reads the directory only; each response streams one member.
    return ZipFile(path)


class TaggerHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        parts = path.split("/")
        if len(parts) < 4 or parts[:2] != ["", "assets"] or parts[2] not in {"tag_img", "pose_img"}:
            return super().send_head()
        if any(part in {"", ".", ".."} or "\\" in part for part in parts[2:]):
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        key = "/".join(parts[2:])
        suffix = Path(key).suffix.lower()
        if suffix not in {".png", ".jpg", ".jpeg", ".webp"} and not (parts[2] == "pose_img" and suffix == ".txt"):
            return super().send_head()
        root = self.server.project_root
        pak = root / "assets" / (parts[2] + ".pak")
        try:
            stat = pak.stat()
            index = _asset_pak.read_index(pak, stat.st_mtime_ns, stat.st_size)
            codec = None
            if index is None:
                archive = _open_asset_pack(pak, stat.st_mtime_ns, stat.st_size)
                info = archive.getinfo(key)
                if info.compress_type != ZIP_STORED or info.is_dir():
                    raise BadZipFile("지원되지 않는 PAK 항목")
                size, crc = info.file_size, info.CRC
                opener = lambda: archive.open(info)
            else:
                entry = index[_asset_pak.key_hash(key)]
                size, codec, crc = entry[3], entry[4], entry[5]
                opener = lambda: _asset_pak.open_entry(pak, stat, entry)
            etag = f'"{crc:08x}-{size:x}"'
            not_modified = self.headers.get("If-None-Match") == etag
            stream = None if not_modified or self.command == "HEAD" else opener()
        except (FileNotFoundError, KeyError):
            return super().send_head()
        except (OSError, BadZipFile, ValueError, TypeError, struct.error, _asset_pak.zlib.error) as error:
            self.log_error("PAK 읽기 실패: %s", error)
            self.send_error(HTTPStatus.INTERNAL_SERVER_ERROR, "Asset pack read failed")
            return None
        self.send_response(HTTPStatus.NOT_MODIFIED if not_modified else HTTPStatus.OK)
        self.send_header("Cache-Control", "no-cache")
        self.send_header("ETag", etag)
        if not not_modified:
            content_type = "image/webp" if codec == "webp" else ("text/plain; charset=utf-8" if suffix == ".txt" else self.guess_type(key))
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(size))
        self.end_headers()
        return stream


    def end_headers(self):
        path = urllib.parse.urlsplit(self.path).path
        if not path.startswith('/api/') and (path == '/' or path.endswith(('.html', '.js', '.css'))):
            self.send_header('Cache-Control', 'no-cache, must-revalidate')
        super().end_headers()

    server_version = "ImageTaggerBridge"

    def _send_json(self, status: int, payload) -> None:
        body = _json_bytes(payload)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_binary(self, status: int, payload: bytes, content_type: str, cache_control: str = "no-store") -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", cache_control)
        self.end_headers()
        self.wfile.write(payload)

    def _send_local_file(self, path: Path, *, cache_control: str = "no-store") -> None:
        if not path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return
        content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        stat = path.stat()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(stat.st_size))
        self.send_header("Cache-Control", cache_control)
        self.end_headers()
        with path.open("rb") as source:
            while True:
                chunk = source.read(1024 * 1024)
                if not chunk:
                    break
                self.wfile.write(chunk)

    def _read_json(self, max_bytes=MAX_REQUEST_BYTES):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("잘못된 Content-Length 입니다.")
        if length <= 0:
            raise ValueError("요청 본문이 비어 있습니다.")
        if length > max_bytes:
            raise ValueError("요청 데이터가 너무 큽니다.")
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError("JSON 요청을 해석할 수 없습니다.") from exc

    def do_GET(self):
        if _card_route(self):
            return
        if _help_route(self):
            return
        path = urllib.parse.urlsplit(self.path).path
        if _reference_route(self,path):
            return
        if _route(self, path):
            return
        import re
        if _get(self, path):
            return
        if path == "/api/comfy/preview/events":
            return _serve_preview_events(self)
        if path == "/api/user-store":
            try:
                with self.server.user_store_lock:
                    entries = _read_user_store(self.server.project_root)
                    settings, _ = _read_storage(self.server.project_root)
                    presets = _load_json_file(self.server.project_root / CUSTOM_PRESETS_RELATIVE, {})
                self._send_json(HTTPStatus.OK, {'ok': True, 'entries': entries, 'settings': settings, 'presets': presets})
            except Exception as exc:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {'ok': False, 'error': str(exc)})
            return
        if path == "/api/storage/bootstrap":
            try:
                root = Path(self.directory).resolve()
                with self.server.storage_lock:
                    settings, files = _read_storage(root)
                    presets = _load_json_file(root / CUSTOM_PRESETS_RELATIVE, {})
                    saved_workdir = Path(files.get('last_working_directory') or '')
                    if files.get('last_working_directory') and saved_workdir.is_dir():
                        logs = _store(self.server).tag_logs(saved_workdir.resolve())
                        _store(self.server).flush()
                    else:
                        logs = {}
                self._send_json(HTTPStatus.OK, {
                    "ok": True,
                    "settings": settings if isinstance(settings, dict) else {},
                    "files": files,
                    "custom_prompt_presets": presets if isinstance(presets, dict) else {},
                    "tag_logs": logs if isinstance(logs, dict) else {},
                    "paths": {
                        "settings": str(root / SETTINGS_FILENAME),
                        "custom_prompt_presets": str(root / CUSTOM_PRESETS_RELATIVE),
                        "tag_logs": str(root / "logs"),
                    }
                })
            except Exception as exc:
                self.log_error("storage bootstrap error: %r", exc)
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == "/api/workdir/manifest":
            try:
                root = Path(self.directory).resolve()
                with self.server.storage_lock:
                    _, files = _read_storage(root)
                saved = str(files.get("last_working_directory") or "").strip()
                if not saved:
                    self._send_json(HTTPStatus.OK, {"ok": True, "available": False, "reason": "저장된 작업 폴더가 없습니다.", "files": []})
                    return
                workdir = Path(saved).expanduser().resolve()
                if not workdir.is_dir():
                    self._send_json(HTTPStatus.OK, {"ok": True, "available": False, "reason": "저장된 작업 폴더가 존재하지 않습니다.", "path": saved, "files": []})
                    return
                self.server.current_workdir = workdir
                _template_root(self.server)
                self._send_json(HTTPStatus.OK, {
                    "ok": True,
                    "available": True,
                    "path": str(workdir),
                    "name": workdir.name,
                    "files": _scan_workdir(workdir),
                })
            except Exception as exc:
                self.log_error("workdir manifest error: %r", exc)
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == "/api/workdir/file":
            try:
                qs = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query or "")
                relative = str((qs.get("path") or [""])[0])
                target = _safe_relative_work_path(self.server, relative)
                self._send_local_file(target)
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self.log_error("workdir file error: %r", exc)
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == "/api/bridge/status":
            root = Path(self.directory).resolve()
            json_dir = root / "assets" / "json"
            icons_dir = root / "assets" / "icons"
            recommend_json = json_dir / "tag_recommendations.json"
            self._send_json(
                HTTPStatus.OK,
                {
                    "available": True,
                    "application": "RABPIT ComfyUI Workbench",
                    "version": APP_VERSION,
                    "frozen": bool(getattr(sys, 'frozen', False)),
                    "inpaint_assets": True,
                    "i2i_assets": True,
                    "i2i_regex_expand": True,
                    "inpaint_workspace": True,
                    "inpaint_source_actions": True,
                    "inpaint_drafts": True,
                    "capabilities": [
                        "comfy_live_preview",
                        "settings_json",
                        "custom_presets_file",
                        "tag_logs_file",
                        "workdir_select",
                        "workdir_manifest",
                        "workdir_file",
                        "workdir_save_tag",
                    ],
                    "python": sys.version.split()[0],
                    "serve_root": str(root),
                    "library_backend": "sqlite",
                    "workflow_packages": True,
                    "special_workflow_inputs": True,
                    "scoped_tag_saves": True,
                    "independent_tag_save_guard": True,
                    "main_prompt_translation": True,
                    "asset_json_dir": str(json_dir),
                    "asset_json_exists": json_dir.is_dir(),
                    "asset_icons_exists": icons_dir.is_dir(),
                    "tag_recommendations_path": str(recommend_json),
                    "tag_recommendations_exists": recommend_json.is_file(),
                    "settings_path": str(root / SETTINGS_FILENAME),
                    "log_path": str(Path(self.directory).resolve() / "logs"),
                    "current_workdir": str(getattr(self.server, "current_workdir", "") or ""),
                },
            )
            return

        if path == "/api/comfy/upscale-models":
            try:
                output = _store(self.server).roots().get('output')
                directory = output.parent / 'models' / 'upscale_models' if output and output.name.casefold() == 'output' else UPSCALE_MODELS_DIRECTORY
                names = _local_upscale_models(directory)
                self._send_json(HTTPStatus.OK, {'ok': True, 'models': names, 'source': 'local', 'directory': str(directory)})
            except (ValueError, OSError) as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': str(exc)})
            return

        if path == "/api/comfy/object-info":
            try:
                qs = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query or "")
                base_url = _normalize_comfy_url((qs.get("comfyui_address") or ["http://127.0.0.1:8188"])[0])
                with _open_url(base_url + "/object_info", timeout=20) as response:
                    nodes = _decode_json_bytes(response.read())
                if not isinstance(nodes, dict):
                    raise ValueError("ComfyUI 노드 정의가 올바르지 않습니다.")
                with _LORA_INFO_LOCK:
                    _LORA_INFO_CACHE[base_url] = (time.monotonic(), nodes)
                self._send_json(HTTPStatus.OK, {"ok": True, "nodes": nodes, "comfyui_address": base_url})
            except (ValueError, urllib.error.URLError, TimeoutError) as exc:
                self._send_json(HTTPStatus.BAD_GATEWAY, {"ok": False, "error": "ComfyUI 노드 정의 조회 실패: " + str(exc)})
            except Exception as exc:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == '/api/comfy/wd':
            params = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            _wd_request(self, {key: values[0] for key, values in params.items()})
            return

        if path == "/api/comfy/result":
            try:
                qs = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query or "")
                prompt_id = str((qs.get("prompt_id") or [""])[0]).strip()
                base_url = _normalize_comfy_url((qs.get("comfyui_address") or ["http://127.0.0.1:8188"])[0])
                if not prompt_id:
                    raise ValueError("prompt_id가 없습니다.")
                history_url = base_url + "/history/" + urllib.parse.quote(prompt_id)
                try:
                    with _open_url(history_url, timeout=20) as response:
                        raw = response.read()
                        upstream_status = getattr(response, "status", 200)
                except urllib.error.HTTPError as exc:
                    if exc.code == 404:
                        self._send_json(HTTPStatus.OK, {"ok": True, "done": False, "running": True, "images": [], "prompt_id": prompt_id})
                        return
                    error_body = exc.read().decode("utf-8", "replace")
                    self._send_json(HTTPStatus.BAD_GATEWAY, {"ok": False, "error": "ComfyUI history 조회 실패", "upstream_status": exc.code, "detail": error_body})
                    return
                except urllib.error.URLError as exc:
                    reason = getattr(exc, "reason", exc)
                    self._send_json(HTTPStatus.BAD_GATEWAY, {"ok": False, "error": f"ComfyUI 서버에 연결할 수 없습니다: {reason}", "comfyui_address": base_url})
                    return

                data = _decode_json_bytes(raw)
                if not isinstance(data, dict) or 'raw' in data:
                    self._send_json(HTTPStatus.BAD_GATEWAY, {"ok": False, "error": "ComfyUI 완료 기록 형식이 올바르지 않습니다."})
                    return
                output_nodes = {str(value) for value in qs.get("output_node", []) if str(value)}
                finished, execution_error = _comfy_completion(data, prompt_id)
                images, warnings, missing, waiting = [], [], [], False
                if finished:
                    images = _collect_images_from_history_payload(data, base_url, prompt_id, output_nodes)
                    job_key = (base_url, prompt_id)
                    with self.server.storage_lock:
                        legacy = getattr(self.server, 'inpaint_outputs', {}).get(job_key)
                        if legacy:
                            warnings.extend(_rename_legacy_inpaint_images(self.server, images, legacy))
                        waiting = _bind_completed_images(self.server, images, base_url, prompt_id)
                        external = getattr(self.server, 'inpaint_external_outputs', {}).get(job_key)
                        if external:
                            warnings.extend(_copy_completed_inpaint_images(images, external))
                    missing = [image['filename'] for image in images if not image.get('fileIdentity')]
                ready = [image for image in images if image.get('fileIdentity')]
                completed = finished and not waiting and bool(ready)
                failed = finished and not waiting and not ready
                if not waiting and missing:
                    warnings.append('결과 파일을 읽을 수 없습니다: ' + ', '.join(missing))
                if completed and execution_error:
                    warnings.append(execution_error)
                _slim_comfy_history(data, prompt_id)
                self._send_json(HTTPStatus.OK, {
                    "ok": True,
                    "prompt_id": prompt_id,
                    "done": completed,
                    "running": not completed and not failed,
                    "failed": failed,
                    "images": images if waiting else ready,
                    "files_pending": len(missing) if waiting else 0,
                    "warnings": warnings,
                    "error": (execution_error or (warnings[-1] if missing else "완료 응답에 이미지가 없습니다.")) if failed else "",
                    "elapsed_ms": _extract_execution_elapsed_ms(data, prompt_id),
                    "history": data,
                    "upstream_status": upstream_status,
                })
                return
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
                return
            except Exception as exc:
                self.log_error("bridge comfy result error: %r", exc)
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
                return


        super().do_GET()

    def do_POST(self):
        if _card_route(self, True):
            return
        if _help_route(self):
            return
        path = urllib.parse.urlsplit(self.path).path
        if _translation_route(self,path):
            return
        if _reference_route(self,path,True):
            return
        if path == '/api/user-store':
            try:
                body = self._read_json()
                changes = body.get('changes')
                if not isinstance(changes, dict):
                    raise ValueError('저장 데이터가 없습니다.')
                with self.server.user_store_lock:
                    _save_user_store(self.server.project_root, changes)
                self._send_json(HTTPStatus.OK, {'ok': True})
            except (ValueError,TypeError) as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': str(exc)})
            except Exception as exc:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {'ok': False, 'error': str(exc)})
            return

        if _route(self, path, True):
            return
        if _post(self, path):
            return

        if path == "/api/comfy/open-image-folder":
            try:
                req = self._read_json()
                root = str(req.get("root") or _store(self.server).roots().get("temp" if req.get("type") == "temp" else "output") or "")
                image_type = "temp" if req.get("type") == "temp" else "output"
                choose = bool(req.get("choose")) or not root
                if not choose:
                    try:
                        store = _store(self.server)
                        image, identity = store.resolve_generated(req, req.get('fileIdentity'))
                        base = store.roots()[image_type]
                        store.flush()
                    except FileNotFoundError:
                        choose = True
                if choose:
                    root = _choose_work_directory(root, "생성 이미지 위치 선택 (ComfyUI " + image_type + " 또는 이미지가 있는 폴더)")
                    if not root:
                        self._send_json(HTTPStatus.OK, {"ok": True, "cancelled": True})
                        return
                    base, image = _find_generated_image(root, req.get("subfolder"), req.get("filename"), image_type)
                with self.server.storage_lock:
                    _store(self.server).set_root(image_type, str(base))
                _open_generated_image_directory(image.parent)
                self._send_json(HTTPStatus.OK, {"ok": True, "root": str(base), "folder": str(image.parent), "file": str(image)})
            except (ValueError, FileNotFoundError) as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": "이미지 폴더 열기 실패: " + str(exc)})
            return

        if path == "/api/comfy/lora-library":
            try:
                req = self._read_json()
                store = _store(self.server)
                initial = str(store.lora_root(str(req.get("path") or "")) or "")
                selected = _choose_work_directory(initial, "LoRA 기준 폴더 선택") if req.get("choose") else initial
                if not selected and req.get("choose"):
                    self._send_json(HTTPStatus.OK, {"ok": True, "cancelled": True})
                else:
                    if not selected:
                        raise ValueError("ComfyUI output 또는 LoRA 폴더를 설정하세요.")
                    result = _scan_lora_library(selected)
                    if req.get("choose"):
                        with self.server.storage_lock:
                            store.set_lora_root(result['root'])
                    self._send_json(HTTPStatus.OK, {"ok": True, "cancelled": False, **result, 'loras': store.lora_settings()})
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": "LoRA 폴더 읽기 실패: " + str(exc)})
            return

        if path == "/api/settings/save":
            try:
                req = self._read_json()
                settings = req.get("settings") if isinstance(req, dict) else None
                if not isinstance(settings, dict):
                    raise ValueError("settings 객체가 없습니다.")
                root = Path(self.directory).resolve()
                with self.server.storage_lock:
                    _write_storage(root, settings=settings)
                self._send_json(HTTPStatus.OK, {"ok": True})
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self.log_error("settings save error: %r", exc)
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == "/api/storage/meta":
            try:
                req = self._read_json()
                allowed = {}
                if isinstance(req, dict):
                    for key in ("last_working_directory", "last_image_path"):
                        if key in req:
                            allowed[key] = str(req.get(key) or "")
                if not allowed:
                    raise ValueError("저장할 파일 메타 정보가 없습니다.")
                root = Path(self.directory).resolve()
                with self.server.storage_lock:
                    _write_storage(root, file_updates=allowed)
                self._send_json(HTTPStatus.OK, {"ok": True})
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self.log_error("storage meta save error: %r", exc)
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == "/api/data/custom-presets":
            try:
                req = self._read_json()
                presets = req.get("presets") if isinstance(req, dict) else None
                if not isinstance(presets, dict):
                    raise ValueError("presets 객체가 없습니다.")
                root = Path(self.directory).resolve()
                with self.server.storage_lock:
                    _save_json_file(root / CUSTOM_PRESETS_RELATIVE, presets)
                self._send_json(HTTPStatus.OK, {"ok": True})
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self.log_error("custom presets save error: %r", exc)
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == '/api/templates/action':
            try:
                req = self._read_json()
                with self.server.storage_lock:
                    store = _store(self.server)
                    workdir = _template_root(self.server, req.get('directory', ''))
                    store.migrate(workdir)
                    old_path = _inside(workdir, req.get('template_path', ''))
                    store.source_identity(workdir, req.get('template_path', ''))
                    result = _template_action(self.server, req)
                    if req.get('action') == 'rename' and result.get('path'):
                        documents = store.index.get('documents', {})
                        if str(old_path) in documents:
                            documents[str(_inside(workdir, result['path']))] = documents.pop(str(old_path))
                            store.dirty = True
                    store.flush()
                self._send_json(HTTPStatus.OK, result)
            except (ValueError, OSError) as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': str(exc)})
            except Exception as exc:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {'ok': False, 'error': str(exc)})
            return


        if path == "/api/workdir/select":
            try:
                root = Path(self.directory).resolve()
                with self.server.storage_lock:
                    _, files = _read_storage(root)
                initial = str(files.get("last_working_directory") or "")
                selected = _choose_work_directory(initial)
                if not selected:
                    self._send_json(HTTPStatus.OK, {"ok": True, "cancelled": True})
                    return
                workdir = Path(selected).expanduser().resolve()
                if not workdir.is_dir():
                    raise ValueError("선택한 작업 폴더가 존재하지 않습니다.")
                manifest = _scan_workdir(workdir)
                with self.server.storage_lock:
                    self.server.current_workdir = workdir
                    _template_root(self.server)
                    lib=_library(self.server)
                    lib.register_manifest(workdir,manifest)
                    _write_storage(root, file_updates={
                        "last_working_directory": str(workdir),
                        "last_image_path": "",
                    })
                self._send_json(HTTPStatus.OK, {
                    "ok": True,
                    "cancelled": False,
                    "path": str(workdir),
                    "name": workdir.name,
                    "files": manifest,
                })
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self.log_error("workdir select error: %r", exc)
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == "/api/workdir/create-document":
            try:
                req = self._read_json()
                name = str(req.get("name") or "새 태그").strip()
                if name.lower().endswith(".prompt.txt"):
                    name = name[:-11].strip()
                if not name or len(name) > 100 or any(c in name for c in '/\\:*?"<>|') or any(ord(c) < 32 for c in name) or name.endswith((".", " ")) or name in (".", ".."):
                    raise ValueError("파일 이름에는 경로와 특수문자를 사용할 수 없습니다.")
                if name.split('.')[0].upper() in {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1,10)), *(f"LPT{i}" for i in range(1,10))}:
                    raise ValueError("예약된 파일 이름입니다.")
                for i in range(10000):
                    filename = f"{name}{' ' + str(i).zfill(3) if i else ''}.prompt.txt"
                    target = _safe_relative_work_path(self.server, filename)
                    try:
                        with target.open("x", encoding="utf-8") as stream:
                            stream.write("")
                        break
                    except FileExistsError:
                        continue
                else:
                    raise ValueError("새 파일을 만들 수 없습니다.")
                stat = target.stat()
                with self.server.storage_lock:_library(self.server).register_source(self.server.current_workdir,filename)
                self._send_json(HTTPStatus.OK, {"ok": True, "file": {"path": filename, "name": filename, "size": stat.st_size, "mtime_ms": int(stat.st_mtime*1000), "type": "text/plain"}})
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == "/api/workdir/save-tag":
            try:
                req = self._read_json()
                if not isinstance(req, dict):
                    raise ValueError("요청 데이터가 없습니다.")
                image_rel = str(req.get("image_path") or "")
                content = str(req.get("content") or "")
                overwrite = bool(req.get("overwrite_existing", True))
                workdir = _template_root(self.server,str(req.get("directory") or ""))
                image_path = _inside(workdir,image_rel)
                if not image_path.is_file():
                    raise ValueError("기준 이미지 파일을 찾을 수 없습니다.")

                # Never wait for library scanning/hashing to save an unrelated TXT.
                with self.server.tag_save_guard:
                    save_lock=self.server.tag_save_locks.setdefault(str(image_path),threading.Lock())
                with save_lock:
                    parent = image_path.parent
                    base = image_path.stem
                    is_document = image_path.name.lower().endswith(".prompt.txt")
                    target = image_path if is_document else parent / f"{base}_tag.txt"
                    if not is_document and not overwrite and target.exists():
                        for i in range(1, 10000):
                            candidate = parent / f"{base}_tag_{i:03d}.txt"
                            if not candidate.exists():
                                target = candidate
                                break
                        else:
                            raise RuntimeError("저장 가능한 새 TXT 파일명을 만들지 못했습니다.")
    
                    expected = req.get('expected_tag_file')
                    if expected is not None:
                        if not isinstance(expected, dict) or type(expected.get('exists')) is not bool or (expected['exists'] and not isinstance(expected.get('content'), str)):
                            raise ValueError('태그 파일 비교 기준을 확인하세요.')
                        exists = target.is_file()
                        actual_content = ''
                        if exists:
                            with target.open('r', encoding='utf-8-sig', newline='') as stream:actual_content = stream.read()
                        if exists != expected['exists'] or (exists and actual_content != expected['content']):
                            raise ValueError('태그 파일이 변경되었습니다. 목록을 새로고침하고 다시 분석하세요.')
                    _atomic_write_text(target, content)
                    relative = target.relative_to(workdir).as_posix()
                    stat = target.stat()
                    self._send_json(HTTPStatus.OK, {
                        "ok": True,
                        "path": relative,
                        "file": {
                            "path": relative,
                            "name": target.name,
                            "size": int(stat.st_size),
                            "mtime_ms": int(stat.st_mtime * 1000),
                            "type": "text/plain",
                        }
                    })
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self.log_error("workdir save tag error: %r", exc)
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == "/api/comfy/cancel":
            try:
                req = self._read_json()
                prompt_id = str(req.get("prompt_id") if isinstance(req, dict) else "").strip()
                comfy_address = req.get("comfyui_address") if isinstance(req, dict) else None
                if not prompt_id:
                    raise ValueError("prompt_id가 없습니다.")
                base_url = _normalize_comfy_url(comfy_address or "http://127.0.0.1:8188")

                running_ids = set()
                pending_ids = set()
                queue_error = None
                try:
                    with _open_url(base_url + "/queue", timeout=10) as response:
                        queue_payload = _decode_json_bytes(response.read())
                    running_ids = _queue_prompt_ids(queue_payload, "queue_running")
                    pending_ids = _queue_prompt_ids(queue_payload, "queue_pending")
                except Exception as exc:
                    queue_error = str(exc)

                delete_status = None
                delete_response = None
                try:
                    delete_status, delete_response = _post_json_to_comfy(
                        base_url + "/queue", {"delete": [prompt_id]}, timeout=10
                    )
                except urllib.error.HTTPError as exc:
                    delete_status = exc.code
                    delete_response = _decode_json_bytes(exc.read())
                except Exception as exc:
                    delete_response = {"error": str(exc)}

                interrupted = False
                interrupt_error = None
                if prompt_id in running_ids:
                    try:
                        _post_json_to_comfy(base_url + "/interrupt", {"prompt_id": prompt_id}, timeout=10)
                        interrupted = True
                    except Exception as exc:
                        interrupt_error = str(exc)

                self._send_json(HTTPStatus.OK, {
                    "ok": True,
                    "prompt_id": prompt_id,
                    "was_running": prompt_id in running_ids,
                    "was_pending": prompt_id in pending_ids,
                    "queue_delete_status": delete_status,
                    "queue_delete_response": delete_response,
                    "interrupted": interrupted,
                    "interrupt_error": interrupt_error,
                    "queue_probe_error": queue_error,
                })
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self.log_error("bridge comfy cancel error: %r", exc)
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if path == '/api/comfy/wd':
            try:
                req = self._read_json(MAX_COMFY_REQUEST_BYTES)
            except ValueError as error:
                self._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': str(error)})
            else:
                _wd_request(self, req, submit=True)
            return

        if path != "/api/comfy/run":
            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "지원하지 않는 API 경로입니다."})
            return

        try:
            req = self._read_json(MAX_COMFY_REQUEST_BYTES)
            if isinstance(req, dict) and "inpaint_source" in req:
                _inpaint_source_action(self, req["inpaint_source"])
                return
            workflow = req.get("workflow") if isinstance(req, dict) else None
            comfy_address = req.get("comfyui_address") if isinstance(req, dict) else None
            if not isinstance(workflow, dict):
                raise ValueError("workflow JSON이 없습니다.")
            base_url = _normalize_comfy_url(comfy_address or "http://127.0.0.1:8188")
            output_targets = {}
            external_output = None
            assets = req.get("inpaint_assets")
            if assets is not None:
                if not isinstance(assets, dict):
                    raise ValueError("인페인트 워크플로와 이미지/마스크를 확인하세요.")
                image_node = str(assets.get("image_node") or "138")
                mask_node = str(assets.get("mask_node") or "125")
                if image_node == mask_node or any(workflow.get(n, {}).get("class_type") != "LoadImage" for n in (image_node, mask_node)):
                    raise ValueError("이미지와 마스크 LoadImage 노드를 각각 연결하세요.")
                if 'save_beside_source' in assets and type(assets['save_beside_source']) is not bool:
                    raise ValueError('인페인트 저장 방식을 확인하세요.')
            if assets and assets.get('source_token'):
                bound = _get_inpaint_source(self.server, str(assets['source_token']))
                source = bound[0] if bound else None
                if source is None or not source.is_file(): raise ValueError('인페인트 원본을 다시 선택하세요.')
            else:
                source = None
            if assets and assets.get('save_beside_source'):
                if source is None or source.is_relative_to(self.server.project_root / 'user_data' / 'inpaint_mask' / 'uploads'):
                    raise ValueError('원본 디렉토리를 확인할 수 있는 이미지를 선택하세요.')
                with self.server.storage_lock:
                    root = _store(self.server).roots().get('output')
                if root is None:
                    raise ValueError('원본 폴더에 저장하려면 ComfyUI output 폴더를 지정하세요.')
                nodes = {node_id for node_id, node in workflow.items() if node.get('class_type') == 'SaveImage'}
                if not nodes:
                    raise ValueError('원본 폴더에 저장하려면 SaveImage 노드를 연결하세요.')
                inside_output = source.is_relative_to(root)
                prefix = source.stem + '_inpaint'
                if inside_output:
                    prefix = (source.parent / prefix).relative_to(root).as_posix()
                else:
                    external_output = (source.parent, nodes, set())
                for node_id in nodes:
                    workflow[node_id]['inputs']['filename_prefix'] = prefix
            elif source is not None and 'save_beside_source' not in assets:
                with self.server.storage_lock:
                    root = _store(self.server).roots().get('output')
                    if root is None: raise ValueError('ComfyUI output 폴더를 지정하세요.')
                    folder = source.parent if source.is_relative_to(root) else root
                    reserved = getattr(self.server,'inpaint_reserved',set());self.server.inpaint_reserved=reserved
                    for node_id,node in workflow.items():
                        if node.get('class_type')!='SaveImage':continue
                        number=1
                        while True:
                            target=folder/(source.stem+'_inpaint'+str(number)+'.png')
                            prefix=target.with_suffix('').relative_to(root).as_posix()
                            if str(target) not in reserved and not target.exists() and not list(folder.glob(target.stem+'_*.png')):break
                            number+=1
                        reserved.add(str(target));output_targets[node_id]=str(target)
                        node['inputs']['filename_prefix']=prefix
            try:
                if assets is not None:
                    token = uuid.uuid4().hex
                    workflow[image_node]["inputs"]["image"] = _upload_inpaint_png(base_url, assets.get("image"), token+"_source.png")
                    workflow[mask_node]["inputs"]["image"] = _upload_inpaint_png(base_url, assets.get("mask"), token+"_mask.png")
                _apply_reference_assets(self.server,req,workflow,base_url)
                _apply_i2i_assets(self.server,req,workflow,base_url)
                _expand_i2i_regex_nodes(self.server,workflow,base_url)
                _resolve_workflow_loras(workflow, base_url)
                comfy_url = base_url + "/prompt"

                prompt_payload = {"prompt": workflow}
                if req.get("live_preview") and req.get("preview_session_id"):
                    session = _get_preview_session(self.server, base_url, str(req["preview_session_id"]))
                    session.ready.wait(0.10)
                    prompt_payload["client_id"] = session.client_id
                    prompt_payload["extra_data"] = {"preview_method": "auto"}
                elif "live_preview" in req:
                    prompt_payload["extra_data"] = {"preview_method": "none"}
                body = _json_bytes(prompt_payload)
                upstream = urllib.request.Request(
                    comfy_url,
                    data=body,
                    method="POST",
                    headers={"Content-Type": "application/json; charset=utf-8"},
                )
                with _open_url(upstream, timeout=30) as response:
                    upstream_raw = response.read()
                    upstream_status = getattr(response, "status", 200)
            except urllib.error.HTTPError as exc:
                error_body = exc.read().decode("utf-8", "replace")
                try:
                    parsed_error = json.loads(error_body) if error_body else None
                except json.JSONDecodeError:
                    parsed_error = error_body
                self._send_json(
                    HTTPStatus.BAD_GATEWAY,
                    {
                        "ok": False,
                        "error": "ComfyUI가 오류를 반환했습니다.",
                        "upstream_status": exc.code,
                        "detail": parsed_error,
                    },
                )
                return
            except urllib.error.URLError as exc:
                reason = getattr(exc, "reason", exc)
                self._send_json(
                    HTTPStatus.BAD_GATEWAY,
                    {
                        "ok": False,
                        "error": "ComfyUI 서버에 연결할 수 없습니다: %s" % reason,
                        "comfyui_address": base_url,
                    },
                )
                return

            upstream_data = _decode_json_bytes(upstream_raw)
            if isinstance(upstream_data, dict) and upstream_data.get('prompt_id'):
                key = (base_url, upstream_data['prompt_id'])
                with self.server.storage_lock:
                    if output_targets:
                        if not hasattr(self.server, 'inpaint_outputs'): self.server.inpaint_outputs = {}
                        self.server.inpaint_outputs[key] = (output_targets, {})
                    if external_output:
                        if not hasattr(self.server, 'inpaint_external_outputs'): self.server.inpaint_external_outputs = {}
                        self.server.inpaint_external_outputs[key] = external_output
            self._send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "upstream_status": upstream_status,
                    "response": upstream_data,
                },
            )
        except ValueError as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
        except Exception as exc:
            import traceback
            self.log_error("bridge error: %s", traceback.format_exc())
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})

    def log_message(self, fmt, *args):
        if self.path.startswith("/api/"):
            super().log_message(fmt, *args)


def _path_relative_to(path: Path, root: Path):
    """Return path relative to root, or None when path is outside root."""
    try:
        return path.relative_to(root)
    except ValueError:
        return None


def _resolve_serve_context(html_arg: str | None, root_arg: str | None):
    """Resolve one fixed project root and an optional browser start target.

    The server always exposes the entire project root. When --html is omitted,
    the browser opens the root directory index so any HTML in the folder can be
    selected. Supplying --html remains available only as an optional shortcut.
    """
    script_dir = Path(__file__).resolve().parent
    root = Path(root_arg).expanduser().resolve() if root_arg else script_dir
    if not root.is_dir():
        raise NotADirectoryError(f"서버 폴더가 없습니다: {root}")

    html_value = str(html_arg or "").strip()
    if not html_value or html_value in {"/", "."}:
        return root, None, ""

    raw_html = Path(html_value).expanduser()
    html_path = raw_html.resolve() if raw_html.is_absolute() else (root / raw_html).resolve()
    relative_html = _path_relative_to(html_path, root)
    if relative_html is None:
        raise ValueError(f"HTML 파일이 프로젝트 루트 밖에 있습니다: {html_path} (root={root})")
    if not html_path.is_file():
        raise FileNotFoundError(f"HTML 파일을 찾을 수 없습니다: {html_path}")

    return root, html_path, relative_html.as_posix()


def _print_asset_diagnostics(root: Path) -> bool:
    json_dir = root / "assets" / "json"
    icons_dir = root / "assets" / "icons"
    recommend = json_dir / "tag_recommendations.json"
    dictionary = json_dir / "tag_dictionary.json"
    checks = [
        ("JSON dir", json_dir, json_dir.is_dir()),
        ("Icons dir", icons_dir, icons_dir.is_dir()),
        ("Recommend JSON", recommend, recommend.is_file()),
        ("Tag dictionary", dictionary, dictionary.is_file()),
    ]
    for label, path, ok in checks:
        print(f"  {label:<14}: {'OK' if ok else 'MISSING'}  ({path})")
    return dictionary.is_file()



def _ensure_example_template(root):
    marker = root / 'user_data' / 'first_run.json'
    if marker.exists():
        return
    folder = root / 'user_data' / 'templates'
    folder.mkdir(parents=True, exist_ok=True)
    suffixes = {'.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.avif'}
    existing = any(p.is_file() and (p.name.endswith('.prompt.txt') or p.suffix.lower() in suffixes) for p in folder.rglob('*'))
    if not existing:
        example = root / 'system' / 'defaults' / 'example.prompt.txt'
        text = example.read_text(encoding='utf-8') if example.is_file() else 'solo, standing, looking at viewer, smile\n'
        try:
            with (folder / '예시 템플릿.prompt.txt').open('x', encoding='utf-8') as handle:
                handle.write(text)
        except FileExistsError:
            pass
    _save_json_file(marker, {'example_template': 1})

def _ensure_user_files(root):
    root = Path(root)
    for directory in ('assets', 'system', 'user_data'):
        (root / directory).mkdir(parents=True, exist_ok=True)
    defaults = _load_json_file(root / 'system' / 'defaults' / 'user-files.json', {})
    for relative, value in defaults.items():
        path = root / relative
        if not path.exists():
            _save_json_file(path, value)

    _ensure_example_template(root)
    path = root / 'user_data' / 'wildcards' / 'templates.json'
    if not path.exists():
        _save_json_file(path, [])
    else:
        rows = _load_json_file(path, None)
        if isinstance(rows, list):
            migrated = False
            for row in rows:
                if isinstance(row, dict) and row.get('source') == 'builtin':
                    row['folder'] = row.get('folder') or 'base-' + str(row.get('safety', 1))
                    row['source'] = 'user'
                    row.pop('safety', None)
                    migrated = True
            if migrated:
                _save_json_file(path, rows)


def create_server(root: Path, port: int, host: str = "127.0.0.1"):
    """Bind one fixed port on the requested interface.

    The launcher is responsible for shutting down an older Image Tagger bridge
    before this function is called. An unrelated process on the same port is
    never terminated automatically.
    """
    _ensure_user_files(root)
    handler = lambda *args, **kwargs: TaggerHandler(*args, directory=str(root), **kwargs)
    try:
        class LocalServer(ThreadingHTTPServer):
            allow_reuse_address = os.name != 'nt'
            def server_bind(self):
                if os.name == 'nt':
                    self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
                super().server_bind()
        server = LocalServer((host, port), handler)
        server.project_root = root
        server.current_workdir = None
        server.storage_lock = threading.RLock()
        server.user_store_lock = threading.RLock()
        server.tag_save_guard = threading.Lock()
        server.tag_save_locks = {}
        server.preview_lock = threading.RLock()
        server.preview_sessions = {}
        server.inpaint_sources = OrderedDict()
        original_close=server.server_close
        def close_with_library():
            original_close()
            store=getattr(server,"image_store",None)
            if store is not None and getattr(store,"database",None) is not None:
                store.flush();store.database.close();store.database=None
        server.server_close=close_with_library
        return server
    except OSError as exc:
        raise OSError(
            f"포트 {port}을 사용할 수 없습니다. 기존 Image Tagger/HTTP 서버가 실행 중인지 확인하세요: {exc}"
        ) from exc


def main() -> int:
    parser = argparse.ArgumentParser(description="Image tagger local bridge")
    parser.add_argument('--version', action='version', version=APP_TITLE)
    parser.add_argument("--root", default=None, help="project directory to serve; default: bridge script directory")
    parser.add_argument("--host", default="127.0.0.1", help="listen address; use 0.0.0.0 for LAN access")
    parser.add_argument("--port", type=int, default=8000, help="fixed HTTP port")
    parser.add_argument("--html", default="", help="optional HTML path relative to project root; omit to open directory index")
    parser.add_argument("--no-browser", action="store_true", help="do not open the browser")
    args = parser.parse_args()

    try:
        root, html_path, html_url_path = _resolve_serve_context(args.html, args.root)
    except (FileNotFoundError, NotADirectoryError, ValueError) as exc:
        print("[오류] 실행 경로를 결정할 수 없습니다:", exc)
        return 2

    print(APP_TITLE)
    print("  Python        :", sys.version.split()[0])
    print("  Project root  :", root)
    print("  Open target   :", html_path if html_path is not None else "project directory index (/)")
    assets_ok = _print_asset_diagnostics(root)
    if not assets_ok:
        print("[오류] assets/json/tag_dictionary.json 파일을 확인하세요.")
        print("       필요한 구조: <root>/assets/json/*.json, <root>/assets/icons/*.png")
        return 4

    try:
        server = create_server(root, args.port, args.host)
    except OSError as exc:
        print("[오류] 로컬 브리지 서버를 시작할 수 없습니다:", exc)
        print(f"       브라우저에서 http://localhost:{args.port}/ 를 사용 중인 오래된 서버가 있다면 먼저 종료하세요.")
        return 3

    args.port = server.server_port
    quoted_html = urllib.parse.quote(html_url_path, safe="/")
    url = "http://localhost:%d/%s" % (args.port, quoted_html)
    print("  URL           :", url)
    print("  Listen        :", f"{args.host}:{args.port}")
    if args.host != "127.0.0.1":
        print("  LAN access    :", f"http://<PC-IP>:{args.port}/{quoted_html}")
    print("  JSON URL      :", f"http://localhost:{args.port}/assets/json/tag_recommendations.json")
    print("  Status URL    :", f"http://localhost:{args.port}/api/bridge/status")
    print("  종료          : Ctrl+C")

    if not args.no_browser:
        threading.Timer(0.25, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        print("\n브리지 서버를 종료합니다.")
    finally:
        for session in list(server.preview_sessions.values()):
            session.close()
        server.server_close()
    return 0


# Library persistence is kept outside the HTTP/file-operation compatibility layer.
_db_spec=importlib.util.spec_from_file_location('tagger_library_database',Path(__file__).with_name('library_database.py'))
_db_module=importlib.util.module_from_spec(_db_spec);_db_spec.loader.exec_module(_db_module)
from types import SimpleNamespace as _LibraryNamespace
_db_module.install(_LibraryNamespace(**globals()))


def _library_thumbnail(root, source, asset):
    """Optional Pillow cache. File/state validation happens before every cache read."""
    try:
        from PIL import Image, ImageOps
    except ImportError:
        return source
    digest=(asset.get('identity') or {}).get('md5')
    if not digest:return source
    folder=Path(root)/'user_data/library/thumbnails';folder.mkdir(parents=True,exist_ok=True)
    target=folder/(asset['assetId']+'-'+digest+'-1mp-v1.jpg')
    if target.is_file():return target
    temp=target.with_name(target.name+'.'+uuid.uuid4().hex+'.tmp')
    try:
        with Image.open(source) as image:
            image=ImageOps.exif_transpose(image)
            width, height = image.size
            if width * height <= 1_000_000:
                return source
            scale = (1_000_000 / (width * height)) ** .5
            size = (max(1, int(width * scale)), max(1, int(height * scale)))
            image.thumbnail(size, resample=Image.Resampling.LANCZOS)
            if image.mode not in ('RGB','L'):
                rgba=image.convert('RGBA');image=Image.new('RGB',rgba.size,'white');image.paste(rgba,mask=rgba.getchannel('A'))
            image.save(temp,format='JPEG',quality=92)
        temp.replace(target)
        return target
    except (OSError,ValueError):
        return source
    finally:
        temp.unlink(missing_ok=True)


if __name__ == "__main__":
    raise SystemExit(main())
