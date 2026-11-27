// Pruebas automáticas (node --test): unitarias, funcionales y de integración API + base de datos
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor, recomendar } from './server.js';

let srv, base;
test.before(async () => {
  srv = crearServidor(':memory:');
  await new Promise((r) => srv.listen(0, r));
  base = `http://localhost:${srv.address().port}/api`;
});
test.after(() => srv.close());
const pedir = (ruta, metodo = 'GET', cuerpo) => fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
const prod = { nombre: 'Arroz', categoria: 'Abarrotes', precioCompra: 4, precioVenta: 5, stock: 3, stockMin: 5 };

test('unitaria: recomendar sugiere reponer con stock bajo', () => {
  const r = recomendar([{ id: 1, nombre: 'A', stock: 2, stockMin: 5 }], []);
  assert.equal(r[0].reponer, true);
  assert.equal(r[0].cantidadSugerida, 8);
});
test('funcional: crear producto válido (POST 201)', async () => {
  const r = await pedir('/productos', 'POST', { ...prod, id: 1 });
  assert.equal(r.status, 201);
});
test('funcional: producto inválido (POST 400 con mensaje)', async () => {
  const r = await pedir('/productos', 'POST', { ...prod, precioVenta: -1 });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /precios/);
});
test('integración: leer productos (GET) devuelve lo guardado en SQLite', async () => {
  const l = await (await pedir('/productos')).json();
  assert.equal(l.length, 1);
  assert.equal(l[0].nombre, 'Arroz');
});
test('integración: actualizar (PUT) cambia el stock', async () => {
  const r = await pedir('/productos/1', 'PUT', { ...prod, stock: 20 });
  assert.equal((await r.json()).stock, 20);
  assert.equal((await (await pedir('/productos/1')).json()).stock, 20);
});
test('error: PUT a un id inexistente devuelve 404', async () => {
  assert.equal((await pedir('/productos/999', 'PUT', prod)).status, 404);
});
test('error: JSON malformado devuelve 400', async () => {
  const r = await fetch(base + '/productos', { method: 'POST', body: '{mal' });
  assert.equal(r.status, 400);
});
test('IA: recomendaciones por API y chat local sin clave de OpenAI', async () => {
  delete process.env.OPENAI_API_KEY;
  assert.equal((await (await pedir('/ia/recomendaciones')).json()).length, 1);
  const c = await (await pedir('/ia/chat', 'POST', { pregunta: '¿Qué debo reponer?' })).json();
  assert.equal(c.origen, 'local');
});
test('error: chat sin pregunta devuelve 400', async () => {
  assert.equal((await pedir('/ia/chat', 'POST', { pregunta: ' ' })).status, 400);
});
test('seguridad: registro guarda hash y la API nunca devuelve la contraseña', async () => {
  const r = await pedir('/auth/registro', 'POST', { nombres: 'Ana', correo: 'ana@correo.pe', usuario: 'ana', contrasena: 'Clave1234' });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).contrasena, undefined);
  const lista = await (await pedir('/usuarios')).json();
  assert.equal(lista.length, 1);
  assert.equal(lista[0].contrasena, undefined);
});
test('funcional: login correcto (200) e incorrecto (401)', async () => {
  assert.equal((await pedir('/auth/login', 'POST', { usuario: 'ana', contrasena: 'Clave1234' })).status, 200);
  const mal = await pedir('/auth/login', 'POST', { usuario: 'ana', contrasena: 'otra' });
  assert.equal(mal.status, 401);
  assert.match((await mal.json()).error, /incorrectos/);
});
test('error: registro con usuario repetido (409) o contraseña corta (400)', async () => {
  const datos = { nombres: 'Ana', correo: 'ana@correo.pe', usuario: 'ana', contrasena: 'Clave1234' };
  assert.equal((await pedir('/auth/registro', 'POST', datos)).status, 409);
  assert.equal((await pedir('/auth/registro', 'POST', { ...datos, usuario: 'otro', contrasena: '123' })).status, 400);
});
test('error: no se pueden crear usuarios por /usuarios (405)', async () => {
  assert.equal((await pedir('/usuarios', 'POST', { usuario: 'x', contrasena: 'y', nombres: 'z' })).status, 405);
});
test('integración: venta con items (POST 201) y venta vacía (400)', async () => {
  const venta = { id: 5, items: [{ id: 1, nombre: 'Arroz', precio: 5, cantidad: 2 }], total: 10 };
  assert.equal((await pedir('/ventas', 'POST', venta)).status, 201);
  assert.equal((await pedir('/ventas', 'POST', { id: 6, items: [] })).status, 400);
  assert.equal((await pedir('/ventas/5', 'DELETE')).status, 204);
});
test('integración: eliminar (DELETE 204) y luego GET 404', async () => {
  assert.equal((await pedir('/productos/1', 'DELETE')).status, 204);
  assert.equal((await pedir('/productos/1')).status, 404);
});

test('persistencia: la base se siembra solo la primera vez', async () => {
  const s2 = crearServidor(':memory:', { sembrar: true });
  await new Promise((r) => s2.listen(0, r));
  const b2 = `http://localhost:${s2.address().port}/api`;
  const prods = await (await fetch(b2 + '/productos')).json();
  assert.equal(prods.length, 7);
  const login = await fetch(b2 + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'admin', contrasena: 'Admin123' }) });
  assert.equal(login.status, 200);
  for (const p of prods) await fetch(`${b2}/productos/${p.id}`, { method: 'DELETE' });
  assert.equal((await (await fetch(b2 + '/productos')).json()).length, 0); // no reaparecen
  s2.close();
});
