// Conexión con la hoja "Inventario Cocina ZONA K - Configuración" en Google Drive.
// El código del Apps Script de esa hoja está en apps-script/Codigo.gs.
// API_URL: la URL de la aplicación web del Apps Script (termina en /exec).
// SHEET_URL: enlace a la hoja, para el botón "Abrir hoja" (solo funciona para quien tenga acceso).
// Mientras API_URL esté vacía, la página funciona sola (conteo en el dispositivo + Exportar Excel).
window.ZK_CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbxFkMe1T6z2odqQmoxuhP4p-2yqBd08caSof7sMe8qTeYLZH-APTh9dkiIFNJmNShYM/exec",
  SHEET_URL: "https://docs.google.com/spreadsheets/d/1aMp6Zanwd0KaMGSGvKD5EvUS-oAy9kvpJyA0qcPVvZQ/edit"
};
