// Lógica de la página de inventario de cocina ZONA K: decadal, víveres y semielaborados en un solo conteo.
// La página define antes INV (formatos y claves de guardado) y DATA (catálogo de respaldo; cada categoría
// lleva su formato). Cada producto se cuenta en su propia unidad (KG, UND, POR, L, BT…), que viene de la hoja.

const FORMATOS = INV.formatos;   // [{id, nombre, hoja, letra}]
const FMT = {};
FORMATOS.forEach(f => { FMT[f.id] = f; });

// Un mismo producto puede estar en dos formatos (como en el Excel original): la clave incluye el formato.
function itemKey(formato, code, name){ return formato + '|' + String(code) + '|' + String(name); }
function catKey(cat){ return cat.formato + '::' + cat.name; }
function isCounted(it){ return !!it.counted || (Number(it.qty) || 0) > 0; }
function makeItem(formato, src, old){
  return {
    code: String(src.code), name: String(src.name), unidad: String(src.unidad || ''), conv: String(src.conv || ''),
    id: 'c-' + itemKey(formato, src.code, src.name),
    qty: old ? (Number(old.qty) || 0) : 0,
    counted: old ? !!old.counted : false,
    log: old && Array.isArray(old.log) ? old.log.slice() : []
  };
}

// Arma el catálogo con lo ya contado. Lo contado que ya no está en el catálogo se conserva, marcado.
function buildCategories(cfgCats, prev){
  const used = {};
  const next = cfgCats.filter(c => FMT[c.formato]).map(c => ({
    name: String(c.name), formato: c.formato,
    items: (c.items || []).map(src => {
      const k = itemKey(c.formato, src.code, src.name);
      used[k] = true;
      return makeItem(c.formato, src, prev[k] ? prev[k].it : null);
    })
  }));
  let kept = 0;
  Object.keys(prev).forEach(k => {
    const p = prev[k];
    if(used[k] || !isCounted(p.it) || !FMT[p.formato]) return;
    let target = next.find(c => c.formato === p.formato && c.name === p.cat);
    if(!target){ target = { name: p.cat, formato: p.formato, items: [] }; next.push(target); }
    target.items.push({ ...makeItem(p.formato, p.it, p.it), orphan: true });
    kept++;
  });
  return { next, kept };
}
function snapshot(cats){
  const prev = {};
  (cats || []).forEach(c => (c.items || []).forEach(it => {
    prev[itemKey(c.formato, it.code, it.name)] = { it, cat: c.name, formato: c.formato };
  }));
  return prev;
}

// --- Persistencia local (para no perder el conteo al recargar la página) ---
const STORAGE_KEY = INV.claves.estado;
const META_KEY = INV.claves.meta;
const CFG_KEY = INV.claves.config;
const THEME_KEY = 'zonak_cocina_tema_v1';
let storageAvailable = true;
try {
  window.localStorage.setItem('__t__', '1');
  window.localStorage.removeItem('__t__');
} catch(e){ storageAvailable = false; }
function readJSON(key){
  if(!storageAvailable) return null;
  try{ return JSON.parse(window.localStorage.getItem(key) || 'null'); }catch(e){ return null; }
}

function readSavedCounts(){
  const saved = readJSON(STORAGE_KEY);
  if(Array.isArray(saved) && saved.length) return snapshot(saved.filter(c => FMT[c.formato]));
  // Conteos que hayan quedado de cuando cada formato tenía su propia página
  const prev = {};
  FORMATOS.forEach(f => {
    const old = readJSON(`zonak_cocina_${f.id}_estado_v1`);
    if(!Array.isArray(old)) return;
    old.forEach(c => (c.items || []).forEach(it => {
      if(isCounted(it)) prev[itemKey(f.id, it.code, it.name)] = { it, cat: c.name, formato: f.id };
    }));
  });
  return prev;
}
function readCachedConfig(){
  const c = readJSON(CFG_KEY);
  if(!c || !Array.isArray(c.categorias) || !c.categorias.length) return null;
  const ok = FORMATOS.every(f => c.categorias.some(cat => cat.formato === f.id));
  return ok ? c : null;
}

const cachedAtStart = readCachedConfig();
let remotePinRequired = cachedAtStart ? !!cachedAtStart.pin : false;
let categories = buildCategories(cachedAtStart ? cachedAtStart.categorias : DATA, readSavedCounts()).next;

