# 울산산업고 스쿨버스 노선도

7대 스쿨버스(64개 정류장)의 노선·시간을 지도에서 보여 주는 정적 웹사이트입니다. 서버·DB·API 키 없이 동작합니다.

## 폴더 구조
| 경로 | 내용 |
|---|---|
| `site/` | **배포할 폴더** (index.html, app.js, style.css, data.js) |
| `data/routes.csv` | 호차별 지역·정원·색상·비고 (엑셀로 수정 가능) |
| `data/stops.csv` | 정류장 이름·시간·좌표·위치확인 여부 (엑셀로 수정 가능) |
| `tools/build_data.py` | CSV → `site/data.js` 변환 + 도로 경로 계산 |
| `backdata/` | 원본 자료. **학생 명단이 있으니 절대 배포하지 마세요** |

## 노선이 바뀌었을 때
1. `data/stops.csv`를 엑셀로 열어 수정합니다 (시간·이름·추가/삭제).
2. `python tools/build_data.py` 실행 → `site/data.js`가 새로 만들어집니다.
3. 커밋 후 배포합니다 (아래 두 줄).
   ```powershell
   git add -A; git commit -m "노선 수정"; git push
   ```
   ```powershell
   git subtree push --prefix site origin gh-pages
   ```
   1~2분 뒤 https://tg4518.github.io/sanup-schoolbus/ 에 반영됩니다.
   - `site/app.js`·`style.css`를 고쳤다면 `site/index.html`의 `?v=17` 숫자를 하나 올려야 방문자 폰의 캐시가 갱신됩니다.
   - 공유 링크 주소는 `tools/build_data.py`의 `shareUrl`(현재 https://온.한국/산업고스쿨)입니다.

## 정류장 위치 바로잡기 (편집 모드)
- 주소 뒤에 `?edit`를 붙여 엽니다 (예: `http://localhost:5173/?edit`).
- 점선 테두리 핀 = 위치를 추정한 정류장(현재 19곳). 핀을 끌어서 실제 승차 위치에 놓습니다.
- **stops.csv 내려받기** 버튼 → `data/stops.csv`를 받은 파일로 바꾸고 → 2번처럼 빌드합니다.

## 미리보기
```powershell
python -m http.server 5173 --directory site
```

## 배포 방법 (택1)
- **GitHub Pages / Netlify / Cloudflare Pages**: `site/` 폴더만 올리면 끝 (무료, HTTPS → '내 주변 정류장' 위치 기능 동작).
- 학교 홈페이지 팝업의 '지도로 연결' 버튼 링크를 배포 주소로 바꿉니다.
- 특정 호차·정류장으로 바로 가는 링크: `주소/#r=6` (6호차), `주소/#r=6&s=1` (6호차 2번째 정류장). 가정통신문 QR코드로 쓰기 좋습니다.

## 지도 배경
기본은 OpenStreetMap 타일입니다. 접속이 많아지면 [브이월드](https://www.vworld.kr) 무료 키를 받아 `site/app.js`의 `tileUrl`만 바꾸면 국토부 지도로 교체됩니다.
