// Inventario: tabla con buscador, alta de producto (Modal), ajuste de inventario con historial.
// Editar cambia nombre, categoría, precio de venta y stock mínimo. El stock solo cambia con compras, ventas o
// ajustes con motivo, y el precio de compra solo con una nueva compra (pantalla Compras).
import { useEffect, useState } from 'react';
import FormField from '../components/FormField.jsx';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import { useFormulario } from '../utils/useFormulario.js';
import { obligatorio, decimalNoNegativo, enteroNoNegativo, enteroPositivo, cantidadVenta, aNumero } from '../utils/validators.js';
import { calcularMargen, tieneStockBajo } from '../utils/calculos.js';
import { soles, fechaHora } from '../utils/formato.js';
import { categorias } from '../data/datosPrueba.js';
import { CLAVES, guardar, leer, obtenerProductos } from '../utils/storage.js';

const vacio = { nombre: '', categoria: '', precioCompra: '', precioVenta: '', stock: '', stockMin: '' };
const ajusteVacio = { tipo: 'Salida', cantidad: '', motivo: '', detalle: '' };
// Cada ajuste necesita un motivo; los motivos dependen del tipo de ajuste (las compras se registran en Compras)
const MOTIVOS = {
  Entrada: ['Devolución de cliente', 'Conteo físico (sobrante)', 'Otro'],
  Salida: ['Producto vencido', 'Producto dañado', 'Merma o pérdida', 'Conteo físico (faltante)', 'Consumo propio', 'Otro'],
};

// Devuelve solo los campos con error
function juntarErrores(reglas) {
  const e = {};
  Object.keys(reglas).forEach((k) => { if (reglas[k]) e[k] = reglas[k]; });
  return e;
}

function validar(v) {
  return juntarErrores({
    nombre: obligatorio(v.nombre),
    categoria: obligatorio(v.categoria),
    precioCompra: decimalNoNegativo(v.precioCompra),
    precioVenta: decimalNoNegativo(v.precioVenta),
    stock: enteroNoNegativo(v.stock),
    stockMin: enteroNoNegativo(v.stockMin),
  });
}

