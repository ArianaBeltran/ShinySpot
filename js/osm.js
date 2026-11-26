/* =========================================================
   OPENSTREETMAP: calles + lugares → grafo (rápido, con caché)
   ========================================================= */
const OSM = (() => {
  const rad = d => d * Math.PI / 180;
  const KEYS = ['amenity', 'shop', 'office'];
  const V = 'v4';

  function hav(lat1, lng1, lat2, lng2) {
    const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  }

  /* ---------- Caché persistente (IndexedDB) ---------- */
  const DB = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open('shinyspot', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const ttl = CONFIG.cacheDays * 864e5;
    async function get(key) {
      try {
        const db = await open();
        return await new Promise(res => {
          const q = db.transaction('kv').objectStore('kv').get(key);
          q.onsuccess = () => { const v = q.result; res(v && Date.now() - v.t < ttl ? v.d : null); };
          q.onerror = () => res(null);
        });
      } catch (e) { return null; }
    }
    async function set(key, d) {
      try { const db = await open(); db.transaction('kv', 'readwrite').objectStore('kv').put({ t: Date.now(), d }, key); }
      catch (e) { /* sin caché: no pasa nada */ }
    }
    return { get, set };
  })();

  /* ---------- Overpass: servidores en carrera, con memoria de salud ---------- */
  const cooldown = {};
  let lastGood = null;
  try { lastGood = localStorage.getItem('shinyspot-server'); } catch (e) {}

  function orderedServers() {
    const now = Date.now();
    let list = CONFIG.overpass.filter(u => !(cooldown[u] > now));
    if (!list.length) list = CONFIG.overpass.slice();
    if (lastGood && list.includes(lastGood)) list = [lastGood, ...list.filter(u => u !== lastGood)];
    return list;
  }

  function overpass(query) {
    const urls = orderedServers();
    return new Promise((resolve, reject) => {
      let next = 0, failed = 0, settled = false, hedge = null, lastErr = null;
      const ctrls = [];
      const finish = (fn, val) => {
        if (settled) return;
        settled = true; clearTimeout(hedge); ctrls.forEach(c => c.abort()); fn(val);
      };
      const fail = (url, err, wait) => {
        cooldown[url] = Date.now() + wait;
        lastErr = err;
        if (++failed >= urls.length) finish(reject, lastErr); else startNext();
      };
      const launch = url => {
        const ctrl = new AbortController(); ctrls.push(ctrl);
        let timedOut = false;
        const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, CONFIG.timeoutMs);
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(query),
          signal: ctrl.signal
        })
          .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(j => {
            clearTimeout(timer);
            if (!j || !Array.isArray(j.elements)) throw new Error('Respuesta inválida');
            if (j.remark && /timed out|runtime error|out of memory/i.test(j.remark)) throw new Error(j.remark);
            lastGood = url;
            try { localStorage.setItem('shinyspot-server', url); } catch (e) {}
            finish(resolve, j);
          })
          .catch(err => {
            clearTimeout(timer);
            if (settled) return;
            if (timedOut) fail(url, new Error('el servidor tardó demasiado'), 15000);
            else fail(url, err, 60000);
          });
      };
      const startNext = () => {
        clearTimeout(hedge);
        if (settled || next >= urls.length) return;
        launch(urls[next++]);
        if (next < urls.length) hedge = setTimeout(startNext, CONFIG.hedgeMs);
      };
      startNext();
    });
  }
  

  function overpass(query) {
    const urls = orderedServers();
    return new Promise((resolve, reject) => {
      let next = 0, failed = 0, settled = false, hedge = null, lastErr = null;
      const ctrls = [];
      const finish = (fn, val) => {
        if (settled) return;
        settled = true; clearTimeout(hedge); ctrls.forEach(c => c.abort()); fn(val);
      };
      const fail = (url, err) => {
        cooldown[url] = Date.now() + 90000;          // este servidor descansa 90 s
        lastErr = err;
        if (++failed >= urls.length) finish(reject, lastErr); else startNext();
      };
      const launch = url => {
        const ctrl = new AbortController(); ctrls.push(ctrl);
        const timer = setTimeout(() => ctrl.abort(), CONFIG.timeoutMs);
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(query),
          signal: ctrl.signal
        })
          .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(j => {
            clearTimeout(timer);
            if (!j || !Array.isArray(j.elements)) throw new Error('Respuesta inválida');
            if (j.remark && /timed out|runtime error|out of memory/i.test(j.remark)) throw new Error(j.remark);
            lastGood = url;
            try { localStorage.setItem('shinyspot-server', url); } catch (e) {}
            finish(resolve, j);
          })
          .catch(err => {
            clearTimeout(timer);
            if (!settled) fail(url, err.name === 'AbortError' ? new Error('el servidor tardó demasiado') : err);
          });
      };
      const startNext = () => {
        clearTimeout(hedge);
        if (settled || next >= urls.length) return;
        launch(urls[next++]);
        if (next < urls.length) hedge = setTimeout(startNext, CONFIG.hedgeMs);
      };
      startNext();
    });
  }

  function bbox(lat, lng, R) {
    const dLat = R / 111320, dLng = R / (111320 * Math.cos(rad(lat)));
    return [lat - dLat, lng - dLng, lat + dLat, lng + dLng].map(v => v.toFixed(5)).join(',');
  }

  /* ---------- Consultas ---------- */
    function streetQuery(lat, lng, R) {
    // Solo calles transitables (sin escalinatas ni senderos): grafo ~60 % más liviano
    return '[out:json][timeout:25][maxsize:67108864];' +
      'way["highway"~"^(primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|primary_link|secondary_link|tertiary_link)$"]' +
      `["access"!~"^(private|no)$"](${bbox(lat, lng, R)});out geom qt;`;
  }

  // UNA sola consulta con todas las categorías → cambiar de categoría es instantáneo
  function placesQuery(lat, lng, R) {
    const vals = { amenity: new Set(), shop: new Set(), office: new Set() };
    Object.values(CATEGORIES).forEach(c => KEYS.forEach(k => (c[k] || []).forEach(v => vals[k].add(v))));
    const bb = bbox(lat, lng, R);
    const body = KEYS.filter(k => vals[k].size)
      .map(k => `nwr["${k}"~"^(${[...vals[k]].join('|')})$"]["name"](${bb});`).join('');
    return `[out:json][timeout:25];(${body});out center tags;`;
  }

  function parsePlaces(json) {
    const seen = new Set(), out = [];
    for (const e of json.elements) {
      const t = e.tags || {};
      if (!t.name) continue;
      const la = e.lat ?? (e.center && e.center.lat), ln = e.lon ?? (e.center && e.center.lon);
      if (la == null || ln == null) continue;
      const cats = Object.keys(CATEGORIES).filter(c => KEYS.some(k => t[k] && (CATEGORIES[c][k] || []).includes(t[k])));
      if (!cats.length) continue;
      const key = t.name.toLowerCase() + '|' + la.toFixed(4) + '|' + ln.toFixed(4);
      if (seen.has(key)) continue;
      seen.add(key);
      const street = t['addr:street'] ? t['addr:street'] + (t['addr:housenumber'] ? ' ' + t['addr:housenumber'] : '') : '';
      const cuisine = t.cuisine ? t.cuisine.replace(/_/g, ' ').replace(/;/g, ', ') : '';
      const hours = t.opening_hours ? '🕒 ' + t.opening_hours.slice(0, 38) : '';
      out.push({
        id: e.type[0] + e.id, name: t.name, lat: la, lng: ln, cats,
        sub: [street, cuisine, hours].filter(Boolean).join(' · ') || 'Registrado en OpenStreetMap'
      });
    }
    return out;
  }

  /* ---------- Grafo (formato CSR, arreglos tipados) ---------- */
  function buildGraph(json) {
    const names = ['Calle sin nombre'], nameIdx = new Map([[names[0], 0]]);
    const fallback = { steps: 'Escalinata', footway: 'Pasaje peatonal', path: 'Sendero', pedestrian: 'Calle peatonal', cycleway: 'Ciclovía', track: 'Camino' };
    const idMap = new Map(), lat = [], lng = [];
    const ea = [], eb = [], ew = [], en = [];

    const get = (key, p) => {
      let i = idMap.get(key);
      if (i === undefined) { i = lat.length; idMap.set(key, i); lat.push(p.lat); lng.push(p.lon); }
      return i;
    };

    for (const e of json.elements) {
      if (e.type !== 'way' || !e.geometry) continue;
      const t = e.tags || {}, geo = e.geometry, ids = e.nodes;
      const nm = t.name || fallback[t.highway] || names[0];
      let ni = nameIdx.get(nm);
      if (ni === undefined) { ni = names.length; names.push(nm); nameIdx.set(nm, ni); }
      let prev = -1;
      for (let k = 0; k < geo.length; k++) {
        const p = geo[k];
        if (!p) { prev = -1; continue; }
        const cur = get(ids && ids[k] ? ids[k] : p.lat + ',' + p.lon, p);
        if (prev >= 0 && prev !== cur) {
          ea.push(prev); eb.push(cur); en.push(ni);
          ew.push(hav(lat[prev], lng[prev], lat[cur], lng[cur]));
        }
        prev = cur;
      }
    }
    if (!lat.length || !ea.length) throw new Error('No se recibieron calles de OpenStreetMap para esta zona');

    // Componente conexa más grande (unión-búsqueda)
    const N = lat.length, par = new Int32Array(N);
    for (let i = 0; i < N; i++) par[i] = i;
    const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    for (let k = 0; k < ea.length; k++) { const ra = find(ea[k]), rb = find(eb[k]); if (ra !== rb) par[ra] = rb; }
    const size = new Int32Array(N);
    for (let i = 0; i < N; i++) size[find(i)]++;
    let best = 0;
    for (let i = 1; i < N; i++) if (size[i] > size[best]) best = i;

    const remap = new Int32Array(N).fill(-1);
    let n = 0; const L = [], G = [];
    for (let i = 0; i < N; i++) if (find(i) === best) { remap[i] = n++; L.push(lat[i]); G.push(lng[i]); }

    const A = [], B = [], W = [], NM = [];
    for (let k = 0; k < ea.length; k++) {
      if (remap[ea[k]] < 0) continue;
      A.push(remap[ea[k]]); B.push(remap[eb[k]]); W.push(ew[k]); NM.push(en[k]);
    }
    const m = A.length, off = new Int32Array(n + 1);
    for (let k = 0; k < m; k++) { off[A[k] + 1]++; off[B[k] + 1]++; }
    for (let i = 0; i < n; i++) off[i + 1] += off[i];
    const pos = off.slice(0, n);
    const to = new Int32Array(2 * m), w = new Float64Array(2 * m), nm = new Int32Array(2 * m);
    for (let k = 0; k < m; k++) {
      let p = pos[A[k]]++; to[p] = B[k]; w[p] = W[k]; nm[p] = NM[k];
      p = pos[B[k]]++;     to[p] = A[k]; w[p] = W[k]; nm[p] = NM[k];
    }
    return { n, m, lat: Float64Array.from(L), lng: Float64Array.from(G), off, to, w, nm, names,
             ea: Int32Array.from(A), eb: Int32Array.from(B) };
  }

  /* ---------- API pública (con caché por celda) ---------- */
  async function loadGraph(lat, lng, R) {
    const key = `${V}|g|${lat.toFixed(3)}|${lng.toFixed(3)}|${R}`;
    const hit = await DB.get(key);
    if (hit && hit.n > 50) return hit;
    const json = await overpass(streetQuery(lat, lng, R + CONFIG.margin));
    const g = buildGraph(json);              // lanza error si no hay calles
    DB.set(key, g);
    return g;
  }

  async function loadPlaces(lat, lng, R) {
    const key = `${V}|p|${lat.toFixed(3)}|${lng.toFixed(3)}|${R}`;
    const hit = await DB.get(key);
    if (hit && hit.length) return hit;
    const json = await overpass(placesQuery(lat, lng, R + CONFIG.margin));
    const all = parsePlaces(json);
    if (all.length) DB.set(key, all);        // nunca guardamos resultados vacíos
    return all;
  }

  // Nodo del grafo más cercano a un punto
  function nearest(g, lat, lng) {
    const c = Math.cos(rad(lat));
    let best = -1, bd = Infinity;
    for (let i = 0; i < g.n; i++) {
      const dx = (g.lng[i] - lng) * c, dy = g.lat[i] - lat, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return { i: best, d: hav(lat, lng, g.lat[best], g.lng[best]) };
  }

  return { hav, loadGraph, loadPlaces, nearest };
})();