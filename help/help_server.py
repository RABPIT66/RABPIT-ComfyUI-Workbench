"""Independent help filesystem service; also mounted by the main app server."""
import argparse
import base64
import copy
import hashlib
import json
import math
import os
from pathlib import Path
import re
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import urllib.parse
import webbrowser
import xml.etree.ElementTree as ET

LOCK = threading.RLock()
MAX_BYTES = 40 * 1024 * 1024


def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=path.name+'.', suffix='.tmp', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


def image_bytes(data, mime):
    if not data or len(data) > 25 * 1024 * 1024:
        raise ValueError('이미지 크기를 확인하세요. 최대 25MB입니다.')
    kinds = {'image/png': (data.startswith(b'\x89PNG\r\n\x1a\n'), 'png'),
             'image/jpeg': (data.startswith(b'\xff\xd8\xff'), 'jpg'),
             'image/webp': (data.startswith(b'RIFF') and data[8:12] == b'WEBP', 'webp')}
    if mime == 'image/svg+xml':
        tree = ET.fromstring(data)
        for node in tree.iter():
            if node.tag.split('}')[-1] in {'script', 'foreignObject', 'iframe'}:
                raise ValueError('스크립트가 포함된 SVG는 사용할 수 없습니다.')
            if any(k.lower().startswith('on') or k.split('}')[-1] == 'href' and not v.startswith('#') for k, v in node.attrib.items()):
                raise ValueError('외부 참조가 있는 SVG는 사용할 수 없습니다.')
        if b'@import' in data or b'url(' in data:
            raise ValueError('외부 스타일 참조가 있는 SVG는 사용할 수 없습니다.')
        return 'svg'
    valid, suffix = kinds.get(mime, (False, ''))
    if not valid:
        raise ValueError('PNG, JPG 또는 WebP 이미지를 선택하세요.')
    return suffix


def store_image(root, data, mime):
    suffix = image_bytes(data, mime)
    relative = 'help_assets/'+hashlib.sha256(data).hexdigest()+'.'+suffix
    path = root / relative
    if not path.exists():
        atomic(path, data)
    return relative


def validate(root, value, materialize=False):
    if not isinstance(value, dict) or value.get('format') != 'tagger-help-manual':
        raise ValueError('도움말 JSON 형식을 확인하세요.')
    value = copy.deepcopy(value)
    pages = value.get('pages')
    if not isinstance(pages, list) or not 1 <= len(pages) <= 120:
        raise ValueError('목차는 1~120개여야 합니다.')
    ids = set()
    for page in pages:
        if not isinstance(page, dict) or not isinstance(page.get('id'), str) or page['id'] in ids or not all(isinstance(page.get(k), str) for k in ('title', 'body')):
            raise ValueError('목차 정보가 올바르지 않습니다.')
        ids.add(page['id'])
        image = page.get('image') or ''
        if image.startswith('data:') and materialize:
            match = re.fullmatch(r'data:(image/(?:png|jpeg|webp|svg\+xml));base64,(.+)', image, re.S)
            if not match:
                raise ValueError('이미지 데이터 형식을 확인하세요.')
            image = store_image(root, base64.b64decode(match[2], validate=True), match[1])
            page['image'] = image
        if image:
            if not re.fullmatch(r'help_assets/[a-f0-9]{24,64}\.(?:png|jpg|webp|svg)', image):
                raise ValueError('이미지는 help_assets 안에 있어야 합니다.')
            path = root / image
            if not path.is_file() or not path.resolve().is_relative_to((root / 'help_assets').resolve()):
                raise ValueError('이미지 파일이 없습니다. help_assets도 함께 복사하세요: '+image)
        annotations = page.get('annotations')
        if not isinstance(annotations, list) or len(annotations) > 100:
            raise ValueError('포인트 목록을 확인하세요.')
        marks = set()
        for a in annotations:
            if not isinstance(a, dict) or not isinstance(a.get('id'), str) or a['id'] in marks or not all(isinstance(a.get(k), str) for k in ('title', 'text')):
                raise ValueError('포인트 설명을 확인하세요.')
            marks.add(a['id'])
            if not all(isinstance(a.get(k), (float, int)) and not isinstance(a.get(k), bool) and math.isfinite(a[k]) for k in ('x', 'y', 'w', 'h')) or a['x'] < 0 or a['y'] < 0 or a['w'] < 1 or a['h'] < 1 or a['x']+a['w'] > 100.01 or a['y']+a['h'] > 100.01:
                raise ValueError('포인트 좌표를 확인하세요.')
    return value



