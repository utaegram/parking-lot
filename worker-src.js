// 공항주차 — Cloudflare Worker (중계 서버 + 앱 화면 + PWA 리소스)
// 데이터: 한국공항공사_전국공항 실시간 주차정보 (공공데이터포털)
// 환경변수 KOTSA_KEY(또는 DATA_KEY)에 공공데이터포털 인증키를 Secret으로 넣으세요.
//   GET /              → 앱 화면
//   GET /manifest.json → PWA 매니페스트
//   GET /sw.js         → PWA 서비스 워커
//   GET /icon-192.png  → 앱 아이콘 192px
//   GET /icon-512.png  → 앱 아이콘 512px
//   GET /api/airports  → 전국 공항 주차장 실시간 현황(정리된 형태)
//   GET /api/raw       → 공항공사 원본 응답(확인용)

const ENDPOINT = 'https://apis.data.go.kr/B551178/parking-realtime-status/info';
const HTML = __HTML__;
const ICON_B64 = { 192: '__ICON_192__', 512: '__ICON_512__' };

const MANIFEST = JSON.stringify({
  name: '공항주차',
  short_name: '공항주차',
  description: '전국 공항 주차장 실시간 빈자리',
  lang: 'ko',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#ffffff',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  ]
});

// 서비스 워커: /api/ 는 캐시하지 않고 네트워크 직통, 정적 리소스는 network-first(네트워크 실패 시 캐시)
const SW = `const CACHE = 'airport-parking-v2';
const SHELL = ['/', '/manifest.json', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('/')))
  );
});
`;

const iconCache = {};
function iconBytes(size) {
  if (!iconCache[size]) {
    const bin = atob(ICON_B64[size]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    iconCache[size] = bytes;
  }
  return iconCache[size];
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (url.pathname === '/' || url.pathname === '/index.html') {
        return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      if (url.pathname === '/manifest.json') {
        return new Response(MANIFEST, { headers: { 'content-type': 'application/manifest+json; charset=utf-8' } });
      }
      if (url.pathname === '/sw.js') {
        return new Response(SW, { headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-cache' } });
      }
      if (url.pathname === '/icon-192.png' || url.pathname === '/icon-512.png') {
        const size = url.pathname === '/icon-192.png' ? 192 : 512;
        return new Response(iconBytes(size), {
          headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' }
        });
      }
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