function saveState(){
  if(!storageAvailable) return;
  try{ window.localStorage.setItem(STORAGE_KEY, JSON.stringify(categories)); }catch(e){}
}

const catsEl = document.getElementById('categories');
const summaryEl = document.getElementById('summary');
const fmtProgressEl = document.getElementById('fmtProgress');
const emptyMsg = document.getElementById('emptyMsg');

function parseEntry(val){
  if(val === undefined || val === null) return 0;
  const n = parseFloat(String(val).trim().replace(',', '.'));
  return isNaN(n) ? 0 : n;
}
function round3(n){ return Math.round((n + Number.EPSILON) * 1000) / 1000; }
function fmtNum(n){ return String(round3(n)).replace('.', ','); }
function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function unidadDe(it){ return it.unidad || 'SIN UNIDAD'; }

// --- Datos del conteo: fecha del inventario y responsable ---
let meta = { fecha: '', responsable: '' };
(function(){
  let p = readJSON(META_KEY);
  if(!p) for(const f of FORMATOS){ const o = readJSON(`zonak_cocina_${f.id}_meta_v1`); if(o && o.fecha && o.responsable){ p = o; break; } }
  if(p && typeof p === 'object'){ meta.fecha = p.fecha || ''; meta.responsable = p.responsable || ''; }
})();
function saveMeta(){
  if(!storageAvailable) return;
  try{ window.localStorage.setItem(META_KEY, JSON.stringify(meta)); }catch(e){}
}
function metaIsComplete(){ return !!(meta.fecha && meta.responsable && meta.responsable.trim()); }
function formatFechaDisplay(iso){
  const p = String(iso || '').split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : (iso || '');
}
function hoyISO(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

// --- Filtros: botones de grupo (arriba), estado y búsqueda ---
const groupBarEl = document.getElementById('groupBar');
const searchEl = document.getElementById('search');
let statusFilter = 'all'; // 'all' | 'pend' | 'done'
let groupFilter = '';     // '' = todos · 'F::formato' = un formato completo · 'formato::CATEGORIA'

function groupCountText(cats){
  let n = 0, c = 0;
  cats.forEach(cat => cat.items.forEach(it => { n++; if(isCounted(it)) c++; }));
  return `${c}/${n}`;
}
function refreshGroupBar(){
  const keys = [''];
  let html = `<button type="button" class="gchip all" data-g="">Todos <small>${groupCountText(categories)}</small></button>`;
  FORMATOS.forEach(f => {
    const fcats = categories.filter(c => c.formato === f.id);
    if(!fcats.length) return;
    html += '<span class="gsep" aria-hidden="true"></span>';
    if(fcats.length > 1){
      keys.push('F::' + f.id);
      html += `<button type="button" class="gchip fmt" data-g="F::${esc(f.id)}">${esc(f.nombre)} <small>${groupCountText(fcats)}</small></button>`;
    }
    fcats.forEach(c => {
      keys.push(catKey(c));
      html += `<button type="button" class="gchip${fcats.length > 1 ? '' : ' fmt'}" data-g="${esc(catKey(c))}">${esc(c.name)} <small>${groupCountText([c])}</small></button>`;
    });
  });
  if(!keys.includes(groupFilter)) groupFilter = '';
  groupBarEl.innerHTML = html;
  markGroupBar();
}
function markGroupBar(){
  groupBarEl.querySelectorAll('.gchip').forEach(b => b.classList.toggle('active', b.dataset.g === groupFilter));
}
function refreshGroupCounts(){
  groupBarEl.querySelectorAll('.gchip').forEach(b => {
    const g = b.dataset.g;
    const cats = !g ? categories : categories.filter(c => catMatchesFilter(c, g));
    const sm = b.querySelector('small');
    if(sm) sm.textContent = groupCountText(cats);
  });
}
groupBarEl.addEventListener('click', e => {
  const b = e.target.closest('.gchip');
  if(!b) return;
  groupFilter = b.dataset.g;
  markGroupBar();
  render();
  const first = catsEl.firstElementChild;
  if(first && first.getBoundingClientRect().top < (document.querySelector('.controls').offsetHeight + 12)) scrollBelowControls(first);
});
function catMatchesFilter(cat, cf){
  return !cf || cf === catKey(cat) || cf === 'F::' + cat.formato;
}

function catSubText(cat){
  const n = cat.items.length, c = cat.items.filter(isCounted).length;
  return `<b>${c}</b> / ${n} contados`;
}
function fmtCounts(fid){
  let total = 0, counted = 0;
  categories.forEach(c => { if(c.formato !== fid) return; c.items.forEach(it => { total++; if(isCounted(it)) counted++; }); });
  return { total, counted };
}
function fmtHeadSub(fid){
  const t = fmtCounts(fid);
  return `<b>${t.counted}</b> / ${t.total} contados`;
}

function render(){
  const q = searchEl.value.trim().toLowerCase();
  const cf = groupFilter;
  catsEl.innerHTML = '';
  let anyVisible = false;

  FORMATOS.forEach(f => {
    let headShown = false;
    categories.forEach(cat => {
      if(cat.formato !== f.id || !catMatchesFilter(cat, cf)) return;
      const items = cat.items.filter(it => {
        if(q && !(it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q))) return false;
        if(statusFilter === 'pend' && isCounted(it)) return false;
        if(statusFilter === 'done' && !isCounted(it)) return false;
        return true;
      });
      if(!items.length) return;
      anyVisible = true;

      if(!headShown){
        const head = document.createElement('div');
        head.className = 'formato-head';
        head.id = 'fmt-' + f.id;
        head.innerHTML = `<h2>${esc(f.nombre)}</h2><span class="fh-sub">${fmtHeadSub(f.id)}</span>`;
        catsEl.appendChild(head);
        headShown = true;
      }

      const catDiv = document.createElement('div');
      catDiv.className = 'cat';
      catDiv.dataset.cat = catKey(cat);
      catDiv.innerHTML = `
        <div class="cat-head">
          <div class="cat-title">
            <span class="name">${esc(cat.name)}</span>
            <span class="count">${items.length} ítem${items.length === 1 ? '' : 's'}</span>
          </div>
          <div class="cat-right">
            <div class="cat-sub">${catSubText(cat)}</div>
            <span class="chev">▾</span>
          </div>
        </div>
        <div class="cat-body"></div>`;
      const body = catDiv.querySelector('.cat-body');

      let letraActual = null;
      items.forEach(item => {
        if(f.letra){
          const l = (item.name.normalize('NFD')[0] || '#').toUpperCase();
          if(l !== letraActual){
            const h = document.createElement('div');
            h.className = 'bodega-head';
            h.textContent = l;
            body.appendChild(h);
            letraActual = l;
          }
        }
        const row = document.createElement('div');
        row.className = 'row unit' + (isCounted(item) ? ' has-value' : '');
        row.dataset.id = item.id;
        const u = unidadDe(item);
        row.innerHTML = `
          <div class="row-top">
            <div class="item-id">
              <div class="item-name">${esc(item.name)}</div>
              <div class="item-code">${esc(item.code)}</div>
              ${item.conv ? `<div class="conv-hint">Conversión: ${esc(item.conv)}</div>` : ''}
            </div>
            <span class="unit-badge${item.unidad ? '' : ' missing'}">${esc(u)}</span>${item.orphan ? '<span class="tag-verify" title="Ya no está activo en la hoja; se conserva porque tiene conteo">fuera de la hoja</span>' : ''}
          </div>
          <div class="row-controls">
            <div class="field stepper-field">
              <label>Cantidad (${esc(u)})</label>
              <div class="total-num">${fmtNum(item.qty || 0)}</div>
              <div class="stepper">
                <button type="button" class="step-btn minus" aria-label="Restar">−</button>
                <input type="text" inputmode="decimal" class="entry" placeholder="0" aria-label="Cantidad a sumar o restar de ${esc(item.name)}">
                <button type="button" class="step-btn plus" aria-label="Sumar">+</button>
              </div>
            </div>
            <div class="field zero-field">
              <button type="button" class="btn ghost zero-btn">Sin existencia</button>
            </div>
            <div class="field result-field">
              <label>Estado</label>
              <span class="result">${isCounted(item) ? 'Contado' : 'Sin contar'}</span>
            </div>
          </div>
          <div class="row-log" style="display:none;"></div>`;
        body.appendChild(row);
        updateRowLog(row, item);

        const entry = row.querySelector('.entry');
        const apply = sign => {
          const v = parseEntry(entry.value);
          const delta = v > 0 ? v : 1;
          const before = item.qty || 0;
          item.qty = round3(Math.max(0, before + sign * delta));
          const applied = round3(item.qty - before);
          item.counted = true;
          if(applied){ item.log = item.log || []; item.log.push(applied); }
          entry.value = '';
          refreshRow(row, item, catDiv, cat);
        };
        row.querySelector('.step-btn.plus').addEventListener('click', () => apply(1));
        row.querySelector('.step-btn.minus').addEventListener('click', () => apply(-1));
        entry.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); apply(1); } });
        row.querySelector('.zero-btn').addEventListener('click', () => {
          if(item.qty > 0 && !confirm(`¿Dejar ${item.name} en 0? Se borra lo contado (${fmtNum(item.qty)} ${u}).`)) return;
          item.qty = 0; item.counted = true; item.log = [];
          refreshRow(row, item, catDiv, cat);
        });
      });

      catDiv.querySelector('.cat-head').addEventListener('click', () => catDiv.classList.toggle('collapsed'));
      catsEl.appendChild(catDiv);
    });
  });

  emptyMsg.style.display = anyVisible ? 'none' : 'block';
  updateSummary();
}