def arrange_manual(value, defaults):
    """Move long bodies into expandable buttons, retaining images and point geometry."""
    value = copy.deepcopy(value)
    if value.get('presentation') == 'button-details':
        return value
    if any(p['id'] == 'purpose' for p in value['pages']):
        existing = {p['id'] for p in value['pages']}
        guides = [copy.deepcopy(p) for p in defaults['pages'] if p.get('quickStart') and p['id'] not in existing]
        value['pages'] = guides + value['pages']
    for p in value['pages']:
        if p['id'] == 'purpose' and p['title'] == '1. 이 툴의 목적':
            p['title'] = '1.4. 이 툴의 목적'
        if p.get('buttonDetails'):
            continue
        paragraphs = [t.strip() for t in p['body'].split('\n\n') if t.strip()]
        p['body'] = paragraphs[0] if paragraphs else ''
        if len(paragraphs) > 1:
            # Preserve every original paragraph in a button; no editorial content is discarded.
            for i, text in enumerate(paragraphs[1:]):
                first = text.split('\n')[0].lstrip('• ').strip()
                title = first.split(':')[0] if ':' in first else first
                p['annotations'].append(dict(id='body-detail-'+str(i), kind='text', title=title[:32] or '세부 설명', text=text, x=0, y=0, w=1, h=1))
        if not any(a.get('role') == 'controls' for a in p['annotations']):
            controls = '설명 버튼을 누르면 세부 내용을 펼치거나 접습니다. 이미지의 청록색 번호를 누르면 해당 설명이 열립니다.'
            if p['id'] in ('dictionary-basic','tagging-order','selected-tags','recommended-tags'):
                controls = '좌클릭: 태그 추가\n우클릭: 설정한 방식으로 태그 취소\n카드 중앙 +: 상세보기\n선택 태그 드래그: 순서 이동\n정렬: 기본 순서로 복원'
            elif p['id'] in ('inpaint','sidebar-inpaint-settings'):
                controls = '이미지 찾기 / 업로드: 원본 선택\n우측 하단 붓: 칠하기 ON/OFF\n우측 상단 브러시 설정: 설정 펼치기/접기\n[: 두께 줄이기 / ]: 두께 키우기\n좌측 하단 화살표: 되돌리기 / 다시 실행'
            elif p['id'] in ('canvas-basic','canvas-controls'):
                controls = '상단 화살표: 자세·앵글 이동\n원본 이미지: 펼치기 / 접기\n휠: 확대 / 축소\n확대 후 드래그: 이미지 이동\nHUD / Depth: 표시 전환'
            elif p['id'].startswith('library-'):
                controls = '좌측 메뉴: 템플릿·갤러리·작업 내역 전환\n검색창: 이름 검색\n목록 스크롤: 추가 항목 탐색\n붓: 인페인트로 보내기\n휴지통: 선택 대상 삭제'
            reference = next((d for d in defaults['pages'] if d['id'] == p['id']), None)
            if reference:
                controls = next((a['text'] for a in reference['annotations'] if a.get('role') == 'controls'), controls)
            p['annotations'].append(dict(id='page-controls', kind='text', role='controls', title='조작법', text=controls, x=0, y=0, w=1, h=1))
        p['buttonDetails'] = True
    value['presentation'] = 'button-details'
    return value


def add_basic_setup(value, defaults):
    if value.get('basicSetupAdded'):
        return value
    value = copy.deepcopy(value)
    if not any(p['id'] == 'basic-setup' for p in value['pages']):
        section = next((p for p in defaults['pages'] if p['id'] == 'basic-setup'), None)
        if section:
            value['pages'].insert(0, copy.deepcopy(section))
    value['basicSetupAdded'] = True
    return value


