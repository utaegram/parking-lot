// 주차 빈자리 — Cloudflare Worker (중계 서버 + 앱 화면)
// 환경변수 KOTSA_KEY 에 공공데이터포털 인증키(Decoding 키 권장)를 넣으세요.
//   GET /                 → 앱 화면
//   GET /api/lots?sido=44&sigungu=44131,44133 → 시설정보 + 실시간 결합 결과
//   GET /api/raw?op=PrkSttusInfo_v1&sido=44&sigungu=44131 → 원본 응답 3건(필드 확인용)

const BASE = 'https://apis.data.go.kr/B553881/Parking_v1';
const OPS = ['PrkSttusInfo_v1', 'PrkOprInfo_v1', 'PrkRealtimeInfo_v1'];
const HTML = __HTML__;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    try {
      if (!env.KOTSA_KEY) throw new Error('KOTSA_KEY 환경변수가 설정되지 않았습니다');
      if (url.pathname === '/api/lots') return cors(json(await lots(url, env, ctx)));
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

  // 1) 시설정보(위치·면수): 하루 캐시
  const groups = sigungu.length ? sigungu : [null];
  const facility = [];
  for (const sg of groups) {
    const p = { sidoCd: sido };
    if (sg) p.sigunguCd = sg;
    facility.push(...await cached('fac:' + sido + ':' + (sg || 'all'), 86400, ctx, () => fetchAll('PrkSttusInfo_v1', p, env)));
  }

  // 2) 실시간(빈자리): 60초 캐시, 실패해도 시설정보는 보여줌
  let realtime = [];
  try {
    realtime = await cached('rt:' + sido, 60, ctx, () => fetchAll('PrkRealtimeInfo_v1', { sidoCd: sido }, env));
  } catch (e) {
    warnings.push('실시간 정보를 가져오지 못해 위치·면수만 표시합니다 (' + e.message + ')');
  }
  const rtMap = new Map(realtime.map((r) => [String(r.prk_center_id), r]));

  // 3) 결합
  const out = [];
  const seen = new Set();
  for (const f of facility) {
    const id = String(f.prk_center_id || '');
    if (seen.has(id)) continue;
    seen.add(id);
    const lat = num(pick(f, ['prk_plce_entrc_la', 'latitude', 'lat'], /_la$/));
    const lon = num(pick(f, ['prk_plce_entrc_lo', 'longitude', 'lon', 'lng'], /_lo$/));
    if (!id || lat === null || lon === null || lat < 33 || lat > 39 || lon < 124 || lon > 132) continue;
    const rt = rtMap.get(id);
    const total = num(rt && rt.pkfc_ParkingLots_total) ?? num(pick(f, ['prk_cmprt_co', 'pkfc_ParkingLots_total'], /cmprt_co$/));
    const free = rt ? num(rt.pkfc_Available_ParkingLots_total) : null;
    out.push({
      id,
      name: pick(f, ['prk_plce_nm'], /_nm$/) || '이름 없는 주차장',
      addr: pick(f, ['prk_plce_adres'], /adres/) || '',
      lat, lon, total, free
    });
  }
  if (facility.length && !out.length) warnings.push('시설정보에서 좌표 항목을 찾지 못했습니다. /api/raw 로 필드명을 확인하세요');

  return { updated: Date.now(), facilityCount: facility.length, realtimeCount: realtime.length, warnings, lots: out };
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
