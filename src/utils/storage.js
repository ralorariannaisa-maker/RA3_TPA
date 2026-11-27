// Acceso a datos: API REST (SQLite en el servidor) + sesión en localStorage
export const CLAVES = {
  usuarios: 'bodeguita_usuarios',
  productos: 'bodeguita_productos',
  ventas: 'bodeguita_ventas',
  compras: 'bodeguita_compras',
  ajustes: 'bodeguita_ajustes',
  sesion: 'bodeguita_sesion',
};

// Persistencia en el servidor (API REST + SQLite). Los datos se cargan una vez al iniciar (cargarTodo)
// y se guardan en memoria; cada cambio se envía a la API como POST / PUT / DELETE por registro.
const API = import.meta.env.VITE_API_URL || '/api';
const RECURSOS = ['usuarios', 'productos', 'compras', 'ajustes', 'ventas'];
const SINCRONIZABLES = ['productos', 'compras', 'ajustes', 'ventas']; // los usuarios solo se leen; se crean con /auth/registro
const recursoDe = (clave) => SINCRONIZABLES.find((r) => CLAVES[r] === clave);
const cache = {};
let cola = Promise.resolve();

function avisarError(mensaje) {
  window.dispatchEvent(new CustomEvent('bodeguita:error', { detail: mensaje }));
}

// Llamada a la API con manejo de errores (conexión fallida o datos rechazados por el servidor)
export async function api(ruta, metodo = 'GET', cuerpo) {
  let r;
  try {
    r = await fetch(API + ruta, {
      method: metodo,
      headers: { 'Content-Type': 'application/json' },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor. Revisa que la API esté encendida.');
  }
  if (r.status === 204) return null;
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.error || 'Error del servidor (' + r.status + ')');
  return datos;
}

// Descarga todas las colecciones desde la base de datos
export async function cargarTodo() {
  for (const r of RECURSOS) cache[CLAVES[r]] = await api('/' + r);
}

export function leer(clave, defecto) {
  const v = cache[clave];
  return v && v.length > 0 ? v : defecto;
}

// Compara con lo anterior y envía solo lo que cambió: POST (nuevo), PUT (editado), DELETE (eliminado)
export function guardar(clave, valor) {
  const antes = cache[clave] || [];
  cache[clave] = valor;
  const recurso = recursoDe(clave);
  if (!recurso) return;
  const viejos = new Map(antes.map((x) => [x.id, JSON.stringify(x)]));
  const ids = new Set(valor.map((x) => x.id));
  const tareas = [];
  valor.forEach((x) => {
    if (!viejos.has(x.id)) tareas.push(() => api('/' + recurso, 'POST', x));
    else if (viejos.get(x.id) !== JSON.stringify(x)) tareas.push(() => api(`/${recurso}/${x.id}`, 'PUT', x));
  });
  antes.forEach((x) => { if (!ids.has(x.id)) tareas.push(() => api(`/${recurso}/${x.id}`, 'DELETE')); });
  tareas.forEach((t) => { cola = cola.then(t).catch((e) => avisarError(e.message)); });
}

// Usuarios (sin contraseña) y productos tal como están en la base de datos
export function obtenerUsuarios() {
  return cache[CLAVES.usuarios] || [];
}

export function obtenerProductos() {
  return cache[CLAVES.productos] || [];
}

// Inicio de sesión: el servidor compara la contraseña con su hash. Lanza error si los datos son incorrectos
export function validarCredenciales(usuario, contrasena) {
  return api('/auth/login', 'POST', { usuario, contrasena });
}

// Registro: el servidor valida, guarda la contraseña con hash y devuelve el usuario creado
export async function registrarUsuario(datos) {
  const nuevo = await api('/auth/registro', 'POST', datos);
  cache[CLAVES.usuarios] = [...obtenerUsuarios(), nuevo];
  return nuevo;
}

// Sesión: devuelve el usuario con sesión iniciada o null
export function obtenerSesion() {
  let nombreUsuario = null;
  try { nombreUsuario = JSON.parse(localStorage.getItem(CLAVES.sesion)); } catch { /* sin sesión */ }
  if (!nombreUsuario) return null;
  return obtenerUsuarios().find((u) => u.usuario === nombreUsuario) || null;
}

export function iniciarSesion(nombreUsuario) {
  localStorage.setItem(CLAVES.sesion, JSON.stringify(nombreUsuario));
}

export function cerrarSesion() {
  localStorage.removeItem(CLAVES.sesion);
}
