# 브랜드별 음료 등록

같은 이름이라도 브랜드별로 레시피를 한 건씩 등록한다. 한 브랜드에서 온도나 사이즈별 영양값이 다르면 각각 다른 원본 ID를 쓰고, 검색 결과에서 구별되도록 이름에 온도나 사이즈를 포함한다.

- `brand`에는 브랜드 코드 또는 한글 이름을 넣는다. 비어 있으면 공통 레시피로 처리한다. 파일명으로 브랜드를 추정하지 않는다.
- `mlPerServing`은 한 잔의 용량이다. `caffeineMgPerServing`, `sugarGPerServing`, `calorieKcalPerServing`은 모두 이 용량 기준이다.
- 새 시드 문서 ID는 `brand:브랜드키:원본ID` 형태다. 공통 레시피는 원본 ID를 유지한다. 기존 원본 ID 문서의 브랜드가 일치하면 업로드를 건너뛴다. 관리자 화면에서 생성한 문서는 Firestore 자동 ID를 쓰므로 시드로 추가하기 전에 중복 여부를 확인한다.

## 로컬 검증

```sh
npm run test:recipes
RECIPE_FILE=mega.json npm run seed:recipes:validate
```

`RECIPE_FILE`은 `seed/brand` 안의 파일명이며 기본값은 `paik.json`이다. `seed:recipes:safe`는 같은 파일을 검증하고 통과하면 Firestore에 새 문서를 생성한다. 기존 문서의 영양값 변경은 관리자 화면에서 한다.

## 사용자 기록

`drinkId`는 선택한 레시피 문서 ID다. `recipeSnapshot`에는 선택 당시의 브랜드, 용량, 1회 영양값을 저장한다. 토핑은 이 값에 포함되지 않는다. 기록 수정 시 저장한 값을 사용하고, 검색에서 레시피를 다시 선택하면 새 값을 적용한다. 빠르게 불러오기로 새 기록을 만들 때는 같은 ID와 브랜드의 최신 레시피를 우선한다.

기존 `brandLabel`과 `brandNormalized`에는 사용자가 직접 입력한 장소가 들어 있으므로 브랜드 판별에 쓰지 않는다. 스냅샷이 없는 예전 기록을 수정할 때는 저장된 합계에서 토핑을 제외해 영양값을 복원한다. 반올림 전의 정확한 값은 복원할 수 없다.