function refreshRow(row, item, catDiv, cat){
  row.querySelector('.total-num').textContent = fmtNum(item.qty || 0);
  row.classList.toggle('has-value', isCounted(item));
  row.querySelector('.result').textContent = isCounted(item) ? 'Contado' : 'Sin contar';
  updateRowLog(row, item);
  catDiv.querySelector('.cat-sub').innerHTML = catSubText(cat);
  const fh = document.querySelector(`#fmt-${cat.formato} .fh-sub`);
  if(fh) fh.innerHTML = fmtHeadSub(cat.formato);
  updateSummary();
}

function formatDeltaLog(log){
  let str = '';
  (log || []).forEach((v, i) => {
    const abs = fmtNum(Math.abs(v));
    str += i === 0 ? (v < 0 ? '-' : '') + abs : (v < 0 ? ' - ' : ' + ') + abs;
  });
  return str;
}
function updateRowLog(row, item){
  const el = row.querySelector('.row-log');
  const has = item.log && item.log.length > 0;
  el.style.display = has ? 'block' : 'none';
  el.textContent = has ? 'Conteos: ' + formatDeltaLog(item.log) : '';
}

function totals(){
  let total = 0, counted = 0;
  const units = {};
  categories.forEach(cat => cat.items.forEach(it => {
    total++;
    if(isCounted(it)){
      counted++;
      const u = unidadDe(it);
      units[u] = round3((units[u] || 0) + (it.qty || 0));
    }
  }));
  return { total, counted, units };
}

