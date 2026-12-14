// Lógica común de las páginas de inventario de cocina ZONA K (decadal, víveres y semielaborados).
// Cada página define antes INV (qué inventario es) y DATA (catálogo de respaldo).
// Cada producto se cuenta en su propia unidad (KG, UND, POR, L, BT…), que viene de la hoja.

function itemKey(code, name){ return String(code) + '|' + String(name); }

let categories = DATA.map(cat => ({
  name: cat.name,
  items: cat.items.map(it => ({
    code: String(it.code), name: it.name, unidad: it.unidad || '', conv: it.conv || '',
    id: 'c-' + itemKey(it.code, it.name),
    qty: 0, counted: false, log: []
  }))
}));

// --- Persistencia local (para no perder el conteo al recargar la página) ---
const STORAGE_KEY = INV.claves.estado;
const THEME_KEY = 'zonak_cocina_tema_v1';
let storageAvailable = true;
try {
  window.localStorage.setItem('__t__', '1');
  window.localStorage.removeItem('__t__');
} catch(e){ storageAvailable = false; }

function saveState(){
  if(!storageAvailable) return;
  try{ window.localStorage.setItem(STORAGE_KEY, JSON.stringify(categories)); }catch(e){}
}
function loadState(){
  if(!storageAvailable) return false;
  try{
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    if(!Array.isArray(parsed) || !parsed.length) return false;
    // Se conserva lo contado sobre el catálogo actual (por código + nombre)
    const prev = {};
    parsed.forEach(c => (c.items || []).forEach(it => { prev[itemKey(it.code, it.name)] = it; }));
    categories.forEach(c => c.items.forEach(it => {
      const o = prev[itemKey(it.code, it.name)];
      if(o){ it.qty = Number(o.qty) || 0; it.counted = !!o.counted; it.log = Array.isArray(o.log) ? o.log : []; }
    }));
    return true;
  }catch(e){ return false; }
}
loadState();

const catsEl = document.getElementById('categories');
const summaryEl = document.getElementById('summary');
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
function isCounted(it){ return !!it.counted || (it.qty || 0) > 0; }

// --- Datos del conteo: fecha del inventario y responsable ---
const META_KEY = INV.claves.meta;
let meta = { fecha: '', responsable: '' };
(function(){
  if(!storageAvailable) return;
  try{
    const p = JSON.parse(window.localStorage.getItem(META_KEY) || 'null');
    if(p && typeof p === 'object'){ meta.fecha = p.fecha || ''; meta.responsable = p.responsable || ''; }
  }catch(e){}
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

// --- Filtros ---
const catFilterEl = document.getElementById('catFilter');
const searchEl = document.getElementById('search');
let statusFilter = 'all'; // 'all' | 'pend' | 'done'

function refreshCatFilterOptions(){
  const current = catFilterEl.value;
  catFilterEl.innerHTML = '<option value="">Todas las categorías</option>';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat.name; opt.textContent = cat.name;
    catFilterEl.appendChild(opt);
  });
  if(categories.some(c => c.name === current)) catFilterEl.value = current;
  catFilterEl.style.display = categories.length > 1 ? '' : 'none';
}

function catSubText(cat){
  const n = cat.items.length, c = cat.items.filter(isCounted).length;
  return `<b>${c}</b> / ${n} contados`;
}