def load_manual(root):
    path = root / 'help_data.json'
    first = not path.exists()
    value = json.loads((root/'help_defaults.json' if first else path).read_text(encoding='utf-8'))
    # One-time migration only: the old app store is never a live data source.
    legacy = root.parent / 'user_data/help_manual.json'
    if first and legacy.is_file():
        imported = validate(root, json.loads(legacy.read_text(encoding='utf-8')), True)
        imported['savedAt'] = max(1, imported.get('modifiedAt') or 1)
        imported['importedFrom'] = 'previous-help-json'
        atomic(path, json.dumps(imported, ensure_ascii=False, indent=2).encode())
        value = imported
    value = validate(root, value)
    previous = copy.deepcopy(value)
    defaults = json.loads((root/'help_defaults.json').read_text(encoding='utf-8'))
    value = validate(root, add_basic_setup(arrange_manual(value, defaults), defaults))
    if previous != value and not first and not (root/'help_data.before_layout.json').exists():
        atomic(root/'help_data.before_layout.json', json.dumps(previous, ensure_ascii=False, indent=2).encode())
    if first or previous != value:
        atomic(path, json.dumps(value, ensure_ascii=False, indent=2).encode())
    return value


def route(handler, root, prefix=''):
    path = urllib.parse.urlsplit(handler.path).path
    api = prefix.rstrip('/')+'/api/'
    if path not in (api+'manual', api+'image'):
        return False
    root = Path(root).resolve()
    def reply(status, data):
        raw = json.dumps(data, ensure_ascii=False).encode()
        handler.send_response(status)
        handler.send_header('Content-Type', 'application/json; charset=utf-8')
        handler.send_header('Cache-Control', 'no-store')
        handler.send_header('Content-Length', str(len(raw)))
        handler.end_headers()
        handler.wfile.write(raw)
    try:
        with LOCK:
            if handler.command == 'GET' and path == api+'manual':
                reply(200, {'ok': True, 'manual': load_manual(root)})
            elif handler.command == 'POST':
                length = int(handler.headers.get('Content-Length') or 0)
                if not 0 < length <= MAX_BYTES:
                    raise ValueError('저장 요청 크기를 확인하세요.')
                data = handler.rfile.read(length)
                if path == api+'image':
                    image = store_image(root, data, handler.headers.get('Content-Type', '').split(';')[0])
                    reply(200, {'ok': True, 'image': image})
                else:
                    value = validate(root, json.loads(data), True)
                    defaults = json.loads((root/'help_defaults.json').read_text(encoding='utf-8'))
                    value = validate(root, add_basic_setup(arrange_manual(value, defaults), defaults))
                    # Timestamp is informational, never used to select another source.
                    import time
                    value['savedAt'] = int(time.time()*1000)
                    atomic(root/'help_data.json', json.dumps(value, ensure_ascii=False, indent=2).encode())
                    reply(200, {'ok': True, 'manual': value})
            else:
                reply(405, {'ok': False, 'error': '지원하지 않는 요청입니다.'})
    except (ValueError, OSError, ET.ParseError) as error:
        reply(400, {'ok': False, 'error': str(error)})
    return True


def make_handler(root):
    root = Path(root).resolve()
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(root), **kwargs)
        def do_GET(self):
            if not route(self, root):
                super().do_GET()
        def do_POST(self):
            if not route(self, root):
                self.send_error(404)
        def end_headers(self):
            self.send_header('Cache-Control', 'no-store')
            super().end_headers()
    return Handler


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8766)
    parser.add_argument('--open', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    try:
        server = ThreadingHTTPServer(('127.0.0.1', args.port), make_handler(root))
    except OSError:
        server = ThreadingHTTPServer(('127.0.0.1', 0), make_handler(root))
    url = 'http://127.0.0.1:'+str(server.server_port)+'/help.html'
    print(url, flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
