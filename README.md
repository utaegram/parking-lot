# 주차 빈자리

내 위치 주변 공영·민영 주차장의 실시간 빈자리를 지도와 목록으로 보여주는 웹앱입니다.
데이터는 공공데이터포털의 **한국교통안전공단_주차정보 제공 API**(시설정보 + 실시간 정보)를 씁니다.

## 파일

| 파일 | 설명 |
| --- | --- |
| `worker.js` | Cloudflare Worker에 올리는 배포용 파일. 앱 화면 + API 중계 서버가 한 파일에 들어 있음 |
| `index.html` | 앱 화면 원본. 컴퓨터에서 바로 열면 예시 데이터로 미리보기 |
| `worker-src.js` | 중계 서버 원본 (`__HTML__` 자리에 index.html이 들어가 worker.js가 됨) |

## 배포 (Cloudflare Workers, 무료)

1. dash.cloudflare.com → Workers & Pages → Create → Worker 생성
2. Edit code → `worker.js` 내용 전체 붙여넣기 → Deploy
3. Settings → Variables and Secrets → `KOTSA_KEY` 이름으로 인증키를 **Secret**으로 저장 (Decoding 키 권장)
4. 공공데이터포털에서 API 활용신청이 승인됐는지 확인 (심의승인)
5. `https://<이름>.workers.dev` 를 휴대폰으로 열고 홈 화면에 추가

## 주소

- `/` 앱 화면
- `/api/lots?sido=44&sigungu=44131,44133` 시설정보와 실시간 빈자리를 합친 결과
- `/api/raw?op=PrkSttusInfo_v1&sido=44&sigungu=44131` 원본 응답 3건 (필드명 확인용)

## 동작 방식

- 시설정보(위치·면수)는 하루, 실시간 빈자리는 60초 동안 Worker 캐시에 보관해 API 호출량을 줄입니다.
- 실시간 연계가 없는 주차장은 위치·면수만 "정보없음"으로 표시됩니다.
- 인증키는 Worker의 Secret에만 저장되고 화면이나 저장소에는 들어가지 않습니다.

## 수정 후 다시 만들기

`index.html` 이나 `worker-src.js` 를 고친 뒤:

```bash
python3 build.py
```