function updateSummary(){
  const t = totals();
  summaryEl.innerHTML = `
    <div class="cell"><div class="num">${t.total}</div><div class="lbl">Productos</div></div>
    <div class="cell"><div class="num">${t.counted}</div><div class="lbl">Contados</div></div>
    <div class="cell"><div class="num">${t.total - t.counted}</div><div class="lbl">Sin contar</div></div>`;
  fmtProgressEl.innerHTML = FORMATOS.map(f => {
    const c = fmtCounts(f.id);
    const pct = c.total ? Math.round(c.counted / c.total * 100) : 0;
    return `<button type="button" class="fp" data-fmt="${esc(f.id)}" title="Ir a ${esc(f.nombre)}">
      <span class="fp-top"><span class="fp-name">${esc(f.nombre)}</span><span class="fp-num"><b>${c.counted}</b> / ${c.total}</span></span>
      <span class="fp-bar"><i style="width:${pct}%"></i></span></button>`;
  }).join('');
  document.getElementById('fCounted').textContent = t.counted;
  document.getElementById('fTotal').textContent = t.total;
  const us = Object.keys(t.units).sort();
  document.getElementById('fUnits').innerHTML = us.length
    ? us.map(u => `${esc(u)} <b>${fmtNum(t.units[u])}</b>`).join(' · ')
    : 'Aún no hay cantidades';
  refreshGroupCounts();
  saveState();
}

// Lleva un elemento justo debajo de la barra fija de botones
function scrollBelowControls(el){
  const bar = document.querySelector('.controls');
  const y = el.getBoundingClientRect().top + window.scrollY - (bar ? bar.offsetHeight : 0) - 12;
  window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
}

// Tocar el avance de un formato lleva a su sección
fmtProgressEl.addEventListener('click', e => {
  const b = e.target.closest('.fp');
  if(!b) return;
  let head = document.getElementById('fmt-' + b.dataset.fmt);
  if(!head){
    searchEl.value = ''; groupFilter = ''; markGroupBar();
    render();
    head = document.getElementById('fmt-' + b.dataset.fmt);
  }
  if(head) scrollBelowControls(head);
});