export default function ProductosPage() {
  const { mostrar } = useToast();
  const [productos, setProductos] = useState(() => obtenerProductos());
  const [ajustes, setAjustes] = useState(() => leer(CLAVES.ajustes, []));
  const [busqueda, setBusqueda] = useState('');
  const [modalAbierto, setModalAbierto] = useState(false);
  const [editando, setEditando] = useState(null);
  const [porEliminar, setPorEliminar] = useState(null);
  const [porAjustar, setPorAjustar] = useState(null);
  const f = useFormulario(vacio, validar);

  // Validación del ajuste: una salida no puede superar el stock actual
  const validarAjuste = (v) => juntarErrores({
    cantidad: v.tipo === 'Salida' && enteroPositivo(v.cantidad) === ''
      ? cantidadVenta(Number(v.cantidad), porAjustar ? porAjustar.stock : 0)
      : enteroPositivo(v.cantidad),
    motivo: obligatorio(v.motivo),
    detalle: v.motivo === 'Otro' ? obligatorio(v.detalle) : '',
  });
  const a = useFormulario(ajusteVacio, validarAjuste);

  useEffect(() => { guardar(CLAVES.productos, productos); }, [productos]);
  useEffect(() => { guardar(CLAVES.ajustes, ajustes); }, [ajustes]);

  const filtrados = productos.filter((p) =>
    p.nombre.toLowerCase().includes(busqueda.trim().toLowerCase())
  );

  const abrirNuevo = () => { setEditando(null); f.reiniciar(vacio); setModalAbierto(true); };
  const abrirEditar = (p) => {
    setEditando(p);
    f.reiniciar({ nombre: p.nombre, categoria: p.categoria, precioCompra: String(p.precioCompra), precioVenta: String(p.precioVenta), stock: String(p.stock), stockMin: String(p.stockMin) });
    setModalAbierto(true);
  };
  const cerrarModal = () => setModalAbierto(false);

  const guardarProducto = (v) => {
    // Al editar se conservan el precio de compra y el stock: solo cambian con compras o ajustes
    const datos = editando
      ? { ...editando, nombre: v.nombre.trim(), categoria: v.categoria, precioVenta: aNumero(v.precioVenta), stockMin: Number(v.stockMin) }
      : {
        id: Date.now(),
        nombre: v.nombre.trim(),
        categoria: v.categoria,
        precioCompra: aNumero(v.precioCompra),
        precioVenta: aNumero(v.precioVenta),
        stock: Number(v.stock),
        stockMin: Number(v.stockMin),
      };
    setProductos(editando ? productos.map((x) => (x.id === editando.id ? datos : x)) : [...productos, datos]);
    mostrar(editando ? 'Producto actualizado' : 'Producto guardado');
    cerrarModal();
  };

  const eliminar = () => {
    setProductos(productos.filter((p) => p.id !== porEliminar.id));
    mostrar('Producto eliminado');
    setPorEliminar(null);
  };

  const abrirAjuste = (p) => { setPorAjustar(p); a.reiniciar(ajusteVacio); };

  // Aplica el ajuste al stock y lo guarda en el historial
  const guardarAjuste = (v) => {
    const cantidad = Number(v.cantidad);
    const nuevo = v.tipo === 'Entrada' ? porAjustar.stock + cantidad : porAjustar.stock - cantidad;
    setProductos(productos.map((p) => (p.id === porAjustar.id ? { ...p, stock: nuevo } : p)));
    setAjustes([{
      id: Date.now(),
      fecha: new Date().toISOString(),
      producto: porAjustar.nombre,
      tipo: v.tipo,
      cantidad,
      stockAnterior: porAjustar.stock,
      stockNuevo: nuevo,
      motivo: v.motivo === 'Otro' ? `Otro: ${v.detalle.trim()}` : v.motivo,
    }, ...ajustes]);
    mostrar('Ajuste de inventario registrado');
    setPorAjustar(null);
  };

  return (
    <section>
      <div className="encabezado-pagina">
        <h1>Productos</h1>
        <button type="button" className="btn" onClick={abrirNuevo}>Nuevo producto</button>
      </div>

      <div className="tarjeta">
        <div className="campo campo-busqueda">
          <label htmlFor="buscar">Buscar producto</label>
          <input id="buscar" type="search" placeholder="Escribe un nombre..."
            value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>

        <div className="tabla-scroll">
          <table>
            <thead>
              <tr>
                <th>Producto</th><th>Categoría</th><th>P. compra</th><th>P. venta</th>
                <th>Margen</th><th>Stock</th><th>Mínimo</th><th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((p) => (
                <tr key={p.id} className={tieneStockBajo(p.stock, p.stockMin) ? 'fila-baja' : ''}>
                  <td>{p.nombre}</td>
                  <td>{p.categoria}</td>
                  <td>{soles(p.precioCompra)}</td>
                  <td>{soles(p.precioVenta)}</td>
                  <td>{calcularMargen(p.precioVenta, p.precioCompra)} %</td>
                  <td>
                    {p.stock}{' '}
                    {tieneStockBajo(p.stock, p.stockMin) && <span className="etiqueta">Stock bajo</span>}
                  </td>
                  <td>{p.stockMin}</td>
                  <td className="acciones">
                    <button type="button" className="btn btn-secundario btn-chico" onClick={() => abrirEditar(p)}>Editar</button>
                    <button type="button" className="btn btn-secundario btn-chico" onClick={() => abrirAjuste(p)}>Ajustar stock</button>
                    <button type="button" className="btn btn-peligro btn-chico" onClick={() => setPorEliminar(p)}>Eliminar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtrados.length === 0 && <p className="vacio">No se encontraron productos.</p>}
        </div>
      </div>

      <div className="tarjeta">
        <h2>Historial de ajustes de inventario</h2>
        {ajustes.length === 0 ? (
          <p className="vacio">Aún no hay ajustes registrados.</p>
        ) : (
          <div className="tabla-scroll">
            <table>
              <thead>
                <tr><th>Fecha</th><th>Producto</th><th>Tipo</th><th>Cantidad</th><th>Stock anterior</th><th>Stock nuevo</th><th>Motivo</th></tr>
              </thead>
              <tbody>
                {ajustes.map((x) => (
                  <tr key={x.id}>
                    <td>{fechaHora(x.fecha)}</td>
                    <td>{x.producto}</td>
                    <td>{x.tipo}</td>
                    <td>{x.cantidad}</td>
                    <td>{x.stockAnterior}</td>
                    <td>{x.stockNuevo}</td>
                    <td>{x.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: nuevo producto / editar */}
      <Modal titulo={editando ? 'Editar producto' : 'Nuevo producto'} abierto={modalAbierto} alCerrar={cerrarModal}>
        <form onSubmit={f.enviar(guardarProducto)} noValidate>
          <FormField id="nombre" label="Nombre" value={f.valores.nombre}
            onChange={f.cambiar} onBlur={f.salir} error={f.errores.nombre} autoFocus />
          <FormField id="categoria" label="Categoría" opciones={categorias} value={f.valores.categoria}
            onChange={f.cambiar} onBlur={f.salir} error={f.errores.categoria} />
          <div className="fila-dos">
            <FormField id="precioCompra" label="Precio de compra (S/)" inputMode="decimal" value={f.valores.precioCompra}
              onChange={f.cambiar} onBlur={f.salir} error={f.errores.precioCompra} disabled={Boolean(editando)}
              ayuda={editando ? 'Cambia con una nueva compra' : undefined} />
            <FormField id="precioVenta" label="Precio de venta (S/)" inputMode="decimal" value={f.valores.precioVenta}
              onChange={f.cambiar} onBlur={f.salir} error={f.errores.precioVenta} />
          </div>
          <div className="fila-dos">
            <FormField id="stock" label={editando ? 'Stock actual' : 'Stock inicial'} inputMode="numeric" value={f.valores.stock}
              onChange={f.cambiar} onBlur={f.salir} error={f.errores.stock} disabled={Boolean(editando)}
              ayuda={editando ? 'Usa "Ajustar stock" para cambiarlo' : undefined} />
            <FormField id="stockMin" label="Stock mínimo" inputMode="numeric" value={f.valores.stockMin}
              onChange={f.cambiar} onBlur={f.salir} error={f.errores.stockMin} />
          </div>
          <div className="botones-modal">
            <button type="button" className="btn btn-secundario" onClick={cerrarModal}>Cancelar</button>
            <button type="submit" className="btn">Guardar</button>
          </div>
        </form>
      </Modal>

      {/* Modal: ajuste de inventario */}
      <Modal titulo="Ajustar stock" abierto={Boolean(porAjustar)} alCerrar={() => setPorAjustar(null)}>
        <p><strong>{porAjustar?.nombre}</strong> · stock actual: {porAjustar?.stock}</p>
        <form onSubmit={a.enviar(guardarAjuste)} noValidate>
          <FormField id="tipo" label="Tipo de ajuste" opciones={['Entrada', 'Salida']} sinVacio
            value={a.valores.tipo} onChange={(e) => a.establecer({ tipo: e.target.value, motivo: '', detalle: '' })} />
          <FormField id="cantidad" label="Cantidad" inputMode="numeric" value={a.valores.cantidad}
            onChange={a.cambiar} onBlur={a.salir} error={a.errores.cantidad} autoFocus />
          <FormField id="motivo" label="Motivo" opciones={MOTIVOS[a.valores.tipo]} value={a.valores.motivo}
            onChange={a.cambiar} onBlur={a.salir} error={a.errores.motivo} />
          {a.valores.motivo === 'Otro' && (
            <FormField id="detalle" label="Explica el motivo" value={a.valores.detalle}
              onChange={a.cambiar} onBlur={a.salir} error={a.errores.detalle} />
          )}
          <div className="botones-modal">
            <button type="button" className="btn btn-secundario" onClick={() => setPorAjustar(null)}>Cancelar</button>
            <button type="submit" className="btn">Guardar ajuste</button>
          </div>
        </form>
      </Modal>

      {/* Modal: confirmar eliminación */}
      <Modal titulo="Eliminar producto" abierto={Boolean(porEliminar)} alCerrar={() => setPorEliminar(null)}>
        <p>¿Seguro que deseas eliminar <strong>{porEliminar?.nombre}</strong>? Esta acción no se puede deshacer.</p>
        <div className="botones-modal">
          <button type="button" className="btn btn-secundario" onClick={() => setPorEliminar(null)}>Cancelar</button>
          <button type="button" className="btn btn-peligro" onClick={eliminar}>Sí, eliminar</button>
        </div>
      </Modal>
    </section>
  );
}
