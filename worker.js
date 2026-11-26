// 공항 주차 빈자리 — Cloudflare Worker (중계 서버 + 앱 화면)
// 데이터: 한국공항공사_전국공항 실시간 주차정보 (공공데이터포털)
// 환경변수 KOTSA_KEY(또는 DATA_KEY)에 공공데이터포털 인증키를 Secret으로 넣으세요.
//   GET /              → 앱 화면
//   GET /api/airports  → 전국 공항 주차장 실시간 현황(정리된 형태)
//   GET /api/raw       → 공항공사 원본 응답(확인용)

const ENDPOINT = 'https://apis.data.go.kr/B551178/parking-realtime-status/info';
const HTML = "<!DOCTYPE html>\n<html lang=\"ko\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>공항 주차 빈자리</title>\n<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">\n<link href=\"https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;600;700&display=swap\" rel=\"stylesheet\">\n<style>\n/* VOICE: 공항 안내판처럼 짧고 분명하게\n   IDEA: 공항 주차장 입구의 \"잔여 ○○면\" 전광판\n   PICTURE: 주차장마다 큰 숫자 전광판 카드\n   COLOUR and TYPE: 표지판 파랑, 상태색(여유·보통·혼잡·만차) / IBM Plex Sans KR\n   LAYOUT: 상단 바 → 공항 탭 → 요약 → 주차장 카드 목록 */\n:root{color-scheme:light dark;\n--bg:light-dark(#f4f6fa,#0d1320);--card:light-dark(#fff,#161f33);--ink:light-dark(#121a2b,#e8edf7);\n--mute:light-dark(#5b667c,#9aa6bd);--line:light-dark(#dde3ee,#26324d);--blue:#1f4fb8;\n--ok:#12925a;--mid:#e09a00;--bad:#d93a2b;--none:#8a94a8}\n:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}\n*{box-sizing:border-box;min-width:0}\nbody{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 \"IBM Plex Sans KR\",system-ui,sans-serif;overflow-x:clip}\nheader{background:var(--blue);color:#fff;padding:12px max(4vw,14px);display:flex;gap:10px;align-items:center}\n.logo{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;margin-right:auto}\n.logo b{display:grid;place-items:center;width:36px;height:36px;border:3px solid #fff;border-radius:8px;font-size:22px}\nbutton{font:inherit;font-size:16px;min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);padding:0 14px;cursor:pointer;font-weight:600}\nheader button{border-color:transparent}\nbutton:focus-visible,a:focus-visible{outline:3px solid #ffb400;outline-offset:2px}\n.wrap{max-width:1100px;margin:0 auto;padding:14px max(4vw,14px) 40px}\n.tabs{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;margin-bottom:14px}\n.tabs button{flex:none;border-radius:999px}\n.tabs button[aria-pressed=true]{background:var(--blue);color:#fff;border-color:var(--blue)}\n.sum{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 14px;margin:0 0 14px}\n.sum h1{margin:0;font-size:clamp(26px,6vw,36px);line-height:1.1}\n.sum .big{font-size:clamp(26px,6vw,36px);font-weight:700;white-space:nowrap}\n.sum .t{color:var(--mute);font-size:14px;width:100%}\n.notice{border-radius:12px;padding:12px 14px;margin-bottom:12px;font-size:15px;background:light-dark(#fff4d6,#3a2f10);border:1px solid light-dark(#f1d27a,#6b5518)}\n.notice.err{background:light-dark(#fde7e4,#3b1714);border-color:light-dark(#f2b3ab,#6e2a23)}\n.notice button{margin-top:8px}\n.list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:12px}\n.lot{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px}\n.lot h3{margin:0;font-size:17px;line-height:1.3}\n.lot .ap{color:var(--mute);font-size:14px}\n.num{grid-row:1/3;grid-column:2;text-align:right;font-weight:700;font-size:34px;line-height:1;white-space:nowrap}\n.num small{display:block;font-size:13px;font-weight:600;margin-top:4px}\n.meter{grid-column:1/-1;height:10px;border-radius:99px;background:var(--line);overflow:hidden;margin-top:10px}\n.meter i{display:block;height:100%}\n.row{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px;font-size:14px;color:var(--mute)}\n.row a{margin-left:auto;display:inline-flex;align-items:center;min-height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--line);color:var(--ink);text-decoration:none;font-weight:600}\n.empty{color:var(--mute);padding:30px 0;text-align:center}\n@media(prefers-reduced-motion:no-preference){.meter i{transition:width .5s}}\n</style>\n</head>\n<body>\n<header>\n  <div class=\"logo\"><b>P</b>공항 주차 빈자리</div>\n  <button id=\"refresh\" type=\"button\">새로고침</button>\n</header>\n<main class=\"wrap\">\n  <div class=\"tabs\" id=\"tabs\" role=\"group\" aria-label=\"공항 선택\"></div>\n  <div class=\"sum\" id=\"sum\"></div>\n  <div id=\"notice\"></div>\n  <div class=\"list\" id=\"list\"></div>\n</main>\n<script>\n{\n  // 예시 데이터(실제 값 아님) — 서버 없이 화면을 미리 볼 때만 사용\n  const DEMO = [\n    ['청주', '제1주차장', 1200, 830], ['청주', '제2주차장', 900, 900], ['청주', '장기주차장', 1500, 1120],\n    ['김포', '국내선 제1주차장', 1800, 1800], ['김포', '국제선 주차빌딩', 1300, 1139],\n    ['제주', '여객 제1주차장', 1100, 1010], ['김해', '국내선 주차빌딩', 1600, 1200]\n  ].map((d) => ({ airport: d[0], name: d[1] + ' (예시)', total: d[2], stay: d[3], free: Math.max(0, d[2] - Math.min(d[3], d[2])), time: '' }));\n\n  const $ = (id) => document.getElementById(id);\n  const esc = (s) => String(s == null ? '' : s).replace(/[&<>\"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]));\n  const store = {\n    get(k, d) { try { const v = localStorage.getItem('ap_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },\n    set(k, v) { try { localStorage.setItem('ap_' + k, JSON.stringify(v)); } catch (e) {} }\n  };\n  const params = new URLSearchParams(location.search);\n  const API = (params.get('api') || '').replace(/\\/$/, '');\n  const state = { airport: store.get('airport', '청주'), lots: [], sourceTime: '', updated: null, demo: params.has('demo') || location.protocol === 'file:' };\n\n  function status(l) {\n    if (l.free == null || !l.total) return { t: '정보없음', c: 'var(--none)' };\n    if (l.free <= 0) return { t: '만차', c: 'var(--bad)' };\n    const r = l.free / l.total;\n    if (r >= 0.3) return { t: '여유', c: 'var(--ok)' };\n    if (r >= 0.1) return { t: '보통', c: 'var(--mid)' };\n    return { t: '혼잡', c: 'var(--bad)' };\n  }\n  function notice(html, err) { $('notice').innerHTML = html ? '<div class=\"notice' + (err ? ' err' : '') + '\">' + html + '</div>' : ''; }\n  function fmtSource(s) {\n    // \"20261127 012800\" 또는 \"2026-11-27 01:28:00\" 형태를 \"01:28\"로\n    const d = String(s || '').replace(/\\D/g, '');\n    if (d.length >= 12) return d.slice(8, 10) + ':' + d.slice(10, 12);\n    return s || '';\n  }\n\n  function render() {\n    const airports = Array.from(new Set(state.lots.map((l) => l.airport)));\n    if (airports.length && state.airport !== '전체' && !airports.includes(state.airport)) {\n      const near = airports.find((a) => a.includes(state.airport) || state.airport.includes(a));\n      state.airport = near || airports[0];\n    }\n    const tabs = ['전체'].concat(airports);\n    $('tabs').innerHTML = tabs.map((a) => '<button type=\"button\" data-a=\"' + esc(a) + '\" aria-pressed=\"' + (a === state.airport) + '\">' + esc(a) + '</button>').join('');\n\n    const rows = state.lots.filter((l) => state.airport === '전체' || l.airport === state.airport);\n    const free = rows.reduce((s, l) => s + (l.free || 0), 0);\n    const time = state.sourceTime ? fmtSource(state.sourceTime) : (state.updated ? new Date(state.updated).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '-');\n    $('sum').innerHTML = rows.length\n      ? '<h1>' + esc(state.airport === '전체' ? '전국 공항' : state.airport + '공항') + '</h1><span class=\"big\">빈자리 ' + free.toLocaleString() + '면</span><span class=\"t\">주차장 ' + rows.length + '곳 · ' + esc(time) + ' 기준 · 1분마다 자동 갱신</span>'\n      : '';\n\n    $('list').innerHTML = rows.length ? rows.map((l) => {\n      const s = status(l);\n      const pct = l.free != null && l.total ? Math.max(0, Math.min(100, (1 - l.free / l.total) * 100)) : 0;\n      const q = 'https://map.kakao.com/?q=' + encodeURIComponent(l.airport + '공항 ' + l.name.replace(' (예시)', ''));\n      return '<article class=\"lot\">' +\n        '<h3>' + esc(l.name) + '</h3>' +\n        '<div class=\"num\" style=\"color:' + s.c + '\">' + (l.free == null ? '–' : esc(l.free.toLocaleString())) + '<small>' + s.t + '</small></div>' +\n        '<div class=\"ap\">' + esc(l.airport) + '공항' + (l.total ? ' · 전체 ' + esc(l.total.toLocaleString()) + '면' : '') + '</div>' +\n        '<div class=\"meter\" aria-hidden=\"true\"><i style=\"width:' + pct + '%;background:' + s.c + '\"></i></div>' +\n        '<div class=\"row\"><span>' + (l.total ? '이용률 ' + Math.round(pct) + '%' : '총면수 정보 없음') + '</span><a href=\"' + esc(q) + '\" target=\"_blank\" rel=\"noopener\">지도</a></div>' +\n        '</article>';\n    }).join('') : (state.lots.length ? '<p class=\"empty\">이 공항의 주차장 정보가 없어요.</p>' : '');\n  }\n\n  async function load() {\n    if (state.demo) {\n      state.lots = DEMO; state.sourceTime = ''; state.updated = Date.now();\n      notice('지금은 <b>예시 데이터</b>로 화면만 보여주고 있어요. 실제 주차 현황이 아닙니다.');\n      render(); return;\n    }\n    try {\n      const res = await fetch(API + '/api/airports', { cache: 'no-store' });\n      const text = await res.text();\n      let j;\n      try { j = JSON.parse(text); } catch (e) {\n        const m = text.match(/<title>([^<]*)<\\/title>/i);\n        throw new Error('서버 응답 오류 ' + res.status + (m ? ' (' + m[1].trim() + ')' : ''));\n      }\n      if (!res.ok || j.error) throw new Error(j.error || ('HTTP ' + res.status));\n      state.lots = j.lots || []; state.sourceTime = j.sourceTime || ''; state.updated = j.updated || Date.now();\n      notice(state.lots.length ? '' : '공항공사에서 받은 주차장 정보가 없어요.');\n      render();\n    } catch (e) {\n      if (state.lots.length) { notice('최신 정보 갱신에 실패해 이전 정보를 보여주고 있어요: ' + esc(e.message)); render(); }\n      else notice('주차 정보를 불러오지 못했어요: ' + esc(e.message) + '<br><button type=\"button\" id=\"goDemo\">예시 데이터로 화면 보기</button>', true);\n    }\n  }\n\n  $('tabs').addEventListener('click', (e) => {\n    const b = e.target.closest('[data-a]'); if (!b) return;\n    state.airport = b.dataset.a; store.set('airport', state.airport); render();\n  });\n  $('refresh').addEventListener('click', load);\n  $('notice').addEventListener('click', (e) => { if (e.target.id === 'goDemo') { state.demo = true; load(); } });\n  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);\n  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });\n\n  load();\n}\n</script>\n</body>\n</html>\n";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    try {
      const key = env.DATA_KEY || env.KOTSA_KEY;
      if (!key) throw new Error('인증키(KOTSA_KEY) 환경변수가 설정되지 않았습니다');
      if (url.pathname === '/api/airports') return cors(await airportsCached(key, ctx));
      if (url.pathname === '/api/raw') return cors(json(await callApi(key)));
    } catch (e) {
      return cors(json({ error: e.message }, 500));
    }
    return new Response('Not found', { status: 404 });
  }
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}
function cors(res) {
  const h = new Headers(res.headers);
  h.set('access-control-allow-origin', '*');
  h.set('access-control-allow-methods', 'GET, OPTIONS');
  return new Response(res.body, { status: res.status, headers: h });
}

