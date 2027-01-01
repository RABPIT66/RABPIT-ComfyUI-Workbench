# 태그 사전 구조

`assets/json/tag_dictionary.json`은 대분류 → 중분류 → 태그의 세 단계만 사용합니다.

```json
{
  "groups": [
    {
      "id": "limbs",
      "title": "팔/다리",
      "subgroups": [
        {
          "key": "arms",
          "name": "팔 형태",
          "tags": [
            {
              "id": "limbs.arms.arms_up",
              "tag": "arms up",
              "eng_label": "arms up",
              "kor_label": "팔 올리기",
              "search_tags": ["팔 올리기", "암즈 업"],
              "grade": 1
            }
          ]
        }
      ]
    }
  ]
}
```

예시는 구조 설명용입니다. 실제 번역·설명은 사전 파일에 저장된 값을 사용합니다.

- `id`와 `key`는 시스템 식별자, `title`과 `name`은 화면에 표시할 분류명입니다.
- `tags`에 태그 본문을 한 번만 정의합니다. 여러 중분류에 표시할 때는 다른 중분류의 `relatedTags`에 해당 태그 문자열을 넣습니다.
- `search_tags`는 검색 전용입니다. 음차·이명·관련 검색어가 프롬프트에 출력되지 않습니다.
- `forcedDependencies`, `promptTag`, `seedTag`, `advanced` 등 생성·의존성 설정은 태그 본문에 유지합니다.
- `separatorBefore`는 기존 중분류 구분선, `accent`는 기존 대분류 색상입니다. 화면의 스타일은 바꾸지 않습니다.
- `controls.personCounts`는 인원 수 조절기의 설명입니다. 실제 인원 태그는 인물 → 여성/남성에 각각 정의되어 있습니다.
- `assembly`에는 자동 태그 규칙과 대분류 묶음만 보관합니다. 중복된 `assembly.blocks`는 JSON에 보관하지 않고 로딩할 때 현재 분류 트리에서 만듭니다.

화면의 사전 네비게이터·카드·선택 태그·상세보기는 동일한 분류 트리에서 만든 UI 설정을 사용합니다. JSON 본문과 브라우저용 번들(`assets/js/tag-dictionary.js`)은 동일한 내용을 담아야 합니다.

기존 HUD 필터와 추천 통계의 식별자는 `system/src/data/tag-contexts.js`에서 연결합니다. 이 파일은 이전 분류 트리를 복원하는 화면 데이터가 아니라, 기존 키포인트·단일 선택 규칙·통계 버킷을 유지하기 위한 내부 호환 정보입니다. 실행 중에는 새 분류와 함께 조회하지만 사전 JSON에 예전 라벨·번들·그리드를 다시 추가하지 않습니다.

검증은 프로젝트 루트에서 `node system/tests/check_taxonomy.cjs`로 실행합니다.
