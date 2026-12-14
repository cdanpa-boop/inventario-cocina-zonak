/**
 * Inventario de Cocina ZONA K — Apps Script de la hoja "Inventario Cocina ZONA K - Configuración".
 *
 * La página (GitHub Pages) llama a este script para:
 *   GET  ?action=config&inventario=decadal|viveres|semielaborados
 *        → lee la pestaña de ese formato (Decadal, Viveres o Semielaborados)
 *   POST {action:"enviar", inventario:...} → guarda un inventario terminado en "Conteos" y "Envios"
 *
 * Pestañas de productos (una por formato), con estas columnas en la fila 1:
 *   Categoria | Codigo | Producto | Unidad | Conversion | Activo
 *   (Activo = NO oculta el producto de la página; Conversion es una nota opcional)
 * Pestañas que el script crea solo si no existen: Conteos, Envios, Ajustes.
 * En Ajustes, una fila PIN_CONTEO | 1234 pide ese PIN para enviar (vacío = sin PIN).
 *
 * INSTALACIÓN (una sola vez):
 * 1. Abre la hoja "Inventario Cocina ZONA K - Configuración" en Drive.
 * 2. Extensiones → Apps Script. Borra lo que haya y pega todo este archivo. Guarda.
 * 3. Implementar → Nueva implementación → tipo "Aplicación web".
 *      Ejecutar como: Yo        Quién tiene acceso: Cualquier usuario
 * 4. Autoriza los permisos y copia la URL que termina en /exec.
 * 5. Esa URL va en config.js de la página (API_URL).
 *
 * Si cambias este código más adelante: Implementar → Gestionar implementaciones →
 * editar (lápiz) → Versión: "Nueva versión". Así la URL no cambia.
 */

var VERSION = 1;
var FORMATOS = {
  decadal: 'Decadal',
  viveres: 'Viveres',
  semielaborados: 'Semielaborados'
};
var NOMBRES = { decadal: 'Decadal', viveres: 'Víveres', semielaborados: 'Semielaborados' };
var HOJA_CONTEOS = 'Conteos';
var HOJA_ENVIOS = 'Envios';
var HOJA_AJUSTES = 'Ajustes';
var CAB_CONTEOS = ['Envio_id', 'Recibido', 'Fecha_inventario', 'Responsable', 'Inventario', 'Categoria', 'Codigo', 'Producto', 'Unidad', 'Cantidad', 'Estado', 'Detalle_conteos'];
var CAB_ENVIOS = ['Envio_id', 'Recibido', 'Fecha_inventario', 'Responsable', 'Inventario', 'Productos', 'Contados', 'Sin_contar'];

