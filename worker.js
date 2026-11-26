// 주차 빈자리 — Cloudflare Worker (중계 서버 + 앱 화면)
// 환경변수 KOTSA_KEY 에 공공데이터포털 인증키(Decoding 키 권장)를 넣으세요.
//   GET /                 → 앱 화면
//   GET /api/lots?sido=44&sigungu=44131,44133 → 시설정보 + 실시간 결합 결과
//   GET /api/raw?op=PrkSttusInfo_v1&sido=44&sigungu=44131 → 원본 응답 3건(필드 확인용)

const BASE = 'https://apis.data.go.kr/B553881/Parking_v1';
const OPS = ['PrkSttusInfo_v1', 'PrkOprInfo_v1', 'PrkRealtimeInfo_v1'];
const HTML = "<!DOCTYPE html>\n<html lang=\"ko\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>주차 빈자리</title>\n<link rel=\"stylesheet\" href=\"https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css\">\n<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">\n<link href=\"https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;600;700&display=swap\" rel=\"stylesheet\">\n<style>\n/* VOICE: 도로 안내표지처럼 짧고 분명하게\n   IDEA: 주차장 입구의 \"P 빈자리 숫자\" 전광판\n   PICTURE: 지도 위 숫자 핀 + 큰 숫자 카드\n   COLOUR and TYPE: 표지판 파랑, 흰 바탕, 상태색(여유·보통·혼잡) / IBM Plex Sans KR\n   LAYOUT: 상단 바 → 지도 → 필터 → 목록(폰은 세로로 쌓음) */\n:root{color-scheme:light dark;\n--bg:light-dark(#f4f6fa,#0d1320);--card:light-dark(#fff,#161f33);--ink:light-dark(#121a2b,#e8edf7);\n--mute:light-dark(#5b667c,#9aa6bd);--line:light-dark(#dde3ee,#26324d);--blue:#1f4fb8;\n--ok:#12925a;--mid:#e09a00;--bad:#d93a2b;--none:#8a94a8}\n:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}\n*{box-sizing:border-box;min-width:0}\nbody{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 \"IBM Plex Sans KR\",system-ui,sans-serif;overflow-x:clip}\nheader{background:var(--blue);color:#fff;padding:12px max(4vw,14px);display:flex;flex-wrap:wrap;gap:10px;align-items:center}\n.logo{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;margin-right:auto}\n.logo b{display:grid;place-items:center;width:36px;height:36px;border:3px solid #fff;border-radius:8px;font-size:22px}\nselect,button{font:inherit;font-size:16px;min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);padding:0 12px}\nheader select,header button{border-color:transparent}\nbutton{cursor:pointer;font-weight:600}\nbutton:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid #ffb400;outline-offset:2px}\n#map{height:clamp(260px,46vh,520px);background:var(--line)}\n.wrap{max-width:1240px;margin:0 auto;padding:14px max(4vw,14px) 40px}\n.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}\n.chip{border-radius:999px;padding:0 16px}\n.chip[aria-pressed=true]{background:var(--blue);color:#fff;border-color:var(--blue)}\n.meta{color:var(--mute);font-size:14px;margin-left:auto}\n.notice{border-radius:12px;padding:12px 14px;margin-bottom:12px;font-size:15px;background:light-dark(#fff4d6,#3a2f10);border:1px solid light-dark(#f1d27a,#6b5518)}\n.notice.err{background:light-dark(#fde7e4,#3b1714);border-color:light-dark(#f2b3ab,#6e2a23)}\n.notice button{margin-top:8px}\n.list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:12px}\n.lot{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px}\n.lot h3{margin:0;font-size:17px;line-height:1.3}\n.lot .addr{color:var(--mute);font-size:14px;grid-column:1/2}\n.num{grid-row:1/3;grid-column:2;text-align:right;font-weight:700;font-size:30px;line-height:1;white-space:nowrap}\n.num small{display:block;font-size:13px;font-weight:600;margin-top:4px}\n.meter{grid-column:1/-1;height:8px;border-radius:99px;background:var(--line);overflow:hidden;margin-top:8px}\n.meter i{display:block;height:100%}\n.row{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px;font-size:14px;color:var(--mute)}\n.row a,.star{margin-left:auto;display:inline-flex;align-items:center;min-height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--line);color:var(--ink);text-decoration:none;font-weight:600;background:none}\n.star{margin-left:0;font-size:18px;padding:0 10px}\n.star[aria-pressed=true]{color:#e09a00}\n.empty{color:var(--mute);padding:30px 0;text-align:center}\n.pin{background:none;border:0}\n.pin span{display:grid;place-items:center;min-width:34px;height:28px;padding:0 6px;border-radius:8px;color:#fff;font:700 14px \"IBM Plex Sans KR\",sans-serif;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);white-space:nowrap}\n.me{width:18px;height:18px;border-radius:50%;background:#1f4fb8;border:3px solid #fff;box-shadow:0 0 0 6px rgba(31,79,184,.25)}\n@media(max-width:600px){.logo{font-size:18px}.meta{margin-left:0;width:100%}}\n@media(prefers-reduced-motion:no-preference){.meter i{transition:width .5s}}\n</style>\n</head>\n<body>\n<header>\n  <div class=\"logo\"><b>P</b>주차 빈자리</div>\n  <select id=\"region\" aria-label=\"지역 선택\"></select>\n  <button id=\"refresh\" type=\"button\">새로고침</button>\n</header>\n<div id=\"map\" role=\"region\" aria-label=\"주차장 지도\"></div>\n<main class=\"wrap\">\n  <div id=\"notice\"></div>\n  <div class=\"bar\" id=\"radius\" role=\"group\" aria-label=\"검색 반경\"></div>\n  <div class=\"bar\">\n    <button class=\"chip\" id=\"liveOnly\" type=\"button\" aria-pressed=\"false\">실시간 정보 있는 곳만</button>\n    <button class=\"chip\" id=\"favOnly\" type=\"button\" aria-pressed=\"false\">★ 즐겨찾기만</button>\n    <span class=\"meta\" id=\"meta\">불러오는 중…</span>\n  </div>\n  <div class=\"list\" id=\"list\"></div>\n</main>\n<script src=\"https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js\"></script>\n<script>\n{\n  // 지역 프리셋: 시도코드 + 시군구코드(행정표준코드)\n  const REGIONS = [\n    { id: 'cheonan', name: '천안시', sido: '44', sigungu: '44131,44133', center: [36.8151, 127.1139] },\n    { id: 'asan', name: '아산시', sido: '44', sigungu: '44200', center: [36.7898, 127.0018] },\n    { id: 'sejong', name: '세종시', sido: '36', sigungu: '36110', center: [36.4801, 127.2890] },\n    { id: 'daejeon', name: '대전 서구', sido: '30', sigungu: '30170', center: [36.3554, 127.3838] }\n  ];\n  const RADII = [[500, '500m'], [1000, '1km'], [3000, '3km'], [0, '전체']];\n\n  // 예시 데이터(실제 주차장 아님) — 서버 없이 화면을 미리 볼 때만 사용\n  const DEMO = [\n    ['(예시) 터미널 앞 공영주차장', '천안시 동남구 예시로 1', 36.8195, 127.1565, 120, 34],\n    ['(예시) 시청 노외주차장', '천안시 서북구 예시로 2', 36.8160, 127.1125, 210, 5],\n    ['(예시) 중앙시장 공영주차장', '천안시 동남구 예시로 3', 36.8085, 127.1490, 85, 0],\n    ['(예시) 역 서부 공영주차장', '천안시 동남구 예시로 4', 36.8098, 127.1440, 150, 61],\n    ['(예시) 불당 공영주차장', '천안시 서북구 예시로 5', 36.8140, 127.1050, 96, 18],\n    ['(예시) 쌍용 노상주차장', '천안시 서북구 예시로 6', 36.7980, 127.1250, 40, null],\n    ['(예시) 신방 공영주차장', '천안시 동남구 예시로 7', 36.7905, 127.1320, 70, 9]\n  ].map((d, i) => ({ id: 'demo' + i, name: d[0], addr: d[1], lat: d[2], lon: d[3], total: d[4], free: d[5] }));\n\n  const $ = (id) => document.getElementById(id);\n  const esc = (s) => String(s == null ? '' : s).replace(/[&<>\"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]));\n  const store = {\n    get(k, d) { try { const v = localStorage.getItem('pk_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },\n    set(k, v) { try { localStorage.setItem('pk_' + k, JSON.stringify(v)); } catch (e) {} }\n  };\n\n  const params = new URLSearchParams(location.search);\n  const API = (params.get('api') || '').replace(/\\/$/, '');\n  const state = {\n    region: store.get('region', 'cheonan'),\n    radius: store.get('radius', 1000),\n    liveOnly: store.get('liveOnly', false),\n    favOnly: false,\n    favs: new Set(store.get('favs', [])),\n    lots: [], me: null, rtCount: null, demo: params.has('demo') || location.protocol === 'file:', updated: null\n  };\n\n  // 지도\n  let map = null, layer = null, meMarker = null;\n  if (window.L) {\n    map = L.map('map', { zoomControl: true }).setView(REGIONS[0].center, 14);\n    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {\n      maxZoom: 19, attribution: '&copy; OpenStreetMap'\n    }).addTo(map);\n    layer = L.layerGroup().addTo(map);\n  } else {\n    $('map').style.display = 'none';\n  }\n\n  function region() { return REGIONS.find((r) => r.id === state.region) || REGIONS[0]; }\n  function dist(a, b) {\n    const R = 6371000, t = Math.PI / 180;\n    const dLat = (b[0] - a[0]) * t, dLon = (b[1] - a[1]) * t;\n    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dLon / 2) ** 2;\n    return 2 * R * Math.asin(Math.sqrt(h));\n  }\n  function fmtDist(m) { return m < 1000 ? Math.round(m) + 'm' : (m / 1000).toFixed(1) + 'km'; }\n  function status(l) {\n    if (l.free == null) return { t: '정보없음', c: 'var(--none)', hex: '#8a94a8' };\n    if (l.free <= 0) return { t: '만차', c: 'var(--bad)', hex: '#d93a2b' };\n    const r = l.total ? l.free / l.total : 1;\n    if (r >= 0.3) return { t: '여유', c: 'var(--ok)', hex: '#12925a' };\n    if (r >= 0.1) return { t: '보통', c: 'var(--mid)', hex: '#e09a00' };\n    return { t: '혼잡', c: 'var(--bad)', hex: '#d93a2b' };\n  }\n  function notice(html, err) { $('notice').innerHTML = html ? '<div class=\"notice' + (err ? ' err' : '') + '\">' + html + '</div>' : ''; }\n\n  // 컨트롤 그리기\n  $('region').innerHTML = REGIONS.map((r) => '<option value=\"' + r.id + '\">' + esc(r.name) + '</option>').join('');\n  $('region').value = state.region;\n  function drawRadius() {\n    $('radius').innerHTML = RADII.map((r) => '<button type=\"button\" class=\"chip\" data-r=\"' + r[0] + '\" aria-pressed=\"' + (state.radius === r[0]) + '\">' + r[1] + '</button>').join('');\n  }\n  function drawToggles() {\n    $('liveOnly').setAttribute('aria-pressed', state.liveOnly);\n    $('favOnly').setAttribute('aria-pressed', state.favOnly);\n  }\n\n  // 목록·지도 그리기\n  function render() {\n    const center = state.me || region().center;\n    let rows = state.lots.map((l) => Object.assign({}, l, { d: dist(center, [l.lat, l.lon]) }));\n    if (state.radius) rows = rows.filter((l) => l.d <= state.radius);\n    if (state.liveOnly) rows = rows.filter((l) => l.free != null);\n    if (state.favOnly) rows = rows.filter((l) => state.favs.has(l.id));\n    rows.sort((a, b) => a.d - b.d);\n\n    const live = rows.filter((l) => l.free != null).length;\n    const time = state.updated ? new Date(state.updated).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '-';\n    $('meta').textContent = rows.length + '곳 · 실시간 ' + live + '곳 · ' + time + ' 기준' + (state.me ? '' : ' · 지역 중심 기준') + (state.rtCount != null ? ' · 지역 실시간 연계 ' + state.rtCount + '곳' : '');\n\n    $('list').innerHTML = rows.length ? rows.slice(0, 80).map((l) => {\n      const s = status(l);\n      const pct = l.free != null && l.total ? Math.max(0, Math.min(100, (1 - l.free / l.total) * 100)) : 0;\n      const fav = state.favs.has(l.id);\n      const nav = 'https://map.kakao.com/link/to/' + encodeURIComponent(l.name) + ',' + l.lat + ',' + l.lon;\n      return '<article class=\"lot\">' +\n        '<h3>' + esc(l.name) + '</h3>' +\n        '<div class=\"num\" style=\"color:' + s.c + '\">' + (l.free == null ? '–' : esc(l.free)) + '<small>' + s.t + (l.total ? ' / ' + esc(l.total) + '면' : '') + '</small></div>' +\n        '<div class=\"addr\">' + esc(l.addr || '') + '</div>' +\n        '<div class=\"meter\" aria-hidden=\"true\"><i style=\"width:' + pct + '%;background:' + s.c + '\"></i></div>' +\n        '<div class=\"row\"><button type=\"button\" class=\"star\" data-fav=\"' + esc(l.id) + '\" aria-pressed=\"' + fav + '\" aria-label=\"즐겨찾기\">' + (fav ? '★' : '☆') + '</button>' +\n        '<span>' + fmtDist(l.d) + '</span><a href=\"' + esc(nav) + '\" target=\"_blank\" rel=\"noopener\">길찾기</a></div>' +\n        '</article>';\n    }).join('') : '<p class=\"empty\">조건에 맞는 주차장이 없어요. 반경을 넓혀 보세요.</p>';\n\n    if (map) {\n      layer.clearLayers();\n      rows.slice(0, 400).forEach((l) => {\n        const s = status(l);\n        if (l.free == null) {\n          // 실시간 정보 없는 곳은 작은 회색 점으로 (지도가 덮이지 않게)\n          L.circleMarker([l.lat, l.lon], { radius: 5, color: '#fff', weight: 1, fillColor: '#8a94a8', fillOpacity: 0.9 })\n            .bindPopup('<b>' + esc(l.name) + '</b><br>실시간 정보 없음' + (l.total ? ' · ' + esc(l.total) + '면' : '')).addTo(layer);\n          return;\n        }\n        const icon = L.divIcon({ className: 'pin', iconSize: null, html: '<span style=\"background:' + s.hex + '\">' + (l.free == null ? 'P' : esc(l.free)) + '</span>' });\n        L.marker([l.lat, l.lon], { icon }).bindPopup('<b>' + esc(l.name) + '</b><br>' + s.t + (l.free != null ? ' · 빈자리 ' + esc(l.free) : '') + (l.total ? ' / ' + esc(l.total) + '면' : '')).addTo(layer);\n      });\n    }\n  }\n\n  // 데이터 불러오기\n  async function load() {\n    const r = region();\n    if (state.demo) {\n      state.lots = DEMO.map((l) => Object.assign({}, l, { free: l.free == null ? null : Math.max(0, l.free + Math.round(Math.random() * 6 - 3)) }));\n      state.updated = Date.now();\n      notice('지금은 <b>예시 데이터</b>로 화면만 보여주고 있어요. 실제 주차장 정보가 아닙니다.');\n      render();\n      return;\n    }\n    $('meta').textContent = '불러오는 중…';\n    try {\n      const q = '/api/lots?sido=' + encodeURIComponent(r.sido) + '&sigungu=' + encodeURIComponent(r.sigungu);\n      const res = await fetch(API + q, { cache: 'no-store' });\n      const text = await res.text();\n      let j;\n      try { j = JSON.parse(text); } catch (e) {\n        // Cloudflare 오류 페이지(HTML) 등: 제목과 상태코드만 보여줌\n        const m = text.match(/<title>([^<]*)<\\/title>/i);\n        throw new Error('서버 응답 오류 ' + res.status + (m ? ' (' + m[1].trim() + ')' : ''));\n      }\n      if (!res.ok || j.error) throw new Error(j.error || ('HTTP ' + res.status));\n      state.lots = j.lots || [];\n      state.updated = j.updated || Date.now();\n      state.rtCount = j.realtimeCount;\n      notice(j.warnings && j.warnings.length ? esc(j.warnings.join(' / ')) : '');\n      render();\n    } catch (e) {\n      if (state.lots.length) {\n        // 이전에 받은 정보는 그대로 두고 알림만\n        notice('최신 정보 갱신에 실패해 이전 정보를 보여주고 있어요: ' + esc(e.message));\n        render();\n      } else {\n        notice('주차 정보를 불러오지 못했어요: ' + esc(e.message) + '<br><button type=\"button\" id=\"goDemo\">예시 데이터로 화면 보기</button>', true);\n        $('meta').textContent = '불러오기 실패';\n      }\n    }\n  }\n\n  function locate() {\n    if (!navigator.geolocation) return;\n    navigator.geolocation.getCurrentPosition((p) => {\n      state.me = [p.coords.latitude, p.coords.longitude];\n      if (map) {\n        if (meMarker) meMarker.remove();\n        meMarker = L.marker(state.me, { icon: L.divIcon({ className: '', html: '<div class=\"me\"></div>', iconSize: [18, 18] }) }).addTo(map);\n        map.setView(state.me, 15);\n      }\n      render();\n    }, () => { if (map) map.setView(region().center, 14); }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });\n  }\n\n  // 이벤트\n  $('region').addEventListener('change', (e) => {\n    state.region = e.target.value; store.set('region', state.region);\n    if (map && !state.me) map.setView(region().center, 14);\n    load();\n  });\n  $('refresh').addEventListener('click', () => { locate(); load(); });\n  $('radius').addEventListener('click', (e) => {\n    const b = e.target.closest('[data-r]'); if (!b) return;\n    state.radius = Number(b.dataset.r); store.set('radius', state.radius); drawRadius(); render();\n  });\n  $('liveOnly').addEventListener('click', () => { state.liveOnly = !state.liveOnly; store.set('liveOnly', state.liveOnly); drawToggles(); render(); });\n  $('favOnly').addEventListener('click', () => { state.favOnly = !state.favOnly; drawToggles(); render(); });\n  $('list').addEventListener('click', (e) => {\n    const b = e.target.closest('[data-fav]'); if (!b) return;\n    const id = b.dataset.fav;\n    if (state.favs.has(id)) state.favs.delete(id); else state.favs.add(id);\n    store.set('favs', Array.from(state.favs)); render();\n  });\n  $('notice').addEventListener('click', (e) => { if (e.target.id === 'goDemo') { state.demo = true; load(); } });\n\n  // 화면이 보일 때 60초마다 자동 갱신\n  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);\n\n  drawRadius(); drawToggles(); locate(); load();\n}\n</script>\n</body>\n</html>\n";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    try {
      if (!env.KOTSA_KEY) throw new Error('KOTSA_KEY 환경변수가 설정되지 않았습니다');
      if (url.pathname === '/api/lots') return cors(await lotsCached(url, env, ctx));
      if (url.pathname === '/api/raw') return cors(json(await raw(url, env)));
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

// 인증키: Encoding 키(%가 들어간 키)를 넣어도 동작하도록 한 번 디코딩
function serviceKey(env) {
  const k = String(env.KOTSA_KEY).trim();
  try { return k.includes('%') ? decodeURIComponent(k) : k; } catch (e) { return k; }
}

async function callApi(op, params, env) {
  const q = new URLSearchParams({ serviceKey: serviceKey(env), format: '2', numOfRows: '1000', pageNo: '1', ...params });
  const res = await fetch(BASE + '/' + op + '?' + q.toString());
  const text = (await res.text()).trim();
  if (!text.startsWith('{')) throw new Error(op + ' 응답이 JSON이 아닙니다(인증키·활용승인 확인): ' + text.slice(0, 160));
  const j = JSON.parse(text);
  if (j.resultCode && j.resultCode !== '00' && j.resultCode !== '0') throw new Error(op + ' 오류 ' + j.resultCode + ': ' + (j.resultMsg || ''));
  // 목록은 최상위의 배열(예: PrkRealtimeInfo, PrkSttusInfo)
  let list = j[op.replace(/_v1$/, '')];
  if (!Array.isArray(list)) list = Object.values(j).find(Array.isArray) || [];
  return { list, total: Number(j.totalCount) || list.length };
}

async function fetchAll(op, params, env) {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const { list, total } = await callApi(op, { ...params, pageNo: String(page) }, env);
    out.push(...list);
    if (!list.length || out.length >= total) break;
  }
  return out;
}

