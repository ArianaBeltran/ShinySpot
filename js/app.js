/* =========================================================
   APP PRINCIPAL: mapa, ubicación, categorías, rutas, personalización
   ========================================================= */
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt  = m => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
  const mins = m => `${Math.max(1, Math.round(m / CONFIG.walkSpeed))} min a pie`;
  const tick = () => new Promise(r => setTimeout(r, 20));

  /* ---------- Estado ---------- */
  let userLoc = null, userMarker = null, category = null, radius = CONFIG.defaultRadius;
  let curG = null, run = null, src = null, results = [], current = null, token = 0, graphOverlay = null;
  const graphP = new Map(), placesP = new Map();      // promesas en caché por celda

  /* ---------- Personalización (se guarda en el navegador) ---------- */
  const STORE = 'shinyspot-style-v2';
  const defaults = { color: '#1a73e8', weight: 7, mode: 'solid', halo: true, turns: true, graph: false, warm: false, tiles: 'google' };
  const loadStyle = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } };
  const saveStyle = () => { try { localStorage.setItem(STORE, JSON.stringify(style)); } catch (e) {} };
  const style = { ...defaults, ...loadStyle() };
  if (!MAP_STYLES[style.tiles]) style.tiles = 'google';

  /* ---------- Mapa (Leaflet + OpenStreetMap) ---------- */
  const map = L.map('map').setView([CONFIG.center.lat, CONFIG.center.lng], 16);
  const canvasR = L.canvas({ padding: .5 }).addTo(map);   // red de calles (muchas líneas)
  const svgR    = L.svg({ padding: .5 }).addTo(map);      // ruta y pines (permite animación CSS)
  const SV = { renderer: svgR };

  let tileLayer = null;
  function setTiles(key) {
    const s = MAP_STYLES[key] || MAP_STYLES.google;
    if (tileLayer) map.removeLayer(tileLayer);
    tileLayer = L.tileLayer(s.url, { attribution: s.attr, subdomains: s.sub || 'abc', maxZoom: s.max, maxNativeZoom: s.max }).addTo(map);
  }

  const placesLayer = L.layerGroup().addTo(map);
  const routeLayer  = L.layerGroup().addTo(map);
  const turnLayer   = L.layerGroup().addTo(map);

  const userIcon = L.divIcon({ className: 'ss-icon', html: '<div class="user-pin"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
  const pinIcon = n => L.divIcon({ className: 'ss-icon', html: `<div class="pin p${n}"><span>${n}</span></div>`,
    iconSize: [38, 44], iconAnchor: [19, 40], popupAnchor: [0, -36] });

  /* ---------- Mensajes / cargando (aparece solo si tarda > 200 ms) ---------- */
  const setStatus = t => $('#locStatus').textContent = '📍 ' + t;
  let busyTimer = null;
  function showBusy(msg) {
    $('#busyMsg').textContent = msg;
    if (!$('#busy').hidden || busyTimer) return;
    busyTimer = setTimeout(() => { $('#busy').hidden = false; busyTimer = null; }, 200);
  }
  function hideBusy() { clearTimeout(busyTimer); busyTimer = null; $('#busy').hidden = true; }

  /* ---------- Caché por celdas: calles y lugares ---------- */
  const cellOf = loc => ({ la: Math.round(loc.lat / CONFIG.cell) * CONFIG.cell, ln: Math.round(loc.lng / CONFIG.cell) * CONFIG.cell });
  const keyOf  = c => `${c.la.toFixed(3)}|${c.ln.toFixed(3)}|${radius}`;
  function remember(store, key, p) {
    store.set(key, p);
    p.catch(() => store.delete(key));
    while (store.size > 4) store.delete(store.keys().next().value);
    return p;
  }
  function getGraph(loc) {
    const c = cellOf(loc), k = keyOf(c);
    return graphP.get(k) || remember(graphP, k, OSM.loadGraph(c.la, c.ln, radius));
  }
  function getPlaces(loc) {
    const c = cellOf(loc), k = keyOf(c);
    return placesP.get(k) || remember(placesP, k, OSM.loadPlaces(c.la, c.ln, radius));
  }
  // Descarga en segundo plano apenas hay ubicación (así ya está listo al elegir categoría)
  function prefetch() { getGraph(userLoc).catch(() => {}); getPlaces(userLoc).catch(() => {}); }

  /* ---------- Ubicación ---------- */
  function setLocation(loc, msg) {
    userLoc = { lat: loc.lat, lng: loc.lng };
    if (!userMarker) {
      userMarker = L.marker([loc.lat, loc.lng], { icon: userIcon, draggable: true, zIndexOffset: 1000 })
        .addTo(map).bindTooltip('Tú estás aquí', { direction: 'top', offset: [0, -10] });
      userMarker.on('dragend', e => {
        const p = e.target.getLatLng();
        setLocation({ lat: p.lat, lng: p.lng }, 'Ubicación ajustada manualmente.');
      });
    } else userMarker.setLatLng([loc.lat, loc.lng]);
    setStatus(msg);
    if (category) search();
    else { map.setView([loc.lat, loc.lng], 16); prefetch(); }
  }

  function locate(done) {
    const fallback = txt => { setLocation({ ...CONFIG.center }, txt); done && done(); };
    if (!navigator.geolocation) return fallback('Tu navegador no permite geolocalización: usamos Plaza Murillo como ejemplo.');
    if (!window.isSecureContext) return fallback('El GPS solo funciona con https (o localhost). Usamos Plaza Murillo: toca el mapa o busca una dirección.');
    setStatus('Buscando tu ubicación…');
    navigator.geolocation.getCurrentPosition(
      p => { setLocation({ lat: p.coords.latitude, lng: p.coords.longitude }, 'Ubicación detectada ✔'); done && done(); },
      () => fallback('No pudimos acceder a tu ubicación: usamos Plaza Murillo. Toca el mapa para moverte.'),
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 });
  }
  map.on('click', e => setLocation({ lat: e.latlng.lat, lng: e.latlng.lng }, 'Ubicación elegida en el mapa.'));

  /* ---------- Búsqueda: (calles ∥ lugares) → Dijkstra ---------- */
      async function search() {
    if (!userLoc || !category) return;
    const my = ++token;
    const load = () => Promise.all([getGraph(userLoc), getPlaces(userLoc)]);
    try {
      showBusy('Cargando calles y lugares…');
      let g, all;
      try { [g, all] = await load(); }
      catch (e1) {
        console.warn('Primer intento falló:', e1);
        showBusy('El servidor está ocupado, reintentando…');
        await new Promise(r => setTimeout(r, 2500));
        if (my !== token) return;
        [g, all] = await load();
      }
      if (my !== token) return;
      showBusy('Calculando la ruta más corta con Dijkstra…');
      await tick();
      if (my !== token) return;
      compute(g, all);
    } catch (err) {
      console.error(err);
      if (my === token) showMessage(
        'No pudimos descargar los datos de OpenStreetMap (' + (err && err.message ? err.message : 'sin conexión') +
        '). Los servidores públicos a veces están saturados: espera unos segundos y vuelve a tocar la categoría.', true);
    } finally {
      if (my === token) hideBusy();
    }
  }

  function compute(g, all) {
    curG = g;
    const s = OSM.nearest(g, userLoc.lat, userLoc.lng);
    const ofCat = all.filter(p => p.cats.includes(category));
    const inRadius = ofCat.filter(p => OSM.hav(userLoc.lat, userLoc.lng, p.lat, p.lng) <= radius);
    const objs = [];
    for (const p of inRadius) {
      const n = OSM.nearest(g, p.lat, p.lng);
      if (n.d <= 400) objs.push({ ...p, node: n.i, access: n.d });
    }
    console.log(`[ShinySpot] calles: ${g.n} nodos / ${g.m} tramos · lugares descargados: ${all.length} · ` +
                `de la categoría: ${ofCat.length} · en el radio: ${inRadius.length} · enlazados a calles: ${objs.length}`);

    placesLayer.clearLayers(); routeLayer.clearLayers(); turnLayer.clearLayers();
    current = null; $('#dirs').hidden = true; updateInfo(); rebuildGraphOverlay();

    const label = CATEGORIES[category].label.toLowerCase();
    if (!objs.length) {
      results = []; run = null;
      return showMessage(
        `No encontramos ${label} en OpenStreetMap a ${radius} m de aquí ` +
        `(lugares descargados en la zona: ${all.length}; de esta categoría: ${ofCat.length}). ` +
        'Prueba ampliar el radio o mover tu pin a otra zona (por ejemplo Sopocachi, Calacoto o el Prado).');
    }
    const targets = new Set(objs.map(o => o.node));
    const need = Math.min(10, targets.size);
    run = Dijkstra.run(g, s.i, targets, need, false);
    src = { i: s.i, access: s.d, targets, need };

    results = objs.filter(o => run.done[o.node])        // solo nodos con distancia definitiva
      .map(o => ({ ...o, total: s.d + run.dist[o.node] + o.access, straight: OSM.hav(userLoc.lat, userLoc.lng, o.lat, o.lng) }))
      .sort((a, b) => a.total - b.total);

    if (!results.length) return showMessage('Hay lugares, pero ninguno es alcanzable a pie por las calles descargadas. Mueve tu pin a otra calle.');
    drawPlaces(objs);
    renderResults();
    select(results[0], true);
  }

  function showMessage(msg, err) {
    $('#results').innerHTML = `<p class="empty ${err ? 'err' : ''}">${esc(msg)}</p>`;
  }

  function drawPlaces(objs) {
    const top = new Set(results.slice(0, 3).map(r => r.id));
    objs.forEach(o => {
      if (top.has(o.id)) return;
      L.circleMarker([o.lat, o.lng], { ...SV, radius: 5, color: '#7a2e3f', weight: 2, fillColor: '#fbf1dc', fillOpacity: 1 })
        .bindTooltip(esc(o.name)).addTo(placesLayer);
    });
    results.slice(0, 3).forEach((r, i) => {
      L.marker([r.lat, r.lng], { icon: pinIcon(i + 1), zIndexOffset: 500 - i })
        .bindPopup(`<b>${esc(r.name)}</b><br>${esc(r.sub)}<br><small>🛣️ ${fmt(r.total)} · ${mins(r.total)}</small>`)
        .on('click', () => select(r))
        .addTo(placesLayer);
    });
  }

  function renderResults() {
    $('#results').innerHTML = results.slice(0, 3).map((r, i) => `
      <article class="rcard t${i}" data-id="${r.id}">
        <div class="rank">${i + 1}</div>
        <div>
          <h3>${esc(r.name)}</h3>
          <p>${esc(r.sub)}</p>
          <div class="meta">
            <span>🛣️ ${fmt(r.total)}</span>
            <span>🚶 ${mins(r.total)}</span>
            <span class="muted">línea recta ${fmt(r.straight)}</span>
          </div>
        </div>
      </article>`).join('') +
      (results.length < 3 ? `<p class="empty">Solo hay ${results.length} resultado${results.length === 1 ? '' : 's'} en ${radius} m. Prueba ampliar el radio.</p>` : '');
    document.querySelectorAll('.rcard').forEach(c =>
      c.addEventListener('click', () => select(results.find(r => r.id === c.dataset.id))));
  }

  /* ---------- Selección y ruta ---------- */
  function select(r, fit = true) {
    document.querySelectorAll('.rcard').forEach(c => c.classList.toggle('active', c.dataset.id === r.id));
    const path = Dijkstra.pathTo(run, r.node);
    current = { r, path, dirs: Dijkstra.directions(curG, run, path) };
    drawRoute(fit);
    renderDirs();
    updateInfo();
    Academic.load({ g: curG, src: src.i, target: r.node, place: r, targets: src.targets, need: src.need });
  }

  function drawRoute(fit) {
    routeLayer.clearLayers(); turnLayer.clearLayers();
    if (!current) return;
    const g = curG, { r, path, dirs } = current;
    const pts = path.map(i => [g.lat[i], g.lng[i]]);
    const first = [userLoc.lat, userLoc.lng], last = [r.lat, r.lng];
    const dots = style.mode === 'dashed';
    const dash = dots ? '0.1 13' : style.mode === 'animated' ? '12 12' : null;

    // tramos de acceso (tú → calle, calle → local)
    const acc = { ...SV, color: style.color, weight: 3, opacity: .65, dashArray: '3 8' };
    L.polyline([first, pts[0]], acc).addTo(routeLayer);
    L.polyline([pts[pts.length - 1], last], acc).addTo(routeLayer);

    if (style.halo) L.polyline(pts, { ...SV, color: '#ffffff', weight: style.weight + 6, opacity: .95, lineCap: 'round', lineJoin: 'round',
      dashArray: dots ? dash : null }).addTo(routeLayer);
    L.polyline(pts, { ...SV, color: style.color, weight: style.weight, opacity: .97, lineCap: 'round', lineJoin: 'round',
      dashArray: dash, className: style.mode === 'animated' ? 'route-anim' : '' }).addTo(routeLayer);

    if (style.turns) dirs.slice(1).forEach(d =>
      L.circleMarker([d.lat, d.lng], { ...SV, radius: 6, color: style.color, weight: 3, fillColor: '#ffffff', fillOpacity: 1 })
        .bindTooltip(esc(d.text)).addTo(turnLayer));

    if (fit) map.fitBounds(L.latLngBounds([first, last, ...pts]), { padding: [60, 60] });
  }

  function renderDirs() {
    const { r, dirs } = current;
    $('#dirs').hidden = false;
    $('#dirsCount').textContent = dirs.length ? `· ${dirs.length} tramo${dirs.length === 1 ? '' : 's'}` : '';
    $('#dirsList').innerHTML = (dirs.length ? '' : '<li><span>Estás a pocos pasos del lugar.</span></li>') +
      dirs.map(d => `<li data-lat="${d.lat}" data-lng="${d.lng}"><span>${esc(d.text)}</span><em>${fmt(d.meters)}</em></li>`).join('') +
      `<li class="end"><span>Llegas a <b>${esc(r.name)}</b></span></li>`;
    document.querySelectorAll('#dirsList li[data-lat]').forEach(li =>
      li.addEventListener('click', () => {
        map.setView([+li.dataset.lat, +li.dataset.lng], 18);
        $('#map').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }));
  }

  // Tarjeta flotante sobre el mapa con el lugar elegido
  function updateInfo() {
    const el = $('#mapInfo');
    if (!current) { el.hidden = true; return; }
    const r = current.r, i = results.findIndex(x => x.id === r.id);
    el.hidden = false;
    el.innerHTML = `<div class="rank">${i + 1}</div><div><b>${esc(r.name)}</b><br><small>🛣️ ${fmt(r.total)} · 🚶 ${mins(r.total)} · toca para ver indicaciones</small></div>`;
  }
  $('#mapInfo').addEventListener('click', () => {
    const d = $('#dirs'); d.hidden = false; d.open = true;
    d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ---------- Red de calles (grafo) sobre el mapa ---------- */
  function rebuildGraphOverlay() {
    if (graphOverlay) { map.removeLayer(graphOverlay); graphOverlay = null; }
    if (!style.graph || !curG) return;
    const g = curG, segsArr = new Array(g.m);
    for (let k = 0; k < g.m; k++) {
      const a = g.ea[k], b = g.eb[k];
      segsArr[k] = [[g.lat[a], g.lng[a]], [g.lat[b], g.lng[b]]];
    }
    graphOverlay = L.polyline(segsArr, { renderer: canvasR, color: '#7a2e3f', weight: 1.2, opacity: .35, interactive: false }).addTo(map);
  }

  /* ---------- Categorías ---------- */
  function buildCategories() {
    $('#catGrid').innerHTML = Object.entries(CATEGORIES).map(([key, c]) =>
      `<button class="arch tone-${c.tone}" data-key="${key}" type="button">
         <span class="em">${c.emoji}</span><strong>${c.label}</strong><small>${c.blurb}</small>
       </button>`).join('');
    document.querySelectorAll('.arch').forEach(b => b.addEventListener('click', () => pickCategory(b.dataset.key)));
  }

  function pickCategory(key) {
    category = key;
    document.querySelectorAll('.arch').forEach(b => b.classList.toggle('active', b.dataset.key === key));
    $('#catBadge').textContent = `${CATEGORIES[key].emoji} ${CATEGORIES[key].label}`;
    document.getElementById('mapa').scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => map.invalidateSize(), 600);
    if (!userLoc) locate(); else search();
  }

  /* ---------- Panel de personalización ---------- */
  function initStyleUI() {
    $('#mapStyle').innerHTML = Object.entries(MAP_STYLES).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('');
    $('#swatches').innerHTML = ROUTE_COLORS.map(c => `<button type="button" class="sw" data-c="${c.hex}" title="${c.name}" style="--c:${c.hex}"></button>`).join('');
    $('#radiusSel').innerHTML = CONFIG.radii.map(r => `<option value="${r}">Radio ${r} m</option>`).join('');
    $('#radiusSel').value = radius;

    const sync = () => {
      $('#mapStyle').value = style.tiles;
      $('#weight').value = style.weight; $('#weightVal').textContent = style.weight + ' px';
      $('#lineMode').value = style.mode;
      $('#optHalo').checked = style.halo; $('#optTurns').checked = style.turns;
      $('#optGraph').checked = style.graph; $('#optWarm').checked = style.warm;
      document.querySelectorAll('.sw').forEach(s => s.classList.toggle('on', s.dataset.c === style.color));
    };
    const apply = () => {
      document.body.classList.toggle('warm', style.warm);
      sync(); saveStyle(); drawRoute(false);
    };

    $('#styleFab').addEventListener('click', () => $('#stylePop').hidden = !$('#stylePop').hidden);
    $('#mapStyle').addEventListener('change', e => { style.tiles = e.target.value; setTiles(style.tiles); apply(); });
    $('#swatches').addEventListener('click', e => { const b = e.target.closest('.sw'); if (b) { style.color = b.dataset.c; apply(); } });
    $('#weight').addEventListener('input', e => { style.weight = +e.target.value; apply(); });
    $('#lineMode').addEventListener('change', e => { style.mode = e.target.value; apply(); });
    $('#optHalo').addEventListener('change', e => { style.halo = e.target.checked; apply(); });
    $('#optTurns').addEventListener('change', e => { style.turns = e.target.checked; apply(); });
    $('#optWarm').addEventListener('change', e => { style.warm = e.target.checked; apply(); });
    $('#optGraph').addEventListener('change', e => { style.graph = e.target.checked; rebuildGraphOverlay(); apply(); });

    $('#radiusSel').addEventListener('change', e => {
      radius = +e.target.value;
      if (category) search(); else if (userLoc) prefetch();
    });
    apply();
  }

  /* ---------- Buscar dirección (Nominatim / OpenStreetMap) ---------- */
  $('#addrForm').addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('#addrInput').value.trim();
    if (!q) return;
    setStatus(`Buscando “${q}”…`);
    try {
      const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=bo&accept-language=es&q=' +
                  encodeURIComponent(q.includes(',') ? q : q + ', La Paz');
      const j = await (await fetch(url)).json();
      if (!j.length) return setStatus('No encontramos ese lugar. Prueba con otro nombre o toca el mapa.');
      setLocation({ lat: +j[0].lat, lng: +j[0].lon }, 'Ubicación: ' + j[0].display_name.split(',').slice(0, 2).join(','));
    } catch (err) { setStatus('No se pudo buscar la dirección. Toca el mapa para elegirla.'); }
  });

  /* ---------- Botones, menú y modo ---------- */
  const toCats = () => document.getElementById('categorias').scrollIntoView({ behavior: 'smooth' });
  $('#btnStart').addEventListener('click', () => locate(toCats));
  $('#btnDemo').addEventListener('click', () => { setLocation({ ...CONFIG.center }, 'Ubicación de ejemplo: Plaza Murillo, La Paz.'); toCats(); });
  $('#btnLocate').addEventListener('click', () => locate());
  $('#btnLocateNav').addEventListener('click', () => locate());

  $('#menuBtn').addEventListener('click', () => $('.nav').classList.toggle('open'));
  document.querySelectorAll('.nav nav a').forEach(a => a.addEventListener('click', () => $('.nav').classList.remove('open')));

  $('#modeToggle').addEventListener('change', e => {
    const on = e.target.checked;
    document.body.classList.toggle('academic', on);
    $('#modeLabel').textContent = on ? 'Modo académico' : 'Modo usuario';
    setTimeout(() => { map.invalidateSize(); Academic.refresh(); }, 150);
  });

  /* ---------- Inicio ---------- */
  buildCategories();
  initStyleUI();
  setTiles(style.tiles);
})();