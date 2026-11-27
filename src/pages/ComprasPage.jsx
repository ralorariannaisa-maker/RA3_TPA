// Compras: registra la entrada de mercadería (cantidad, precios y fecha de vencimiento)
// y muestra el historial. Aquí se ingresan o actualizan los precios de compra y de venta.
import { useEffect, useState } from 'react';
import FormField from '../components/FormField.jsx';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import { useFormulario } from '../utils/useFormulario.js';
import { obligatorio, enteroPositivo, decimalNoNegativo, fechaVencimiento, aNumero } from '../utils/validators.js';
import { calcularCostoCompra } from '../utils/calculos.js';
import { soles, fechaHora, fechaCorta, estadoVencimiento } from '../utils/formato.js';
import { CLAVES, guardar, leer, obtenerProductos } from '../utils/storage.js';

const vacio = { productoId: '', cantidad: '', precioCompra: '', precioVenta: '', vencimiento: '' };

// Devuelve solo los campos con error
function validar(v) {
  const reglas = {
    productoId: obligatorio(v.productoId),
    cantidad: enteroPositivo(v.cantidad),
    precioCompra: decimalNoNegativo(v.precioCompra),
    precioVenta: decimalNoNegativo(v.precioVenta),
    vencimiento: fechaVencimiento(v.vencimiento),
  };
  const e = {};
  Object.keys(reglas).forEach((k) => { if (reglas[k]) e[k] = reglas[k]; });
  return e;
}

export default function ComprasPage() {
  const { mostrar } = useToast();
  const [productos, setProductos] = useState(() => obtenerProductos());
  const [compras, setCompras] = useState(() => leer(CLAVES.compras, []));
  const [modalAbierto, setModalAbierto] = useState(false);
  const f = useFormulario(vacio, validar);

  useEffect(() => { guardar(CLAVES.productos, productos); }, [productos]);
  useEffect(() => { guardar(CLAVES.compras, compras); }, [compras]);

  const abrir = () => { f.reiniciar(vacio); setModalAbierto(true); };
  const cerrar = () => setModalAbierto(false);

  // Al elegir un producto, se cargan sus precios actuales para poder editarlos
  const elegirProducto = (e) => {
    const p = productos.find((x) => String(x.id) === e.target.value);
    f.establecer({
      productoId: e.target.value,
      precioCompra: p ? String(p.precioCompra) : '',
      precioVenta: p ? String(p.precioVenta) : '',
    });
  };

  const registrarCompra = (v) => {
    const p = productos.find((x) => String(x.id) === v.productoId);
    const cantidad = Number(v.cantidad);
    const precioCompra = aNumero(v.precioCompra);
    const precioVenta = aNumero(v.precioVenta);
    const compra = {
      id: Date.now(),
      fecha: new Date().toISOString(),
      productoId: p.id,
      producto: p.nombre,
      cantidad, precioCompra, precioVenta,
      vencimiento: v.vencimiento,
      total: calcularCostoCompra(cantidad, precioCompra),
    };
    // Suma el stock y actualiza los precios del producto
    setProductos(productos.map((x) => (x.id === p.id ? { ...x, stock: x.stock + cantidad, precioCompra, precioVenta } : x)));
    setCompras([compra, ...compras]);
    mostrar('Compra registrada correctamente');
    cerrar();
  };

  const costo = calcularCostoCompra(aNumero(f.valores.cantidad), aNumero(f.valores.precioCompra));

  return (
    <section>
      <div className="encabezado-pagina">
        <h1>Compras</h1>
        <button type="button" className="btn" onClick={abrir}>Nueva compra</button>
      </div>

      <div className="tarjeta">
        <h2>Historial de compras</h2>
        {compras.length === 0 ? (
          <p className="vacio">Aún no hay compras registradas.</p>
        ) : (
          <div className="tabla-scroll">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th><th>Producto</th><th>Cantidad</th><th>P. compra</th>
                  <th>P. venta</th><th>Total</th><th>Vencimiento</th><th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {compras.map((c) => {
                  const estado = estadoVencimiento(c.vencimiento);
                  return (
                    <tr key={c.id} className={estado === 'Vigente' ? '' : 'fila-baja'}>
                      <td>{fechaHora(c.fecha)}</td>
                      <td>{c.producto}</td>
                      <td>{c.cantidad}</td>
                      <td>{soles(c.precioCompra)}</td>
                      <td>{soles(c.precioVenta)}</td>
                      <td>{soles(c.total)}</td>
                      <td>{fechaCorta(c.vencimiento)}</td>
                      <td>{estado === 'Vigente' ? estado : <span className="etiqueta">{estado}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal titulo="Nueva compra" abierto={modalAbierto} alCerrar={cerrar}>
        <form onSubmit={f.enviar(registrarCompra)} noValidate>
          <FormField id="productoId" label="Producto"
            opciones={productos.map((p) => ({ valor: String(p.id), texto: p.nombre }))}
            value={f.valores.productoId} onChange={elegirProducto} onBlur={f.salir} error={f.errores.productoId} autoFocus />
          <FormField id="cantidad" label="Cantidad comprada" inputMode="numeric" value={f.valores.cantidad}
            onChange={f.cambiar} onBlur={f.salir} error={f.errores.cantidad} />
          <div className="fila-dos">
            <FormField id="precioCompra" label="Precio de compra (S/)" inputMode="decimal" value={f.valores.precioCompra}
              onChange={f.cambiar} onBlur={f.salir} error={f.errores.precioCompra} />
            <FormField id="precioVenta" label="Precio de venta (S/)" inputMode="decimal" value={f.valores.precioVenta}
              onChange={f.cambiar} onBlur={f.salir} error={f.errores.precioVenta} />
          </div>
          <FormField id="vencimiento" label="Fecha de vencimiento" type="date" value={f.valores.vencimiento}
            onChange={f.cambiar} onBlur={f.salir} error={f.errores.vencimiento} />
          <p className="vuelto">Costo de la compra: <strong>{soles(costo)}</strong></p>
          <div className="botones-modal">
            <button type="button" className="btn btn-secundario" onClick={cerrar}>Cancelar</button>
            <button type="submit" className="btn">Registrar compra</button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