// 인증키: Encoding 키(%가 들어간 키)는 그대로, Decoding 키는 인코딩해서 붙임
async function callApi(key) {
  const k = String(key).trim();
  const sk = k.includes('%') ? k : encodeURIComponent(k);
  const url = ENDPOINT + '?serviceKey=' + sk + '&pageNo=1&numOfRows=100&type=json';
  const res = await fetch(url);
  const text = (await res.text()).trim();
  if (!text.startsWith('{')) throw new Error('공항공사 응답이 JSON이 아닙니다(인증키·활용승인 확인): ' + text.slice(0, 160));
  return JSON.parse(text);
}

const int = (v) => {
  const n = parseInt(String(v == null ? '' : v).replace(/,/g, ''), 10);
  return Number.isFinite(n) ? n : null;
};

function parse(payload) {
  if (payload.OpenAPI_ServiceResponse) {
    const h = payload.OpenAPI_ServiceResponse.cmmMsgHeader || {};
    throw new Error('인증 오류: ' + (h.errMsg || '') + ' ' + (h.returnAuthMsg || ''));
  }
  const r = payload.response || {};
  const code = r.header && r.header.resultCode;
  if (code && code !== '00') throw new Error('공항공사 오류 ' + code + ': ' + (r.header.resultMsg || ''));
  let items = r.body && r.body.items;
  if (items && !Array.isArray(items)) items = items.item;
  if (items && !Array.isArray(items)) items = [items];
  items = items || [];

  let latest = '';
  const lots = items.map((it) => {
    const total = int(it.parkingFullSpace);
    const stay = int(it.parkingIstay);
    const time = [it.parkingGetdate, it.parkingGettime].filter(Boolean).join(' ');
    if (time > latest) latest = time;
    let free = null;
    // 총면수 0 이하는 미운영·정보없음, 100% 이상은 만차(카운터가 넘칠 수 있어 상한 처리)
    if (total && total > 0 && stay !== null) free = Math.max(0, total - Math.min(stay, total));
    return {
      airport: String(it.aprKor || '').trim(),
      name: String(it.parkingAirportCodeName || '').trim(),
      total: total && total > 0 ? total : null,
      stay,
      free,
      time
    };
  }).filter((l) => l.airport && l.name);
  return { lots, sourceTime: latest };
}

// 원본은 60초마다 갱신되므로 30초 동안 결과를 재사용
async function airportsCached(key, ctx) {
  const req = new Request('https://cache.parking.local/airports-v1');
  const hit = await caches.default.match(req);
  if (hit) return new Response(hit.body, { headers: { 'content-type': 'application/json; charset=utf-8' } });
  const data = parse(await callApi(key));
  const body = JSON.stringify({ updated: Date.now(), sourceTime: data.sourceTime, lots: data.lots });
  ctx.waitUntil(caches.default.put(req, new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=30' } })));
  return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