searchEl.addEventListener('input', render);
document.querySelectorAll('#statusToggle button').forEach(btn => {
  btn.addEventListener('click', () => {
    statusFilter = btn.dataset.status;
    document.querySelectorAll('#statusToggle button').forEach(b => b.classList.toggle('active', b === btn));
    render();
  });
});
document.getElementById('expandAll').addEventListener('click', () => document.querySelectorAll('.cat').forEach(c => c.classList.remove('collapsed')));
document.getElementById('collapseAll').addEventListener('click', () => document.querySelectorAll('.cat').forEach(c => c.classList.add('collapsed')));

document.getElementById('resetAll').addEventListener('click', () => {
  if(!confirm('¿Poner en cero todo el conteo de cocina (decadal, víveres y semielaborados)? Esta acción no se puede deshacer.')) return;
  categories.forEach(cat => cat.items.forEach(it => { it.qty = 0; it.counted = false; it.log = []; }));
  meta = { fecha: '', responsable: '' };
  saveMeta();
  render();
  renderMetaInfo();
  openMetaModal(true);
});

document.getElementById('reloadConfig').addEventListener('click', () => loadRemoteConfig(true));

// --- Exportar Excel ---
document.getElementById('exportXlsx').addEventListener('click', () => {
  if(!metaIsComplete()){
    alert('Antes de exportar, registra la fecha del inventario y el responsable.');
    openMetaModal(true);
    return;
  }
  if(typeof XLSX === 'undefined'){
    alert('No se pudo cargar la herramienta de Excel. Revisa la conexión a internet y recarga la página.');
    return;
  }
  const rows = [
    ['Inventario', 'Cocina (decadal, víveres y semielaborados)'],
    ['Fecha del inventario', formatFechaDisplay(meta.fecha)],
    ['Responsable', meta.responsable],
    [],
    ['Formato', 'Categoria', 'Codigo', 'Producto', 'Unidad', 'Cantidad', 'Estado', 'Detalle_conteos', 'Conversion']
  ];
  FORMATOS.forEach(f => categories.forEach(cat => {
    if(cat.formato !== f.id) return;
    cat.items.forEach(it => rows.push([f.nombre, cat.name, /^\d+$/.test(it.code) ? Number(it.code) : it.code, it.name, unidadDe(it),
      it.qty || 0, isCounted(it) ? 'CONTADO' : 'SIN CONTAR', formatDeltaLog(it.log), it.conv || '']));
  }));
  const wsMain = XLSX.utils.aoa_to_sheet(rows);
  wsMain['!cols'] = [{wch:15},{wch:18},{wch:10},{wch:44},{wch:11},{wch:11},{wch:12},{wch:24},{wch:30}];

  const t = totals();
  const resumen = [
    ['Inventario', 'Cocina (decadal, víveres y semielaborados)'],
    ['Fecha del inventario', formatFechaDisplay(meta.fecha)],
    ['Responsable', meta.responsable],
    [],
    ['Formato', 'Categoria', 'Productos', 'Contados', 'Sin contar']
  ];
  FORMATOS.forEach(f => {
    categories.forEach(cat => {
      if(cat.formato !== f.id) return;
      const c = cat.items.filter(isCounted).length;
      resumen.push([f.nombre, cat.name, cat.items.length, c, cat.items.length - c]);
    });
    const fc = fmtCounts(f.id);
    resumen.push([f.nombre, 'TOTAL ' + f.nombre.toUpperCase(), fc.total, fc.counted, fc.total - fc.counted]);
  });
  resumen.push(['', 'TOTAL COCINA', t.total, t.counted, t.total - t.counted]);
  resumen.push([]);
  resumen.push(['Unidad', 'Cantidad total']);
  Object.keys(t.units).sort().forEach(u => resumen.push([u, t.units[u]]));
  const wsResumen = XLSX.utils.aoa_to_sheet(resumen);
  wsResumen['!cols'] = [{wch:16},{wch:24},{wch:12},{wch:12},{wch:12}];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, 'Inventario');
  XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');
  const resp = (meta.responsable || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  XLSX.writeFile(wb, `${INV.archivo}_${meta.fecha || hoyISO()}${resp ? '_' + resp : ''}.xlsx`);
});

