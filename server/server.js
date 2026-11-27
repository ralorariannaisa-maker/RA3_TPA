// API REST de Bodeguita (Node.js sin dependencias) + persistencia en SQLite (node:sqlite, Node >= 22.5)
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { productosIniciales, usuarioPrueba } from './semilla.js';

const TABLAS = ['usuarios', 'productos', 'compras', 'ajustes', 'ventas'];

// ---------- Validaciones del servidor ----------
const esNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const esEntero = (v) => Number.isInteger(v) && v >= 0;
const VALIDAR = {
  productos: (d) => {
    if (!String(d.nombre || '').trim()) return 'El nombre es obligatorio';
    if (!esNum(d.precioCompra) || !esNum(d.precioVenta)) return 'Los precios deben ser números mayores o iguales a 0';
    if (!esEntero(d.stock) || !esEntero(d.stockMin)) return 'El stock y el stock mínimo deben ser enteros mayores o iguales a 0';
    return '';
  },
  compras: (d) => (!esEntero(d.cantidad) || d.cantidad < 1 ? 'La cantidad debe ser un entero mayor que 0' : ''),
  ajustes: (d) => (!esEntero(d.cantidad) || d.cantidad < 1 ? 'La cantidad debe ser un entero mayor que 0' : ''),
  ventas: (d) => (!Array.isArray(d.items) || d.items.length === 0 ? 'La venta no tiene productos' : ''),
};

// ---------- Contraseñas: se guardan con hash (scrypt + sal) y nunca salen por la API ----------
export function hashear(clave) {
  const sal = randomBytes(16).toString('hex');
  return sal + ':' + scryptSync(clave, sal, 32).toString('hex');
}
function coincide(clave, guardada = '') {
  const [sal, hash] = guardada.split(':');
  if (!hash) return false;
  const a = scryptSync(clave, sal, 32);
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
const publico = ({ contrasena, ...resto }) => resto;
const validarRegistro = (d) => {
  if (!String(d.nombres || '').trim()) return 'El nombre es obligatorio';
  if (!/^\S+@\S+\.\S+$/.test(String(d.correo || '').trim())) return 'El correo no es válido';
  if (!String(d.usuario || '').trim()) return 'El usuario es obligatorio';
  if (String(d.contrasena || '').length < 8) return 'La contraseña debe tener al menos 8 caracteres';
  return '';
};

// ---------- IA: recomendaciones y asistente ----------
export function recomendar(productos, ventas) {
  const vendidas = {};
  ventas.forEach((v) => v.items.forEach((i) => { vendidas[i.id] = (vendidas[i.id] || 0) + i.cantidad; }));
  return productos
    .map((p) => {
      const rotacion = vendidas[p.id] || 0;
      const falta = p.stock <= p.stockMin;
      const sugerido = falta ? Math.max(p.stockMin * 2 - p.stock, 1) + Math.ceil(rotacion / 2) : 0;
      return { id: p.id, nombre: p.nombre, stock: p.stock, stockMin: p.stockMin, rotacion, reponer: falta, cantidadSugerida: sugerido };
    })
    .sort((a, b) => Number(b.reponer) - Number(a.reponer) || b.rotacion - a.rotacion);
}

// Asistente local (reglas) que se usa cuando no hay clave de OpenAI o falla la conexión
function responderLocal(pregunta, productos, ventas) {
  const q = pregunta.toLowerCase();
  const rec = recomendar(productos, ventas);
  if (/(repon|comprar|falta|bajo)/.test(q)) {
    const l = rec.filter((r) => r.reponer);
    return l.length ? 'Conviene reponer: ' + l.map((r) => `${r.nombre} (${r.cantidadSugerida} u.)`).join(', ') + '.' : 'Ningún producto tiene stock bajo.';
  }
  if (/(vend|rota|popular|mas vendido|más vendido)/.test(q)) {
    const t = rec.filter((r) => r.rotacion > 0).sort((a, b) => b.rotacion - a.rotacion).slice(0, 3);
    return t.length ? 'Lo más vendido: ' + t.map((r) => `${r.nombre} (${r.rotacion} u.)`).join(', ') + '.' : 'Aún no hay ventas registradas.';
  }
  const p = productos.find((x) => q.includes(x.nombre.toLowerCase().split(' ')[0]));
  if (p) return `${p.nombre}: stock ${p.stock}, mínimo ${p.stockMin}, precio de venta S/ ${p.precioVenta.toFixed(2)}.`;
  return 'Puedo decirte qué productos reponer, cuáles se venden más o el stock de un producto.';
}

// Servicio externo: OpenAI (si hay OPENAI_API_KEY); si falla, se informa y se usa el asistente local
async function responderIA(pregunta, productos, ventas) {
  const clave = process.env.OPENAI_API_KEY;
  if (!clave) return { respuesta: responderLocal(pregunta, productos, ventas), origen: 'local' };
  try {
    const contexto = JSON.stringify(recomendar(productos, ventas));
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clave}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'Eres el asistente de una bodega peruana. Responde en español, breve, usando solo estos datos de inventario: ' + contexto },
          { role: 'user', content: pregunta },
        ],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error('OpenAI respondió ' + r.status);
    const j = await r.json();
    return { respuesta: j.choices[0].message.content, origen: 'openai' };
  } catch (e) {
    return { respuesta: responderLocal(pregunta, productos, ventas), origen: 'local', aviso: 'No se pudo usar OpenAI (' + e.message + '). Respuesta generada localmente.' };
  }
}