function render(){
  const q = searchEl.value.trim().toLowerCase();
  const cf = catFilterEl.value;
  catsEl.innerHTML = '';
  let anyVisible = false;

  categories.forEach(cat => {
    if(cf && cat.name !== cf) return;
    const items = cat.items.filter(it => {
      if(q && !(it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q))) return false;
      if(statusFilter === 'pend' && isCounted(it)) return false;
      if(statusFilter === 'done' && !isCounted(it)) return false;
      return true;
    });
    if(!items.length) return;
    anyVisible = true;

    const catDiv = document.createElement('div');
    catDiv.className = 'cat';
    catDiv.dataset.cat = cat.name;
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
      if(INV.separadorLetra){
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

  emptyMsg.style.display = anyVisible ? 'none' : 'block';
  updateSummary();
}

function refreshRow(row, item, catDiv, cat){
  row.querySelector('.total-num').textContent = fmtNum(item.qty || 0);
  row.classList.toggle('has-value', isCounted(item));
  row.querySelector('.result').textContent = isCounted(item) ? 'Contado' : 'Sin contar';
  updateRowLog(row, item);
  catDiv.querySelector('.cat-sub').innerHTML = catSubText(cat);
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
  document.getElementById('fCounted').textContent = t.counted;
  document.getElementById('fTotal').textContent = t.total;
  const us = Object.keys(t.units).sort();
  document.getElementById('fUnits').innerHTML = us.length
    ? us.map(u => `${esc(u)} <b>${fmtNum(t.units[u])}</b>`).join(' · ')
    : 'Aún no hay cantidades';
  saveState();
}

searchEl.addEventListener('input', render);
catFilterEl.addEventListener('change', render);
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
  if(!confirm(`¿Poner en cero todo el conteo de ${INV.nombre}? Esta acción no se puede deshacer. Los otros formatos no se tocan.`)) return;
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
    ['Inventario', INV.nombre],
    ['Fecha del inventario', formatFechaDisplay(meta.fecha)],
    ['Responsable', meta.responsable],
    [],
    ['Categoria', 'Codigo', 'Producto', 'Unidad', 'Cantidad', 'Estado', 'Detalle_conteos', 'Conversion']
  ];
  categories.forEach(cat => cat.items.forEach(it => {
    rows.push([cat.name, /^\d+$/.test(it.code) ? Number(it.code) : it.code, it.name, unidadDe(it),
      it.qty || 0, isCounted(it) ? 'CONTADO' : 'SIN CONTAR', formatDeltaLog(it.log), it.conv || '']);
  }));
  const wsMain = XLSX.utils.aoa_to_sheet(rows);
  wsMain['!cols'] = [{wch:18},{wch:10},{wch:44},{wch:11},{wch:11},{wch:12},{wch:24},{wch:30}];

  const t = totals();
  const resumen = [
    ['Inventario', INV.nombre],
    ['Fecha del inventario', formatFechaDisplay(meta.fecha)],
    ['Responsable', meta.responsable],
    [],
    ['Categoria', 'Productos', 'Contados', 'Sin contar']
  ];
  categories.forEach(cat => {
    const c = cat.items.filter(isCounted).length;
    resumen.push([cat.name, cat.items.length, c, cat.items.length - c]);
  });
  resumen.push(['TOTAL', t.total, t.counted, t.total - t.counted]);
  resumen.push([]);
  resumen.push(['Unidad', 'Cantidad total']);
  Object.keys(t.units).sort().forEach(u => resumen.push([u, t.units[u]]));
  const wsResumen = XLSX.utils.aoa_to_sheet(resumen);
  wsResumen['!cols'] = [{wch:20},{wch:14},{wch:12},{wch:12}];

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
const CFG_KEY = INV.claves.config;
const PIN_KEY = 'zonak_cocina_pin_v1';  // sessionStorage: se olvida al cerrar el navegador
const PENDING_KEY = INV.claves.envio;   // id de un envío que no recibió respuesta
let remotePinRequired = false;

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
  const timer = setTimeout(() => { if(ctrl) ctrl.abort(); }, 20000);
  return fetch(API + (API.indexOf('?') < 0 ? '?' : '&') + q, {method:'GET', redirect:'follow', signal: ctrl ? ctrl.signal : undefined})
    .then(r => { clearTimeout(timer); if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
}
function apiPost(body){
  return fetch(API, {method:'POST', redirect:'follow', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify(body)})
    .then(r => { if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
}

// Reemplaza el catálogo por el de la hoja, conservando lo que ya se contó (por código + nombre).
function applyConfig(cfgCats){
  const prev = {};
  categories.forEach(cat => cat.items.forEach(it => { prev[itemKey(it.code, it.name)] = { it, cat: cat.name }; }));
  const used = {};
  const next = cfgCats.map(c => ({
    name: String(c.name),
    items: (c.items || []).map(src => {
      const k = itemKey(src.code, src.name);
      const old = prev[k] ? prev[k].it : null;
      used[k] = true;
      return {
        code: String(src.code), name: String(src.name), unidad: String(src.unidad || ''), conv: String(src.conv || ''),
        id: 'c-' + k,
        qty: old ? (old.qty || 0) : 0, counted: old ? !!old.counted : false,
        log: old && Array.isArray(old.log) ? old.log : []
      };
    })
  }));
  let kept = 0;
  Object.keys(prev).forEach(k => {
    if(used[k] || !isCounted(prev[k].it)) return;
    let target = next.find(c => c.name === prev[k].cat);
    if(!target){ target = { name: prev[k].cat, items: [] }; next.push(target); }
    target.items.push({ ...prev[k].it, orphan: true });
    kept++;
  });
  categories = next;
  saveState();
  return kept;
}
function readCachedConfig(){
  try{
    const c = JSON.parse(window.localStorage.getItem(CFG_KEY) || 'null');
    return c && Array.isArray(c.categorias) && c.categorias.length ? c : null;
  }catch(e){ return null; }
}
(function(){
  const cached = readCachedConfig();
  if(cached){ applyConfig(cached.categorias); remotePinRequired = !!cached.pin; }
})();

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
  return apiGet({action:'config', inventario: INV.id}).then(res => {
    if(!res || !res.ok) throw new Error((res && res.error) || 'respuesta inválida');
    if(res.inventario !== INV.id) throw new Error('la hoja respondió con otro inventario');
    if(!Array.isArray(res.categorias) || !res.categorias.length) throw new Error(`la pestaña ${INV.hoja} está vacía`);
    remotePinRequired = !!res.pin;
    const kept = applyConfig(res.categorias);
    try{ window.localStorage.setItem(CFG_KEY, JSON.stringify({ categorias: res.categorias, pin: !!res.pin, at: res.leido || new Date().toISOString() })); }catch(e){}
    refreshCatFilterOptions();
    render();
    setSync('ok', `Productos tomados de la hoja: ${res.productos} · ${fmtHora(res.leido)}`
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
const sendBtn = document.getElementById('sendInv');
let sending = false;

function buildItems(){
  const items = [];
  categories.forEach(cat => cat.items.forEach(it => items.push({
    categoria: cat.name, codigo: String(it.code), producto: it.name, unidad: unidadDe(it),
    cantidad: it.qty || 0, contado: isCounted(it), detalle: formatDeltaLog(it.log)
  })));
  return items;
}
function sendId(signature){
  try{
    const p = JSON.parse(window.localStorage.getItem(PENDING_KEY) || 'null');
    if(p && p.sig === signature && p.id) return p.id;
  }catch(e){}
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
  const resumen = `${t.counted} de ${t.total} productos contados` + (faltan ? `\nFaltan ${faltan} por contar: se enviarán como "SIN CONTAR".` : '');
  if(!confirm(`¿Enviar el inventario de ${INV.nombre} del ${formatFechaDisplay(meta.fecha)} (${meta.responsable}) a la hoja de Drive?\n\n${resumen}`)) return;

  const items = buildItems();
  const signature = JSON.stringify([INV.id, meta.fecha, meta.responsable, items.map(i => [i.codigo, i.cantidad, i.contado])]);
  const id = sendId(signature);
  let pin = '';
  try{ pin = window.sessionStorage.getItem(PIN_KEY) || ''; }catch(e){}
  if(remotePinRequired && !pin){
    const p = prompt('PIN para enviar el inventario:');
    if(p === null) return;
    pin = p.trim();
  }
  doSend({ action:'enviar', inventario: INV.id, id, fecha: meta.fecha, responsable: meta.responsable, items }, pin);
});

function doSend(payload, pin){
  sending = true;
  sendBtn.disabled = true;
  sendBtn.textContent = 'Enviando…';
  let retryPin = null;
  apiPost({ ...payload, pin: pin || '' }).then(res => {
    if(res && res.ok){
      try{ if(pin) window.sessionStorage.setItem(PIN_KEY, pin); }catch(e){}
      try{ window.localStorage.removeItem(PENDING_KEY); }catch(e){}
      setSync('ok', `Inventario de ${esc(INV.nombre.toLowerCase())} enviado a la hoja · ${fmtHora(new Date().toISOString())} · ${esc(payload.id)}` + sheetLink());
      alert(res.repetido ? 'Este conteo ya estaba guardado en la hoja.' : `Inventario de ${INV.nombre.toLowerCase()} enviado a la hoja de Drive.`);
    } else if(res && res.pinRequerido){
      remotePinRequired = true;
      try{ window.sessionStorage.removeItem(PIN_KEY); }catch(e){}
      const p = prompt((res.error || 'PIN requerido.') + ' Escribe el PIN para enviar:');
      if(p !== null && p.trim()) retryPin = p.trim();
    } else {
      alert('No se pudo enviar: ' + ((res && res.error) || 'respuesta inválida.'));
    }
  }).catch(() => {
    alert('Sin conexión: no se pudo enviar. El conteo sigue guardado en este dispositivo; intenta de nuevo cuando tengas internet.');
  }).then(() => {
    sending = false;
    sendBtn.disabled = false;
    sendBtn.textContent = 'Enviar inventario';
    if(retryPin) doSend(payload, retryPin);
  });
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

refreshCatFilterOptions();
render();
loadRemoteConfig(false);
if(metaIsComplete()) renderMetaInfo(); else openMetaModal(true);
