# 공항 주차 빈자리

청주·김포·김해·제주 등 한국공항공사 공항의 주차장별 실시간 빈자리를 보여주는 휴대폰용 웹앱입니다.
데이터는 공공데이터포털의 **한국공항공사_전국공항 실시간 주차정보_GW**를 씁니다(원본 60초마다 갱신).

## 파일

| 파일 | 설명 |
| --- | --- |
| `worker.js` | Cloudflare Worker 배포용 파일. 앱 화면 + API 중계 서버가 한 파일에 들어 있음 |
| `index.html` | 앱 화면 원본. 컴퓨터에서 바로 열면 예시 데이터로 미리보기 |
| `worker-src.js` | 중계 서버 원본 (`__HTML__` 자리에 index.html이 들어가 worker.js가 됨) |
| `wrangler.jsonc` | Cloudflare 배포 설정 |

## 설정

1. 공공데이터포털에서 '한국공항공사_전국공항 실시간 주차정보_GW' 활용신청 (자동승인)
2. Cloudflare Worker → Settings → **Runtime variables and secrets** → Secret `KOTSA_KEY`(또는 `DATA_KEY`)에 인증키 저장
3. GitHub에 올리면 Cloudflare가 자동 배포

## 주소

- `/` 앱 화면
- `/api/airports` 공항 주차장 실시간 현황(정리된 형태, 30초 캐시)
- `/api/raw` 공항공사 원본 응답(확인용)

## 계산 방식

- 빈자리 = 총면수 − 주차대수(총면수 초과분은 총면수로 제한)
- 총면수가 0이면 미운영으로 보고 "정보없음" 표시

## 수정 후 다시 만들기

```bash
python3 build.py
```