// Workers 캐시로 API 호출량 절약
async function cached(key, ttl, ctx, fn) {
  const cache = caches.default;
  const req = new Request('https://cache.parking.local/' + encodeURIComponent(key));
  const hit = await cache.match(req);
  if (hit) return hit.json();
  const data = await fn();
  const res = new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + ttl } });
  ctx.waitUntil(cache.put(req, res));
  return data;
}

const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};
function pick(o, names, re) {
  for (const n of names) if (o[n] !== undefined && o[n] !== null && o[n] !== '') return o[n];
  if (re) { const k = Object.keys(o).find((x) => re.test(x)); if (k) return o[k]; }
  return null;
}

async function lots(url, env, ctx) {
  const sido = (url.searchParams.get('sido') || '44').replace(/\D/g, '');
  const sigungu = (url.searchParams.get('sigungu') || '').split(',').map((s) => s.replace(/\D/g, '')).filter(Boolean);
  const warnings = [];

  // 1) 시설정보(위치·면수): 필요한 항목만 남겨 하루 캐시 (CPU 사용량 절약)
  const groups = sigungu.length ? sigungu : [null];
  const facility = [];
  for (const sg of groups) {
    const p = { sidoCd: sido };
    if (sg) p.sigunguCd = sg;
    facility.push(...await cached('fac2:' + sido + ':' + (sg || 'all'), 86400, ctx, async () => slimFacility(await fetchAll('PrkSttusInfo_v1', p, env))));
  }

  // 2) 실시간(빈자리): 시군구 단위로 60초 캐시, 실패해도 시설정보는 보여줌
  const realtime = [];
  for (const sg of groups) {
    const p = { sidoCd: sido };
    if (sg) p.sigunguCd = sg;
    try {
      realtime.push(...await cached('rt2:' + sido + ':' + (sg || 'all'), 60, ctx, async () => slimRealtime(await fetchAll('PrkRealtimeInfo_v1', p, env))));
    } catch (e) {
      warnings.push('실시간 정보를 가져오지 못해 위치·면수만 표시합니다 (' + e.message + ')');
      break;
    }
  }
  const rtMap = new Map(realtime.map((r) => [r[0], r]));

  // 3) 결합
  const out = [];
  const seen = new Set();
  for (const f of facility) {
    if (seen.has(f.id)) continue;
    seen.add(f.id);
    const rt = rtMap.get(f.id);
    out.push({ id: f.id, name: f.name, addr: f.addr, lat: f.lat, lon: f.lon, total: (rt && rt[1]) ?? f.total, free: rt ? rt[2] : null });
  }
  if (!facility.length) warnings.push('이 지역의 주차장 시설정보가 없습니다');

  return { updated: Date.now(), facilityCount: facility.length, realtimeCount: realtime.length, warnings, lots: out };
}

