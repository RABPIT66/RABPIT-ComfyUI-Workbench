# 이미지 태그 분석 — WD EVA02 Large v3 / Kagami-24k

태그 분석 창의 **분석 모델**에서 **WD EVA02 Large v3** 또는 **Kagami-24k**를 선택합니다. Camie는 지원하지 않습니다. 이미지를 드래그하거나 **이미지 가져오기**로 고른 뒤 **태그 분석**을 누릅니다. 현재 원본·생성 이미지·인페인트 원본 선택과 기존 태그 비교·추가·교체도 사용할 수 있습니다.

| 모델 | 기본 threshold |
| --- | --- |
| WD EVA02 Large v3 | 0.22 (분석 후 표시 threshold 슬라이더로 즉시 재필터링) |
| Kagami-24k | 0.22 (분석 후 표시 threshold 슬라이더로 즉시 재필터링) |

각 모델의 **설치 · 다운로드 안내**를 창에서 펼치면 아래의 다운로드 링크·파일명·저장 위치와 경로 복사 버튼을 바로 사용할 수 있습니다. 노드가 없으면 안내가 자동으로 펼쳐집니다.

## WD EVA02 Large v3

1. ComfyUI-Manager에서 **ComfyUI-WD14-Tagger**를 검색해 설치합니다. [공식 노드 페이지](https://github.com/pythongosssss/ComfyUI-WD14-Tagger).
2. 점수순 정렬·분석 후 필터를 쓰려면 창의 **Workbench 노드 ZIP**을 ComfyUI/custom_nodes/에 풉니다. WD만 사용한다면 install.bat을 실행할 필요가 없습니다.
3. ComfyUI를 재시작합니다. 기존 WD14 모델을 그대로 사용하며, 모델이 없으면 첫 분석 시 자동 다운로드됩니다.

### 수동 모델 설치

[공식 모델 페이지](https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3).

| 다운로드 | 저장할 파일명 |
| --- | --- |
| [model.onnx](https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3/resolve/main/model.onnx) | wd-eva02-large-tagger-v3.onnx |
| [selected_tags.csv](https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3/resolve/main/selected_tags.csv) | wd-eva02-large-tagger-v3.csv |

두 파일은 설치한 **ComfyUI-WD14-Tagger 폴더의 models/**에 둡니다. 기본 구조:

```text
ComfyUI/custom_nodes/ComfyUI-WD14-Tagger/models/
  wd-eva02-large-tagger-v3.onnx
  wd-eva02-large-tagger-v3.csv
```

별도 WD14 모델 경로를 설정했다면 해당 위치를 사용합니다. 파일을 넣은 뒤 ComfyUI를 재시작합니다.

## Kagami-24k

### 빠른 설치 — ZIP과 배치 제공

1. 태그 분석 창의 **Kagami 노드 ZIP 다운로드**를 누릅니다. 배포본의 `system/comfyui_nodes/WorkbenchTaggers.zip`입니다.
2. **ComfyUI/custom_nodes/**에 압축을 풉니다. 중복 폴더 없이 다음 경로가 되어야 합니다.
3. **install.bat**을 실행합니다. ComfyUI의 Python을 자동 탐색해 필요한 패키지와 공식 모델 약 660MB를 준비하고 파일 해시를 검증합니다.
4. **ComfyUI를 재시작**하고 Workbench를 새로고침합니다.

```text
ComfyUI/custom_nodes/WorkbenchTaggers/
  __init__.py
  install.bat
  install.py
  requirements.txt
```

portable의 python_embeded와 ComfyUI의 .venv/venv를 지원합니다. 기존 ONNX Runtime이 있으면 유지합니다. 별도 Python 환경은 해당 환경에서 requirements.txt를 설치하고 install.py를 실행합니다.

### 수동 모델 설치

[공식 모델 페이지](https://huggingface.co/Redstonexs/kagami-24k).

- [model_prob.onnx](https://huggingface.co/Redstonexs/kagami-24k/resolve/main/onnx/model_prob.onnx)
- [selected_tags.csv](https://huggingface.co/Redstonexs/kagami-24k/resolve/main/selected_tags.csv)

이름을 바꾸지 말고 다음 위치에 함께 저장합니다. 노드 ZIP 설치와 ONNX Runtime도 필요합니다.

```text
ComfyUI/models/taggers/kagami-24k/
  model_prob.onnx
  selected_tags.csv
```

확률 출력인 model_prob.onnx를 사용합니다. Kagami는 NCHW/BGR 전처리가 필요하므로 기존 WD14 노드의 모델명만 바꿔서 실행하지 않습니다.

## 배포 구성

릴리스 빌더는 노드 원본 폴더, 설치 배치가 포함된 ZIP, 이 안내문을 함께 포함합니다. 대용량 모델 파일은 ZIP에 넣지 않고 공식 링크 또는 설치 배치로 받습니다. 특정 개발 PC의 경로는 포함하지 않습니다.

## 검증

`system/tests/check_kagami.py`: 두 모델 탐색·요청·결과·준비 안 된 모델과 오류 처리.
`system/tests/check_kagami_node.py`: Kagami NCHW/BGR·정규화·패딩과 출력 검증.
`system/tests/check_wd_drop.cjs`: 모델 전환, 다운로드·저장 위치 안내, 드롭·파일 선택·태그 입력과 실제 사용자 설정 격리.

## 분석 결과와 현재 태그 비교

오른쪽의 **분류 결과**와 **현재 태그와의 비교**는 색상으로 구분한 탭입니다. 분류 결과는 한 줄에 분류 하나를 두고 태그를 글자색만으로 촘촘하게 나열합니다. 프로젝트 사전의 실제 분류를 우선하고, 사전 밖의 태그는 Mexes/danbooru-tag-taxonomy로 보완합니다. 태그 호버에는 선택 태그와 같은 내부 사전 카드 또는 외부 사전 카드를 표시합니다. 분류 출처와 라이선스는 동봉한 third-party-danbooru-taxonomy.md에 기록합니다.

두 탭에서 초록색 태그를 좌클릭하면 추가 후 회색으로 바뀌며, 추가된 태그도 우클릭으로 제거할 수 있습니다. 빨간 태그를 우클릭하면 제거 후 회색 취소선으로 남고, 좌클릭으로 다시 추가할 수 있습니다. 실행 취소·다시 실행, 가중치 보존을 지원합니다.

체크박스는 카테고리에만 있습니다. 처음에는 자세·동작, 표정·시선, 신체부위, 소품·도구만 체크하며, 나머지는 직접 선택합니다. **결정**은 체크한 카테고리의 현재 필터 결과로 이미지 생성 태그를 교체하고 확정합니다. **롤백**은 창을 열었을 때 또는 마지막 결정 직후 상태로 돌아갑니다. 개별 태그의 체크박스와 체크 태그 추가 버튼은 사용하지 않습니다. 이미지 가져오기는 창 우측 상단 **가져오기** 버튼 또는 이미지 드롭으로 실행합니다.

카테고리 안에서는 실제 모델 점수가 높은 태그부터 표시합니다. 초기 threshold 입력은 없으며 두 모델 모두 0.22로 시작합니다. 분석 후 우측 결과 상단의 **표시 threshold** 슬라이더(최소 0.01)로 같은 분석 결과를 재필터링하며 ComfyUI에 재요청하지 않습니다. 상태 필터(`+분석만`, `-현재만`, `공통`, `*외부`)와 태그 검색으로 결과를 빠르게 좁힐 수 있습니다. 낮은 기준으로 내리면 처음 기준에 못 미쳤던 태그도 표시합니다. 점수 응답이 없는 구버전 노드에서도 기존 분석은 유지하고, 필터 대신 노드 업데이트 안내를 표시합니다. 미분류·검토 필요 태그도 남겨 선택할 수 있습니다.

## 부분 영역 분석

이미지 오른쪽 아래 **크롭 영역 지정** 버튼을 누르고 이미지 위를 드래그합니다. 인페인트와 같은 8px 단위 영역을 만들며, 영역을 드래그해 이동하고 모서리로 크기를 조절할 수 있습니다. X를 누르면 전체 이미지 분석으로 돌아갑니다. 도구 버튼을 꺼도 지정한 영역은 유지합니다. 영역을 바꾸면 기존 분석 결과를 비우고 지정 영역만 다시 분석합니다. 원본 이미지는 수정하지 않습니다.

외부 사전에만 등록된 태그는 앞에 *를 표시하며, 호버 카드에서 외부 사전의 실제 번역명과 설명을 보여줍니다. 사전 자체에 정보가 없는 태그에는 정보가 없음을 표시합니다.

## 폴더 이미지 일괄 실행

태그 분석 창 상단의 **일괄 실행**을 누르면 별도 팝업에서 현재 작업 폴더의 이미지 전체를 확인합니다. 하위 폴더의 이미지를 포함하며, 이미지가 없는 .prompt.txt 문서는 분석 대상에서 제외합니다. 각 카드에는 파일 경로와 현재 태그 수를 표시하고, 저장하지 않은 현재 편집이 있으면 그 내용의 태그 수도 반영합니다. 처음에는 아무 이미지도 선택하지 않습니다.

1. 교체할 이미지의 체크박스를 선택합니다. 전체 선택과 파일명 검색도 사용할 수 있습니다.
2. **맨 앞에 추가할 태그**와 **제외할 태그**를 쉼표 또는 줄바꿈으로 입력합니다. 밑줄·공백은 같은 태그로 비교하며 제외 목록을 우선 적용합니다. 입력한 목록과 분석 모델은 다음 사용을 위해 저장합니다.
3. **선택 이미지 분석**으로 선택 항목을 순서대로 분석합니다. 분석만으로 파일은 바뀌지 않습니다. 분석 후 threshold(최소 0.01)를 조절하거나 앞/제외 태그를 수정하면 결과를 즉시 다시 계산합니다.
4. 카드에서 교체될 태그와 개수를 확인한 뒤, 적용할 이미지만 체크한 상태로 **선택 템플릿 태그 교체**를 누릅니다. 결과는 이미지 옆의 기존 저장 규칙인 이름_tag.txt에 교체 저장합니다. 선택하지 않은 템플릿은 유지합니다.

일괄 실행은 태그 추가 모드를 제공하지 않습니다. 중지는 진행 중인 이미지 한 장을 완료한 뒤 나머지 대기 항목을 멈춥니다. 실패한 이미지는 다른 이미지와 분리해 표시하고, 빈 결과는 저장하지 않습니다. 분석 후 원본 태그나 미저장 편집이 변경된 항목은 다시 분석해야 합니다. 파일을 저장하는 순간에도 기존 내용이 같은지 비교하여 다른 수정과 충돌하면 덮어쓰지 않습니다.