// --- Tema claro / oscuro ---
const themeToggleEl = document.getElementById('themeToggle');
function setTheme(theme){
  document.body.setAttribute('data-theme', theme);
  themeToggleEl.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.themeBtn === theme));
  if(storageAvailable){ try{ window.localStorage.setItem(THEME_KEY, theme); }catch(e){} }
}
themeToggleEl.querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => setTheme(btn.dataset.themeBtn)));
let savedTheme = 'light';
if(storageAvailable){ try{ const t = window.localStorage.getItem(THEME_KEY); if(t === 'dark' || t === 'light') savedTheme = t; }catch(e){} }
setTheme(savedTheme);

// --- Sincronización con la hoja de Google Drive (Apps Script) ---
const ZK = window.ZK_CONFIG || {};
let API = String(ZK.API_URL || '').trim();
if(!/^https:\/\/script\.google(usercontent)?\.com\//.test(API)) API = '';
const SHEET_URL = /^https:\/\/docs\.google\.com\//.test(String(ZK.SHEET_URL || '')) ? String(ZK.SHEET_URL) : '';
const PIN_KEY = 'zonak_cocina_pin_v1';  // sessionStorage: se olvida al cerrar el navegador
const PENDING_KEY = INV.claves.envio;   // id de un envío que no terminó

const syncEl = document.getElementById('syncStatus');
const syncTextEl = document.getElementById('syncText');
function setSync(state, html){
  syncEl.className = 'sync-status' + (state ? ' ' + state : '');
  syncTextEl.innerHTML = html;
}
function sheetLink(){
  return SHEET_URL ? ` · <a href="${esc(SHEET_URL)}" target="_blank" rel="noopener">Abrir hoja</a>` : '';
}
function fmtHora(iso){
  if(!iso) return '';
  try{ return new Date(iso).toLocaleString('es-CO', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}); }catch(e){ return ''; }
}
function apiGet(params){
  const q = Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
  const ctrl = ('AbortController' in window) ? new AbortController() : null;
  const timer = setTimeout(() => { if(ctrl) ctrl.abort(); }, 25000);
  return fetch(API + (API.indexOf('?') < 0 ? '?' : '&') + q, {method:'GET', redirect:'follow', signal: ctrl ? ctrl.signal : undefined})
    .then(r => { clearTimeout(timer); if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
}
function apiPost(body){
  return fetch(API, {method:'POST', redirect:'follow', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify(body)})
    .then(r => { if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
}

// Reemplaza el catálogo por el de la hoja, conservando lo que ya se contó.
function applyConfig(cfgCats){
  const r = buildCategories(cfgCats, snapshot(categories));
  categories = r.next;
  saveState();
  return r.kept;
}

let configLoading = false;
function loadRemoteConfig(manual){
  if(!API){
    setSync('warn', 'Página aún sin conectar a la hoja de Drive: se usa la lista de productos incluida en la página. El conteo se guarda en este dispositivo y se puede exportar a Excel.' + sheetLink());
    if(manual) alert('La página aún no está conectada a la hoja de Google: falta la URL del Apps Script en config.js.');
    return Promise.resolve();
  }
  if(configLoading) return Promise.resolve();
  configLoading = true;
  const btn = document.getElementById('reloadConfig');
  btn.disabled = true;
  setSync('', 'Leyendo productos de la hoja…');
  // Una lectura por pestaña (Decadal, Viveres, Semielaborados), todas a la vez
  return Promise.all(FORMATOS.map(f => apiGet({action:'config', inventario: f.id}).then(res => {
    if(!res || !res.ok) throw new Error((res && res.error) || 'respuesta inválida');
    if(res.inventario !== f.id) throw new Error('la hoja respondió con otro inventario');
    if(!Array.isArray(res.categorias) || !res.categorias.length) throw new Error(`la pestaña ${f.hoja} está vacía`);
    return res;
  }))).then(list => {
    const cats = [];
    let productos = 0, leido = '';
    remotePinRequired = list.some(r => !!r.pin);
    list.forEach((res, i) => {
      res.categorias.forEach(c => cats.push({ ...c, formato: FORMATOS[i].id }));
      productos += Number(res.productos) || 0;
      if(String(res.leido || '') > leido) leido = String(res.leido);
    });
    const kept = applyConfig(cats);
    try{ window.localStorage.setItem(CFG_KEY, JSON.stringify({ categorias: cats, pin: remotePinRequired, at: leido || new Date().toISOString() })); }catch(e){}
    refreshGroupBar();
    render();
    setSync('ok', `Productos tomados de la hoja: ${productos} · ${fmtHora(leido)}`
      + (kept ? ` · ${kept} producto(s) con conteo ya no están activos en la hoja` : '') + sheetLink());
  }).catch(err => {
    const cached = readCachedConfig();
    const why = err && err.name === 'AbortError' ? 'la hoja tardó demasiado en responder' : (err && err.message || err);
    setSync('err', `No se pudo leer la hoja (${esc(why)}). `
      + (cached ? `Se usa la última lista descargada (${fmtHora(cached.at)}).` : 'Se usa la lista incluida en la página.') + sheetLink());
    if(manual) alert('No se pudo leer la hoja de Drive. Revisa la conexión e intenta de nuevo.');
  }).then(() => { configLoading = false; btn.disabled = false; });
}

// --- Enviar el inventario terminado a la hoja (pestañas Conteos y Envios) ---
// Se envía un bloque por formato (Decadal, Víveres, Semielaborados) con el mismo número de envío
// y una terminación por formato. Si algo falla a mitad, al reintentar lo ya guardado no se repite.
const sendBtn = document.getElementById('sendInv');
let sending = false;
const SUFIJO = { decadal: 'DEC', viveres: 'VIV', semielaborados: 'SEM' };

function buildItemsByFormato(){
  const out = {};
  FORMATOS.forEach(f => { out[f.id] = []; });
  categories.forEach(cat => cat.items.forEach(it => out[cat.formato].push({
    categoria: cat.name, codigo: String(it.code), producto: it.name, unidad: unidadDe(it),
    cantidad: it.qty || 0, contado: isCounted(it), detalle: formatDeltaLog(it.log)
  })));
  return out;
}
function sendId(signature){
  const p = readJSON(PENDING_KEY);
  if(p && p.sig === signature && p.id) return p.id;
  const id = 'COC-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  try{ window.localStorage.setItem(PENDING_KEY, JSON.stringify({ id, sig: signature })); }catch(e){}
  return id;
}

sendBtn.addEventListener('click', () => {
  if(sending) return;
  if(!API){ alert('La página aún no está conectada a la hoja de Google. Mientras tanto usa "Exportar Excel".'); return; }
  if(!metaIsComplete()){
    alert('Antes de enviar, registra la fecha del inventario y el responsable.');
    openMetaModal(true);
    return;
  }
  const t = totals();
  const faltan = t.total - t.counted;
  const porFormato = FORMATOS.map(f => { const c = fmtCounts(f.id); return `${f.nombre}: ${c.counted} de ${c.total}`; }).join('\n');
  const resumen = `${t.counted} de ${t.total} productos contados\n${porFormato}` + (faltan ? `\n\nFaltan ${faltan} por contar: se enviarán como "SIN CONTAR".` : '');
  if(!confirm(`¿Enviar el inventario de cocina del ${formatFechaDisplay(meta.fecha)} (${meta.responsable}) a la hoja de Drive?\n\n${resumen}`)) return;

  const items = buildItemsByFormato();
  const signature = JSON.stringify([meta.fecha, meta.responsable, FORMATOS.map(f => items[f.id].map(i => [i.codigo, i.cantidad, i.contado]))]);
  const id = sendId(signature);
  let pin = '';
  try{ pin = window.sessionStorage.getItem(PIN_KEY) || ''; }catch(e){}
  if(remotePinRequired && !pin){
    const p = prompt('PIN para enviar el inventario:');
    if(p === null) return;
    pin = p.trim();
  }
  doSend({ id, fecha: meta.fecha, responsable: meta.responsable, items }, pin);
});

async function doSend(base, pin){
  sending = true;
  sendBtn.disabled = true;
  const partes = FORMATOS.filter(f => base.items[f.id].length);
  const enviados = [];
  let repetidos = 0, cancelado = false, error = null;
  try{
    let i = 0;
    while(i < partes.length){
      const f = partes[i];
      sendBtn.textContent = `Enviando ${f.nombre}…`;
      const res = await apiPost({
        action: 'enviar', inventario: f.id, id: `${base.id}-${SUFIJO[f.id] || f.id.toUpperCase()}`,
        fecha: base.fecha, responsable: base.responsable, items: base.items[f.id], pin: pin || ''
      });
      if(res && res.ok){ enviados.push(f.nombre); if(res.repetido) repetidos++; i++; continue; }
      if(res && res.pinRequerido){
        remotePinRequired = true;
        try{ window.sessionStorage.removeItem(PIN_KEY); }catch(e){}
        const p = prompt((res.error || 'PIN requerido.') + ' Escribe el PIN para enviar:');
        if(p === null || !p.trim()){ cancelado = true; break; }
        pin = p.trim();
        continue;
      }
      throw new Error((res && res.error) || 'respuesta inválida');
    }
  }catch(err){
    error = err;
  }
  sending = false;
  sendBtn.disabled = false;
  sendBtn.textContent = 'Enviar inventario';

  if(!error && !cancelado){
    try{ if(pin) window.sessionStorage.setItem(PIN_KEY, pin); }catch(e){}
    try{ window.localStorage.removeItem(PENDING_KEY); }catch(e){}
    setSync('ok', `Inventario de cocina enviado a la hoja · ${fmtHora(new Date().toISOString())} · ${esc(base.id)}` + sheetLink());
    alert(repetidos === partes.length ? 'Este conteo ya estaba guardado en la hoja.'
      : 'Inventario de cocina enviado a la hoja de Drive (' + enviados.join(', ') + ').');
    return;
  }
  const faltan = partes.filter(f => !enviados.includes(f.nombre)).map(f => f.nombre).join(', ');
  const hechos = enviados.length ? `Ya se guardó: ${enviados.join(', ')}. ` : '';
  if(cancelado){ alert(`${hechos}Envío cancelado. Falta: ${faltan}.`); return; }
  const sinRed = error instanceof TypeError || (error && error.name === 'TypeError');
  alert((sinRed ? 'Sin conexión: no se pudo terminar el envío. ' : 'No se pudo enviar: ' + (error && error.message || error) + '. ')
    + hechos + `Falta: ${faltan}. El conteo sigue guardado en este dispositivo; vuelve a tocar "Enviar inventario" y lo que ya se guardó no se repite.`);
}

// --- Modal de datos del conteo (fecha / responsable) ---
const metaInfoEl = document.getElementById('metaInfo');
const metaOverlay = document.getElementById('metaOverlay');
const metaFechaEl = document.getElementById('metaFecha');
const metaResponsableEl = document.getElementById('metaResponsable');
const metaErrorEl = document.getElementById('metaError');
const metaCancelEl = document.getElementById('metaCancel');

function renderMetaInfo(){
  if(!metaIsComplete()){ metaInfoEl.innerHTML = ''; return; }
  metaInfoEl.innerHTML = `📅 Fecha: <b>${esc(formatFechaDisplay(meta.fecha))}</b> · 👤 Responsable: <b>${esc(meta.responsable)}</b> <button type="button" class="btn-edit-meta" id="metaEditBtn">✎ Editar</button>`;
  document.getElementById('metaEditBtn').addEventListener('click', () => openMetaModal(false));
}
function openMetaModal(mandatory){
  metaFechaEl.value = meta.fecha || hoyISO();
  metaResponsableEl.value = meta.responsable || '';
  metaErrorEl.style.display = 'none';
  metaCancelEl.style.display = mandatory ? 'none' : '';
  metaOverlay.dataset.mandatory = mandatory ? '1' : '0';
  metaOverlay.style.display = 'flex';
}
function closeMetaModal(){ metaOverlay.style.display = 'none'; }
function metaShowError(msg){ metaErrorEl.textContent = msg; metaErrorEl.style.display = 'block'; }

document.getElementById('metaSubmit').addEventListener('click', () => {
  const fecha = metaFechaEl.value;
  const responsable = metaResponsableEl.value.trim();
  if(!fecha){ metaShowError('Selecciona la fecha del inventario.'); return; }
  if(!responsable){ metaShowError('Escribe el nombre del responsable.'); return; }
  meta.fecha = fecha; meta.responsable = responsable;
  saveMeta(); renderMetaInfo(); closeMetaModal();
});
metaCancelEl.addEventListener('click', () => { if(metaOverlay.dataset.mandatory !== '1') closeMetaModal(); });
metaOverlay.addEventListener('click', e => { if(e.target === metaOverlay && metaOverlay.dataset.mandatory !== '1') closeMetaModal(); });

refreshGroupBar();
render();
loadRemoteConfig(false);
if(metaIsComplete()) renderMetaInfo(); else openMetaModal(true);
