/* =========================================================
   MODO ACADÉMICO: repite Dijkstra "grabando" cada iteración
   y la reproduce paso a paso sobre las calles reales.
   Solo se calcula cuando el modo académico está activado.
   ========================================================= */
const Academic = (() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let map2 = null, treeLayer, curLayer, finalLayer, baseLayer;
  let pending = null, dirty = false, ctx = null, idx = 0, drawn = 0, segs = [], timer = null, maxD = 1;

  const isOn = () => document.body.classList.contains('academic');

  // Gradiente de color según la distancia al origen
  const STOPS = [[127, 174, 139], [230, 168, 23], [226, 112, 95], [122, 46, 63]];
  function colorAt(t) {
    t = Math.max(0, Math.min(1, t)) * (STOPS.length - 1);
    const i = Math.min(STOPS.length - 2, Math.floor(t)), f = t - i, a = STOPS[i], b = STOPS[i + 1];
    return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(',')})`;
  }

  function ensureMap() {
    if (map2) return;
    map2 = L.map('map2', { preferCanvas: true }).setView([CONFIG.center.lat, CONFIG.center.lng], 16);
    const s = MAP_STYLES.osm;
    L.tileLayer(s.url, { attribution: s.attr, subdomains: s.sub || 'abc', maxZoom: s.max }).addTo(map2);
    treeLayer = L.layerGroup().addTo(map2);
    finalLayer = L.layerGroup().addTo(map2);
    curLayer = L.layerGroup().addTo(map2);
    baseLayer = L.layerGroup().addTo(map2);
  }

  // Dibuja el tramo prev[u] → u del paso k (rama del árbol de caminos mínimos)
  function addSeg(k) {
    const { g, run } = ctx, o = run.order[k];
    let seg = null;
    if (o.p >= 0) {
      seg = L.polyline([[g.lat[o.p], g.lng[o.p]], [g.lat[o.u], g.lng[o.u]]],
        { color: colorAt(o.d / maxD), weight: 4, opacity: .95, interactive: false });
      treeLayer.addLayer(seg);
    }
    segs.push(seg);
  }

  function render() {
    const { g, run, path } = ctx, S = run.order.length;

    // El árbol crece o se encoge según el paso
    while (drawn < idx) { addSeg(drawn); drawn++; }
    while (drawn > idx) { const s = segs.pop(); if (s) treeLayer.removeLayer(s); drawn--; }

    curLayer.clearLayers(); finalLayer.clearLayers();
    let msg;
    if (idx === 0) {
      msg = '<b>Inicialización:</b> dist[origen] = 0 y todos los demás nodos = ∞. La cola solo contiene el origen (tu posición sobre la red de calles).';
    } else {
      const o = run.order[idx - 1], st = run.steps[idx - 1];
      L.circleMarker([g.lat[o.u], g.lng[o.u]], { radius: 9, color: '#fff', weight: 3, fillColor: '#e2705f', fillOpacity: 1 }).addTo(curLayer);
      st.relax.forEach(r => L.circleMarker([g.lat[r[0]], g.lng[r[0]]],
        { radius: 5, color: '#fff', weight: 2, fillColor: r[4] ? '#e6a817' : '#cfc7c2', fillOpacity: 1 }).addTo(curLayer));
      msg = `<b>Paso ${idx}:</b> se extrae el nodo con menor distancia acumulada (<b>${Math.round(o.d)} m</b>) y se marca como visitado. Se relajan sus vecinos:`;
      if (st.relax.length) {
        msg += '<ul>' + st.relax.slice(0, 6).map((r, i) => r[4]
          ? `<li class="ok">vecino ${i + 1} (${esc(g.names[r[5]])}): ${Math.round(o.d)} + ${Math.round(r[1])} = <b>${Math.round(r[3])}</b> &lt; ${isFinite(r[2]) ? Math.round(r[2]) : '∞'} → actualiza ✔</li>`
          : `<li class="no">vecino ${i + 1} (${esc(g.names[r[5]])}): ${Math.round(o.d)} + ${Math.round(r[1])} = ${Math.round(r[3])} ≥ ${Math.round(r[2])} → sin cambio</li>`).join('') +
          (st.relax.length > 6 ? `<li class="no">… y ${st.relax.length - 6} más</li>` : '') + '</ul>';
      } else msg += '<br><em>No quedan vecinos por relajar.</em>';
    }
    if (idx === S) {
      const pts = path.map(i => [g.lat[i], g.lng[i]]);
      L.polyline(pts, { color: '#fffaf0', weight: 11, opacity: .95, lineCap: 'round' }).addTo(finalLayer);
      L.polyline(pts, { color: '#1a73e8', weight: 6, opacity: 1, lineCap: 'round' }).addTo(finalLayer);
      msg += `<br><br>🏁 <b>Camino mínimo encontrado:</b> ${path.length} nodos · <b>${Math.round(run.dist[ctx.target])} m</b> por las calles.`;
    }
    $('stepMsg').innerHTML = msg;

    const open = idx === 0 ? 1 : run.steps[idx - 1].open;
    $('frontier').innerHTML = `En cola: <b>${open}</b> nodo${open === 1 ? '' : 's'}` +
      (idx < S ? ` · próximo en salir: <b>${Math.round(run.order[idx].d)} m</b>` : ' · ejecución terminada');

    let rows = '';
    for (let k = idx - 1; k >= Math.max(0, idx - 8); k--) {
      const o = run.order[k];
      rows += `<tr class="${k === idx - 1 ? 'cur' : ''}"><td>${k + 1}</td>
        <td>${o.p < 0 ? 'Origen (tú)' : esc(g.names[o.n])}</td><td>${Math.round(o.d)} m</td>
        <td>${o.p < 0 ? '—' : '#' + run.rank[o.p]}</td></tr>`;
    }
    $('lastBody').innerHTML = rows || '<tr><td colspan="4" class="muted">Aún no se visita ningún nodo</td></tr>';

    $('stepCount').textContent = `Paso ${idx} / ${S}`;
    $('slider').value = idx;
  }

  function renderStats() {
    const { g, run, place, path } = ctx;
    const items = [
      [g.n.toLocaleString('es'), 'Vértices del grafo (V)'],
      [g.m.toLocaleString('es'), 'Aristas (E)'],
      [run.order.length.toLocaleString('es'), 'Nodos visitados'],
      [run.relaxCount.toLocaleString('es'), 'Relajaciones'],
      [run.improveCount.toLocaleString('es'), 'Mejoras de distancia'],
      [run.ms.toFixed(1) + ' ms', 'Tiempo (con grabación)'],
      [path.length, 'Nodos en la ruta'],
      [Math.round(place.total) + ' m', 'Ruta total (con accesos)'],
      [Math.round(place.straight) + ' m', 'Línea recta'],
      [(place.total / Math.max(place.straight, 1)).toFixed(2) + '×', 'Ruta / línea recta']
    ];
    $('stats').innerHTML = items.map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  }

  function fit() {
    const { g, run } = ctx;
    let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
    run.order.forEach(o => {
      const la = g.lat[o.u], ln = g.lng[o.u];
      if (la < minLat) minLat = la; if (la > maxLat) maxLat = la;
      if (ln < minLng) minLng = ln; if (ln > maxLng) maxLng = ln;
    });
    map2.fitBounds([[minLat, minLng], [maxLat, maxLng]], { padding: [20, 20] });
  }

  function stop() { clearInterval(timer); timer = null; $('btnPlay').textContent = '▶ Reproducir'; }
  function play() {
    if (timer) return stop();
    const S = ctx.run.order.length;
    if (idx >= S) idx = 0;
    $('btnPlay').textContent = '⏸ Pausar';
    timer = setInterval(() => {
      idx = Math.min(S, idx + (+$('speed').value));
      render();
      if (idx >= S) stop();
    }, 90);
  }

  // Ejecuta Dijkstra en modo "grabación" y prepara la visualización
  function prepare() {
    if (!pending || !dirty) return;
    dirty = false;
    const d = pending;
    const run = Dijkstra.run(d.g, d.src, d.targets, d.need, true);
    const path = Dijkstra.pathTo(run, d.target);
    ctx = { ...d, run, path };
    const S = run.order.length;
    maxD = Math.max(1, run.order[S - 1].d);

    $('aEmpty').hidden = true; $('aBody').hidden = false;
    ensureMap();
    map2.invalidateSize();
    treeLayer.clearLayers(); baseLayer.clearLayers(); segs = []; drawn = 0; idx = 0;

    const { g } = ctx;
    L.circleMarker([g.lat[d.src], g.lng[d.src]], { radius: 9, color: '#fff', weight: 3, fillColor: '#2f6b45', fillOpacity: 1 })
      .bindTooltip('Origen (tú)').addTo(baseLayer);
    L.circleMarker([g.lat[d.target], g.lng[d.target]], { radius: 9, color: '#fff', weight: 3, fillColor: '#ea4335', fillOpacity: 1 })
      .bindTooltip(esc(d.place.name)).addTo(baseLayer);

    $('aTitle').textContent = `Destino: ${d.place.name} · ${Math.round(d.place.total)} m por las calles`;
    $('slider').max = S;
    renderStats();
    render();
    fit();
  }

  // La app llama a load() cada vez que eliges un lugar (es barato: solo guarda los datos)
  function load(data) {
    stop();
    pending = data; dirty = true;
    if (isOn()) prepare();
  }

  // Se llama al activar el modo académico o al cambiar el tamaño de la pantalla
  function refresh() {
    if (!isOn()) return;
    prepare();
    if (map2) map2.invalidateSize();
  }

  const go = fn => () => { if (!ctx) return; stop(); fn(); render(); };
  $('btnReset').onclick = go(() => idx = 0);
  $('btnPrev').onclick  = go(() => idx = Math.max(0, idx - 1));
  $('btnNext').onclick  = go(() => idx = Math.min(ctx.run.order.length, idx + 1));
  $('btnEnd').onclick   = go(() => idx = ctx.run.order.length);
  $('btnPlay').onclick  = () => ctx && play();
  $('slider').oninput   = e => { if (!ctx) return; stop(); idx = +e.target.value; render(); };

  return { load, refresh };
})();