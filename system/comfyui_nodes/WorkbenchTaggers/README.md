# WorkbenchTaggers — WD / Kagami 점수 분석 노드

## Windows 빠른 설치

1. 이 ZIP을 **ComfyUI/custom_nodes/**에 압축 해제합니다. 아래 구조가 되어야 합니다.

```text
ComfyUI/
  custom_nodes/
    WorkbenchTaggers/
      __init__.py
      install.bat
      install.py
      requirements.txt
```

2. **ComfyUI/custom_nodes/WorkbenchTaggers/install.bat**을 실행합니다.
   - portable의 python_embeded 또는 ComfyUI의 .venv/venv를 자동으로 찾습니다.
   - 기존 ONNX Runtime이 있으면 유지합니다. 없으면 필요한 패키지를 설치합니다.
   - 공식 모델 약 660MB와 태그 CSV를 다운로드하고 크기·해시를 검증합니다.
3. **ComfyUI를 재시작**한 뒤 Workbench를 새로고침하고 Kagami-24k를 선택합니다.

처음 설치할 때만 인터넷 연결이 필요합니다. 모델 가중치는 이 ZIP에 포함하지 않습니다.

## 수동 다운로드

공식 모델 페이지: https://huggingface.co/Redstonexs/kagami-24k

- https://huggingface.co/Redstonexs/kagami-24k/resolve/main/onnx/model_prob.onnx
- https://huggingface.co/Redstonexs/kagami-24k/resolve/main/selected_tags.csv

두 파일은 이름을 바꾸지 않고 **ComfyUI/models/taggers/kagami-24k/**에 함께 넣습니다.

```text
ComfyUI/models/taggers/kagami-24k/
  model_prob.onnx
  selected_tags.csv
```

커스텀 Python 환경에서 자동 탐색이 실패하면 ComfyUI를 실행하는 Python으로 requirements.txt를 설치한 뒤 install.py를 실행합니다.

일반 태그 전용입니다. 모델은 공식 저장소의 Apache-2.0 라이선스를 따릅니다.

## WD EVA02 Large v3 점수 필터

ComfyUI-WD14-Tagger를 사용하는 환경에서는 이 폴더를 같은 custom_nodes/에 넣고 ComfyUI를 재시작하면 됩니다. WD만 사용한다면 install.bat을 실행할 필요가 없습니다. 기존 WD14 모델 폴더와 다운로드 설정을 그대로 사용하며, 추가 모델을 받지 않습니다.

두 모델 모두 전체 태그의 실제 확률을 Workbench에 전달하므로 분석 후 threshold 슬라이더로 다시 분석하지 않고 결과를 거를 수 있습니다. 기존 문자열 출력도 유지합니다.