// ---------- Servidor ----------
export function crearServidor(archivoBd = process.env.DB_FILE || 'bodeguita.db', { sembrar = false } = {}) {
  const bd = new DatabaseSync(archivoBd);
  TABLAS.forEach((t) => bd.exec(`CREATE TABLE IF NOT EXISTS ${t} (id INTEGER PRIMARY KEY, data TEXT NOT NULL)`));
  const vacia = (t) => bd.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n === 0;
  const listar = (t) => bd.prepare(`SELECT data FROM ${t} ORDER BY id`).all().map((f) => JSON.parse(f.data));
  const buscar = (t, id) => { const f = bd.prepare(`SELECT data FROM ${t} WHERE id=?`).get(id); return f ? JSON.parse(f.data) : null; };
  const guardar = (t, d) => bd.prepare(`INSERT OR REPLACE INTO ${t} (id, data) VALUES (?, ?)`).run(d.id, JSON.stringify(d));

  // Datos de prueba: solo cuando la base de datos se crea por primera vez (así borrar todo no los "revive")
  if (sembrar && vacia('usuarios') && vacia('productos')) {
    guardar('usuarios', { ...usuarioPrueba, contrasena: hashear(usuarioPrueba.contrasena) });
    productosIniciales.forEach((p) => guardar('productos', p));
  }

  const servidor = http.createServer(async (req, res) => {
    const enviar = (codigo, cuerpo) => {
      res.writeHead(codigo, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
      res.end(cuerpo === undefined ? '' : JSON.stringify(cuerpo));
    };
    try {
      if (req.method === 'OPTIONS') return enviar(204);
      const partes = new URL(req.url, 'http://x').pathname.split('/').filter(Boolean); // ['api', recurso, id]
      if (partes[0] !== 'api') return enviar(404, { error: 'Ruta no encontrada' });
      const [, recurso, id] = partes;

      let cuerpo = {};
      if (req.method === 'POST' || req.method === 'PUT') {
        let texto = '';
        for await (const trozo of req) texto += trozo;
        try { cuerpo = texto ? JSON.parse(texto) : {}; } catch { return enviar(400, { error: 'El cuerpo no es un JSON válido' }); }
      }

      if (recurso === 'salud') return enviar(200, { estado: 'ok' });
      if (recurso === 'ia' && id === 'recomendaciones' && req.method === 'GET') return enviar(200, recomendar(listar('productos'), listar('ventas')));
      if (recurso === 'ia' && id === 'chat' && req.method === 'POST') {
        if (!String(cuerpo.pregunta || '').trim()) return enviar(400, { error: 'Escribe una pregunta' });
        return enviar(200, await responderIA(cuerpo.pregunta, listar('productos'), listar('ventas')));
      }

      // Autenticación: inicio de sesión y registro (la contraseña se compara/guarda con hash)
      if (recurso === 'auth' && req.method === 'POST' && id === 'login') {
        const u = listar('usuarios').find((x) => x.usuario === String(cuerpo.usuario || '').trim());
        if (!u || !coincide(String(cuerpo.contrasena || ''), u.contrasena)) return enviar(401, { error: 'Usuario o contraseña incorrectos' });
        return enviar(200, publico(u));
      }
      if (recurso === 'auth' && req.method === 'POST' && id === 'registro') {
        const msg = validarRegistro(cuerpo);
        if (msg) return enviar(400, { error: msg });
        const usuario = cuerpo.usuario.trim();
        if (listar('usuarios').some((x) => x.usuario === usuario)) return enviar(409, { error: 'Ese usuario ya existe' });
        const nuevo = { id: Date.now(), nombres: cuerpo.nombres.trim(), correo: cuerpo.correo.trim(), usuario, contrasena: hashear(cuerpo.contrasena) };
        guardar('usuarios', nuevo);
        return enviar(201, publico(nuevo));
      }

      if (!TABLAS.includes(recurso)) return enviar(404, { error: 'Recurso no encontrado' });
      // Los usuarios solo se leen por aquí (sin contraseña); se crean con /api/auth/registro
      if (recurso === 'usuarios' && req.method !== 'GET') return enviar(405, { error: 'Usa /api/auth/registro para crear usuarios' });
      const salida = recurso === 'usuarios' ? publico : (x) => x;
      if (req.method === 'GET' && !id) return enviar(200, listar(recurso).map(salida));
      if (req.method === 'GET') { const d = buscar(recurso, Number(id)); return d ? enviar(200, salida(d)) : enviar(404, { error: 'No existe el registro' }); }
      if (req.method === 'POST' || req.method === 'PUT') {
        const msg = VALIDAR[recurso](cuerpo);
        if (msg) return enviar(400, { error: msg });
        const idReg = req.method === 'PUT' ? Number(id) : cuerpo.id || Date.now();
        if (req.method === 'PUT' && !buscar(recurso, idReg)) return enviar(404, { error: 'No existe el registro' });
        if (req.method === 'POST' && buscar(recurso, idReg)) return enviar(409, { error: 'El registro ya existe' });
        const d = { ...cuerpo, id: idReg };
        guardar(recurso, d);
        return enviar(req.method === 'POST' ? 201 : 200, d);
      }
      if (req.method === 'DELETE') {
        if (!buscar(recurso, Number(id))) return enviar(404, { error: 'No existe el registro' });
        bd.prepare(`DELETE FROM ${recurso} WHERE id=?`).run(Number(id));
        return enviar(204);
      }
      return enviar(405, { error: 'Método no permitido' });
    } catch (e) {
      console.error(e);
      return enviar(500, { error: 'Error interno del servidor' });
    }
  });
  servidor.on('close', () => bd.close());
  return servidor;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const puerto = process.env.PORT || 3001;
  crearServidor(undefined, { sembrar: true }).listen(puerto, () => console.log(`API Bodeguita en http://localhost:${puerto}/api`));
}
