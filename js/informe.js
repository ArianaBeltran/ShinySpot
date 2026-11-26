/* =========================================================
   INFORME: pestañas, navegación e impresión
   ========================================================= */
(() => {
  const tabs = [...document.querySelectorAll('.tab')];
  const panels = [...document.querySelectorAll('.tab-panel')];
  let cur = 0;

  function show(i, scroll) {
    cur = Math.max(0, Math.min(tabs.length - 1, i));
    tabs.forEach((t, k) => {
      t.classList.toggle('on', k === cur);
      t.setAttribute('aria-selected', k === cur);
    });
    panels.forEach((p, k) => p.hidden = k !== cur);
    document.getElementById('tabPrev').disabled = cur === 0;
    document.getElementById('tabNext').disabled = cur === tabs.length - 1;
    if (scroll) document.getElementById('informe').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  tabs.forEach((t, k) => t.addEventListener('click', () => show(k)));
  document.getElementById('tabPrev').addEventListener('click', () => show(cur - 1, true));
  document.getElementById('tabNext').addEventListener('click', () => show(cur + 1, true));
  document.getElementById('tabPrint').addEventListener('click', () => window.print());
  show(0);
})();