function slimFacility(list) {
  const out = [];
  for (const f of list) {
    const id = String(f.prk_center_id || '');
    const lat = num(pick(f, ['prk_plce_entrc_la', 'latitude', 'lat'], /_la$/));
    const lon = num(pick(f, ['prk_plce_entrc_lo', 'longitude', 'lon', 'lng'], /_lo$/));
    if (!id || lat === null || lon === null || lat < 33 || lat > 39 || lon < 124 || lon > 132) continue;
    out.push({
      id,
      name: pick(f, ['prk_plce_nm'], /_nm$/) || '이름 없는 주차장',
      addr: pick(f, ['prk_plce_adres'], /adres/) || '',
      lat: Math.round(lat * 1e6) / 1e6,
      lon: Math.round(lon * 1e6) / 1e6,
      total: num(pick(f, ['prk_cmprt_co', 'pkfc_ParkingLots_total'], /cmprt_co$/))
    });
  }
  return out;
}

// [id, 전체면수, 빈자리]
function slimRealtime(list) {
  return list.map((r) => [String(r.prk_center_id), num(r.pkfc_ParkingLots_total), num(r.pkfc_Available_ParkingLots_total)])
    .filter((r) => r[0] && r[2] !== null);
}

// 지역별 최종 결과를 60초 동안 통째로 캐시: 대부분의 요청은 계산 없이 바로 응답
async function lotsCached(url, env, ctx) {
  const key = 'https://cache.parking.local/lots3?' + (url.searchParams.get('sido') || '') + '|' + (url.searchParams.get('sigungu') || '');
  const req = new Request(key);
  const hit = await caches.default.match(req);
  if (hit) return new Response(hit.body, { headers: { 'content-type': 'application/json; charset=utf-8' } });
  const body = JSON.stringify(await lots(url, env, ctx));
  ctx.waitUntil(caches.default.put(req, new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=60' } })));
  return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8' } });
}

async function raw(url, env) {
  const op = url.searchParams.get('op') || 'PrkSttusInfo_v1';
  if (!OPS.includes(op)) throw new Error('op 는 ' + OPS.join(', ') + ' 중 하나');
  const p = { sidoCd: (url.searchParams.get('sido') || '44').replace(/\D/g, ''), numOfRows: '3' };
  const sg = (url.searchParams.get('sigungu') || '').replace(/\D/g, '');
  if (sg) p.sigunguCd = sg;
  const { list, total } = await callApi(op, p, env);
  return { op, totalCount: total, sample: list };
}
