# 자세 체계

HTML poseCatalogData와 assets/json/pose_catalog.json은 같은 67개 자세·8개 분류를 사용합니다. 각 자세의 12개 앵글을 합하면 804개입니다. 첨부 엑셀의 자세 앵글 목록을 변경 코드·조합·판정의 기준으로 사용합니다.

기본 자세의 두 자리 접두사를 조합에 유지합니다. squatting + frogtie는 S141입니다. the pose는 첨부 엑셀에 따라 on stomach + the pose / S331로 연결합니다. 구번호 별칭과 삭제 코드는 요청 경로에서 완전히 제외합니다.

특수 템플릿과 삭제 요청된 9개 조합은 목록·코드·메타데이터·별칭에서 제거합니다. sitting on lap은 사전에서도 제거합니다. straddling과 full nelson 등 나머지 개별 태그는 보존합니다. 삭제 코드의 파일명은 예시 파일로 인식하지 않습니다.

pose_compatibility.json은 엑셀 판정의 비교용 목록입니다. 판정 x인 61개 조합은 EXAMPLE_CODE_META의 c=incompatible, n=호환불가로 반영됩니다. 빈 판정은 검증 완료로 추정하지 않습니다.

기본 좌우 앵글은 three quarter view(A41)입니다. 순환·사전 순서는 three quarter view → from behind → from side → straight-on입니다. 자세 미선택(0_A**)과 삭제·구번호는 이미지·TXT·미리읽기 요청 전에 차단합니다.
