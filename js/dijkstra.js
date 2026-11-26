/* =========================================================
   DIJKSTRA con min-heap. Solo "graba" los pasos si record = true
   ========================================================= */
const Dijkstra = (() => {

  // Cola de prioridad: min-heap binario (claves y valores en arreglos paralelos)
  class MinHeap {
    constructor() { this.k = []; this.v = []; this.topK = 0; this.topV = 0; }
    get size() { return this.k.length; }
    push(key, val) {
      const k = this.k, v = this.v;
      let i = k.length; k.push(key); v.push(val);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (k[p] <= key) break;
        k[i] = k[p]; v[i] = v[p]; i = p;
      }
      k[i] = key; v[i] = val;
    }
    pop() {                       // deja el mínimo en this.topK / this.topV
      const k = this.k, v = this.v;
      this.topK = k[0]; this.topV = v[0];
      const lk = k.pop(), lv = v.pop(), n = k.length;
      if (n) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && k[c + 1] < k[c]) c++;
          if (k[c] >= lk) break;
          k[i] = k[c]; v[i] = v[c]; i = c;
        }
        k[i] = lk; v[i] = lv;
      }
    }
  }

  /* Dijkstra desde src. Se detiene al visitar `need` destinos (parada anticipada).
     record = true guarda cada iteración (solo lo usa el modo académico). */
  function run(g, src, targets, need, record) {
    const t0 = performance.now();
    const dist = new Float64Array(g.n).fill(Infinity);
    const prev = new Int32Array(g.n).fill(-1);
    const prevN = new Int32Array(g.n);
    const done = new Uint8Array(g.n);
    const rank = record ? new Int32Array(g.n) : null;
    const order = [], steps = [];
    let open = 1, relaxCount = 0, improveCount = 0, hit = 0;

    const pq = new MinHeap();
    dist[src] = 0; pq.push(0, src);

    while (pq.size) {
      pq.pop();
      const d = pq.topK, u = pq.topV;
      if (done[u] || d > dist[u]) continue;       // entrada obsoleta
      done[u] = 1; open--;

      const relax = record ? [] : null;
      for (let e = g.off[u]; e < g.off[u + 1]; e++) {
        const v = g.to[e];
        if (done[v]) continue;
        const w = g.w[e], alt = d + w, old = dist[v], imp = alt < old;
        relaxCount++;
        if (record) relax.push([v, w, old, alt, imp ? 1 : 0, g.nm[e]]);
        if (imp) {
          if (old === Infinity) open++;
          dist[v] = alt; prev[v] = u; prevN[v] = g.nm[e];
          pq.push(alt, v); improveCount++;
        }
      }
      if (record) {
        order.push({ u, d, p: prev[u], n: prevN[u] });
        rank[u] = order.length;
        steps.push({ relax, open });
      }
      if (targets && targets.has(u) && ++hit >= need) break;
    }
    return { src, dist, prev, prevN, done, rank, order, steps, relaxCount, improveCount, ms: performance.now() - t0 };
  }

  // Camino origen → destino (índices de nodos)
  function pathTo(r, t) {
    const p = [];
    for (let v = t; v !== -1; v = r.prev[v]) p.push(v);
    return p.reverse();
  }

  /* ---------- Indicaciones paso a paso ---------- */
  const rad = d => d * Math.PI / 180;
  function bearing(g, a, b) {
    const y = Math.sin(rad(g.lng[b] - g.lng[a])) * Math.cos(rad(g.lat[b]));
    const x = Math.cos(rad(g.lat[a])) * Math.sin(rad(g.lat[b])) -
              Math.sin(rad(g.lat[a])) * Math.cos(rad(g.lat[b])) * Math.cos(rad(g.lng[b] - g.lng[a]));
    return Math.atan2(y, x) * 180 / Math.PI;
  }
  const norm = a => { while (a > 180) a -= 360; while (a < -180) a += 360; return a; };

  function directions(g, r, path) {
    if (path.length < 2) return [];
    const groups = [];
    let cur = { name: r.prevN[path[1]], from: 0, to: 1 };
    for (let k = 2; k < path.length; k++) {
      const nm = r.prevN[path[k]];
      if (nm === cur.name) cur.to = k;
      else { groups.push(cur); cur = { name: nm, from: k - 1, to: k }; }
    }
    groups.push(cur);

    return groups.map((gr, i) => {
      const a = path[gr.from], b = path[gr.to];
      let verb = 'Sal por';
      if (i > 0) {
        const diff = norm(bearing(g, path[gr.from], path[gr.from + 1]) - bearing(g, path[gr.from - 1], path[gr.from]));
        verb = Math.abs(diff) < 25 ? 'Continúa por' : diff > 0 ? 'Gira a la derecha por' : 'Gira a la izquierda por';
      }
      return { text: `${verb} ${g.names[gr.name]}`, meters: r.dist[b] - r.dist[a], lat: g.lat[a], lng: g.lng[a] };
    });
  }

  return { run, pathTo, directions };
})();