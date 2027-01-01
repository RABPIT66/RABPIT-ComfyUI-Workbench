"""ComfyUI adapter for Redstonexs/kagami-24k probability ONNX exports."""
import csv
from pathlib import Path
import threading
import folder_paths


class WorkbenchKagami24kTagger:
    @classmethod
    def INPUT_TYPES(cls):
        folder = Path(folder_paths.models_dir) / 'taggers' / 'kagami-24k'
        return {'required': {
            'image': ('IMAGE',),
            'model_path': ('STRING', {'default': str(folder / 'model_prob.onnx')}),
            'tags_path': ('STRING', {'default': str(folder / 'selected_tags.csv')}),
            'threshold': ('FLOAT', {'default': .37, 'min': 0., 'max': 1., 'step': .01}),
            'replace_underscore': ('BOOLEAN', {'default': True}),
        }, 'optional': {
            'include_scores': ('BOOLEAN', {'default': True}),
        }}

    RETURN_TYPES = ('STRING',)
    OUTPUT_IS_LIST = (True,)
    OUTPUT_NODE = True
    FUNCTION = 'tag'
    CATEGORY = 'image/tagging'

    def __init__(self):
        self._key = None
        self._session = None
        self._tags = None
        self._lock = threading.Lock()

    def _load(self, model_path, tags_path):
        import onnxruntime as ort
        model, vocabulary = Path(model_path).expanduser(), Path(tags_path).expanduser()
        for file in (model, vocabulary):
            if not file.is_file():
                raise ValueError('Kagami-24k 파일을 ComfyUI 서버에 준비하세요: ' + str(file))
        key = (str(model.resolve()), model.stat().st_mtime_ns, str(vocabulary.resolve()), vocabulary.stat().st_mtime_ns)
        with self._lock:
            if key != self._key:
                with vocabulary.open(encoding='utf-8-sig', newline='') as handle:
                    rows = list(csv.DictReader(handle))
                tags = [row.get('name', '').strip() for row in rows]
                if not tags or not all(tags):
                    raise ValueError('Kagami selected_tags.csv의 name 열을 확인하세요.')
                available = ort.get_available_providers()
                providers = [name for name in ('CUDAExecutionProvider', 'ROCMExecutionProvider', 'CPUExecutionProvider') if name in available]
                session = ort.InferenceSession(str(model), providers=providers)
                shape = session.get_inputs()[0].shape
                if len(shape) != 4 or (isinstance(shape[1], int) and shape[1] != 3):
                    raise ValueError('Kagami model_prob.onnx (NCHW 입력)을 사용하세요.')
                self._key, self._session, self._tags = key, session, tags
            return self._session, self._tags

    @staticmethod
    def _prepare(pixels, side=448):
        import numpy as np
        from PIL import Image
        image = Image.fromarray(np.clip(np.asarray(pixels) * 255., 0, 255).astype(np.uint8)).convert('RGB')
        ratio = side / max(image.size)
        image = image.resize((max(1, round(image.width * ratio)), max(1, round(image.height * ratio))), Image.Resampling.BICUBIC)
        square = Image.new('RGB', (side, side), 'white')
        square.paste(image, ((side-image.width)//2, (side-image.height)//2))
        rgb = (np.asarray(square, dtype=np.float32) / 255. - .5) / .5
        return rgb.transpose(2, 0, 1)[::-1][None].copy()

    def tag(self, image, model_path, tags_path, threshold=.37, replace_underscore=True, include_scores=True):
        import numpy as np
        if not 0 <= threshold <= 1:
            raise ValueError('threshold는 0~1 사이여야 합니다.')
        session, tags = self._load(model_path, tags_path)
        field = session.get_inputs()[0]
        shape = field.shape
        if isinstance(shape[2], int) and isinstance(shape[3], int) and shape[2] != shape[3]:
            raise ValueError('Kagami의 정사각형 입력 모델을 사용하세요.')
        side = shape[2] if isinstance(shape[2], int) and shape[2] > 0 else 448
        pixels = image.detach().cpu().numpy() if hasattr(image, 'detach') else np.asarray(image)
        results = []
        scores = []
        for frame in pixels:
            data = self._prepare(frame, side)
            if field.type == 'tensor(float16)':
                data = data.astype(np.float16)
            probabilities = np.asarray(session.run(None, {field.name: data})[0]).reshape(-1)
            if len(probabilities) != len(tags):
                raise ValueError('Kagami 모델 출력과 selected_tags.csv의 태그 수가 다릅니다.')
            if not np.isfinite(probabilities).all() or (probabilities < 0).any() or (probabilities > 1).any():
                raise ValueError('확률 출력인 model_prob.onnx를 사용하세요. logits 모델은 지원하지 않습니다.')
            selected = [tags[int(i)] for i in np.argsort(-probabilities) if probabilities[i] >= threshold]
            results.append(', '.join(tag.replace('_', ' ') if replace_underscore else tag for tag in selected))
            if include_scores:
                scores.extend({'tag': tag.replace('_', ' ') if replace_underscore else tag, 'score': float(probabilities[i]), 'category': 0} for i, tag in enumerate(tags))
        ui = {'tags': results}
        if include_scores:
            ui['tag_scores'] = scores
        return {'ui': ui, 'result': (results,)}


class WorkbenchWDScoredTagger:
    """Use the installed WD14 model and download configuration, preserving its preprocessing."""
    @classmethod
    def INPUT_TYPES(cls):
        import nodes
        wd = nodes.NODE_CLASS_MAPPINGS.get('WD14Tagger|pysssss')
        if wd:return wd.INPUT_TYPES()
        return {'required': {'image': ('IMAGE',), 'model': (['wd-eva02-large-tagger-v3'],), 'threshold': ('FLOAT', {'default': .35}), 'character_threshold': ('FLOAT', {'default': .85}), 'replace_underscore': ('BOOLEAN', {'default': True}), 'trailing_comma': ('BOOLEAN', {'default': False}), 'exclude_tags': ('STRING', {'default': ''})}} 

    RETURN_TYPES = ('STRING',)
    OUTPUT_IS_LIST = (True,)
    OUTPUT_NODE = True
    FUNCTION = 'tag'
    CATEGORY = 'image/tagging'

    def __init__(self):
        self._key = None
        self._session = None

    def tag(self, image, model, threshold=.35, character_threshold=.85, exclude_tags='', replace_underscore=True, trailing_comma=False):
        import nodes
        import numpy as np
        import onnxruntime as ort
        from PIL import Image
        env = nodes.NODE_CLASS_MAPPINGS['WD14Tagger|pysssss'].tag.__globals__
        model = model.removesuffix('.onnx')
        folder = Path(env['models_dir'])
        model_file, tags_file = folder / (model + '.onnx'), folder / (model + '.csv')
        if not model_file.is_file() or not tags_file.is_file():
            env['wait_for_async'](lambda: env['download_model'](model, None, None))
        key = (str(model_file), model_file.stat().st_mtime_ns, tags_file.stat().st_mtime_ns)
        if self._key != key:
            self._session = ort.InferenceSession(str(model_file), providers=env['defaults']['ortProviders'])
            with tags_file.open(encoding='utf-8-sig', newline='') as handle:
                self._rows = list(csv.DictReader(handle))
            self._key = key
        field = self._session.get_inputs()[0]
        side = field.shape[1]
        excluded = {tag.strip().lower() for tag in exclude_tags.split(',')}
        pixels = image.detach().cpu().numpy() if hasattr(image, 'detach') else np.asarray(image)
        results, scores = [], []
        for frame in pixels:
            picture = Image.fromarray(np.clip(frame * 255., 0, 255).astype(np.uint8)).convert('RGB')
            ratio = side / max(picture.size)
            size = tuple(max(1, int(value * ratio)) for value in picture.size)
            picture = picture.resize(size, Image.Resampling.LANCZOS)
            square = Image.new('RGB', (side, side), 'white')
            square.paste(picture, ((side-size[0])//2, (side-size[1])//2))
            data = np.asarray(square, dtype=np.float32)[:, :, ::-1][None].copy()
            if field.type == 'tensor(float16)':data = data.astype(np.float16)
            probabilities = np.asarray(self._session.run(None, {field.name: data})[0]).reshape(-1)
            if len(probabilities) != len(self._rows) or not np.isfinite(probabilities).all() or (probabilities < 0).any() or (probabilities > 1).any():
                raise ValueError('WD 모델 출력과 태그 사전을 확인하세요.')
            rows = []
            for row, probability in zip(self._rows, probabilities):
                category = int(row.get('category', -1))
                if category not in (0, 4):continue
                tag = row['name'].replace('_', ' ') if replace_underscore else row['name']
                if tag.lower() in excluded:continue
                rows.append({'tag': tag, 'score': float(probability), 'category': category})
            rows.sort(key=lambda row: -row['score'])
            scores.extend(rows)
            selected = [row['tag'].replace('(', '\\(').replace(')', '\\)') for row in rows if row['score'] >= (character_threshold if row['category'] == 4 else threshold)]
            results.append(', '.join(selected) + (', ' if trailing_comma and selected else ''))
        return {'ui': {'tags': results, 'tag_scores': scores}, 'result': (results,)}


NODE_CLASS_MAPPINGS = {'WorkbenchKagami24kTagger': WorkbenchKagami24kTagger, 'WorkbenchWDScoredTagger': WorkbenchWDScoredTagger}
NODE_DISPLAY_NAME_MAPPINGS = {'WorkbenchKagami24kTagger': 'Workbench Kagami-24k Tagger', 'WorkbenchWDScoredTagger': 'Workbench WD Tagger (scores)'}