function doGet(e) {
  var p = (e && e.parameter) || {};
  var action = String(p.action || '').toLowerCase();
  try {
    if (action === 'config') return json_(leerConfig_(String(p.inventario || '').toLowerCase()));
    if (action === 'ping') return json_({ ok: true, version: VERSION, pin: !!pinConteo_() });
    return json_({ ok: false, error: 'Acción desconocida.' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'Datos inválidos.' });
  }
  try {
    if (body.action === 'enviar') return json_(guardarConteo_(body));
    return json_({ ok: false, error: 'Acción desconocida.' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

// ---------------------------------------------------------------- lectura

function leerConfig_(inventario) {
  var nombreHoja = FORMATOS[inventario];
  if (!nombreHoja) throw new Error('Inventario desconocido: ' + inventario);
  var values = hoja_(nombreHoja).getDataRange().getValues();
  var base = { ok: true, inventario: inventario, version: VERSION, pin: !!pinConteo_(), leido: new Date().toISOString() };
  if (values.length < 2) { base.categorias = []; base.productos = 0; return base; }
  var col = indices_(values[0], ['Categoria', 'Codigo', 'Producto', 'Unidad', 'Conversion', 'Activo'], nombreHoja);

  var orden = [], porNombre = {}, vistos = {}, total = 0;
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var codigo = String(row[col.Codigo] == null ? '' : row[col.Codigo]).trim().replace(/\.0$/, '');
    var nombre = String(row[col.Producto] || '').trim();
    var categoria = String(row[col.Categoria] || '').trim() || NOMBRES[inventario].toUpperCase();
    if (!nombre) continue;
    if (col.Activo >= 0 && String(row[col.Activo] || '').trim().toUpperCase() === 'NO') continue;
    var clave = codigo + '|' + nombre;
    if (vistos[clave]) continue; // fila repetida: se usa la primera
    vistos[clave] = true;

    var key = categoria.toUpperCase();
    if (!porNombre[key]) {
      porNombre[key] = { name: categoria, items: [] };
      orden.push(porNombre[key]);
    }
    porNombre[key].items.push({
      code: codigo,
      name: nombre,
      unidad: col.Unidad >= 0 ? String(row[col.Unidad] || '').trim().toUpperCase() : '',
      conv: col.Conversion >= 0 ? String(row[col.Conversion] || '').trim() : ''
    });
    total++;
  }
  base.categorias = orden;
  base.productos = total;
  return base;
}

// ---------------------------------------------------------------- escritura

function guardarConteo_(b) {
  var pin = pinConteo_();
  if (pin && String(b.pin || '').trim() !== pin) {
    return { ok: false, error: b.pin ? 'PIN incorrecto.' : 'PIN requerido.', pinRequerido: true };
  }
  var inventario = String(b.inventario || '').toLowerCase();
  if (!FORMATOS[inventario]) return { ok: false, error: 'Inventario desconocido.' };
  var id = String(b.id || '').trim();
  var responsable = String(b.responsable || '').trim();
  var fecha = String(b.fecha || '').trim();
  var items = Array.isArray(b.items) ? b.items : [];
  if (!id || !responsable || !fecha) return { ok: false, error: 'Faltan la fecha o el responsable.' };
  if (!items.length) return { ok: false, error: 'El inventario no tiene productos.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var envios = hojaCon_(HOJA_ENVIOS, CAB_ENVIOS);
    var last = envios.getLastRow();
    if (last > 1) {
      var ids = envios.getRange(2, 1, last - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === id) return { ok: true, id: id, repetido: true };
      }
    }

    var ahora = new Date();
    var nombreInv = NOMBRES[inventario];
    var contados = 0;
    var filas = items.map(function (it) {
      var contado = !!it.contado;
      if (contado) contados++;
      return [
        id, ahora, fecha, responsable, nombreInv,
        texto_(it.categoria), "'" + texto_(it.codigo), texto_(it.producto), texto_(it.unidad),
        num_(it.cantidad), contado ? 'CONTADO' : 'SIN CONTAR', texto_(it.detalle)
      ];
    });
    var conteos = hojaCon_(HOJA_CONTEOS, CAB_CONTEOS);
    conteos.getRange(conteos.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
    envios.appendRow([id, ahora, fecha, responsable, nombreInv, items.length, contados, items.length - contados]);

    return { ok: true, id: id, filas: filas.length };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- utilidades

function pinConteo_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(HOJA_AJUSTES);
  if (!sh || sh.getLastRow() < 2) return '';
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0]).trim().toUpperCase() === 'PIN_CONTEO') return String(v[i][1] == null ? '' : v[i][1]).trim();
  }
  return '';
}

function hoja_(nombre) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nombre);
  if (!sh) throw new Error('No existe la pestaña "' + nombre + '" en la hoja.');
  return sh;
}

function hojaCon_(nombre, cabecera) {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(nombre);
  if (!sh) {
    sh = ss.insertSheet(nombre);
    sh.getRange(1, 1, 1, cabecera.length).setValues([cabecera]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function indices_(header, nombres, hoja) {
  var norm = header.map(function (h) { return String(h).trim().toLowerCase(); });
  var out = {};
  nombres.forEach(function (n) { out[n] = norm.indexOf(n.toLowerCase()); });
  ['Codigo', 'Producto'].forEach(function (n) {
    if (out[n] < 0) throw new Error('Falta la columna "' + n + '" en la pestaña ' + hoja + '.');
  });
  return out;
}

function num_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  var n = parseFloat(String(v == null ? '' : v).trim().replace(',', '.'));
  return isFinite(n) ? n : 0;
}

function texto_(v) {
  var s = String(v == null ? '' : v);
  return /^[=+\-@]/.test(s) ? "'" + s : s; // evita que un texto se lea como fórmula
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
