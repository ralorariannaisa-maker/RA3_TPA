// Punto de venta: buscador + carrito + totales + pago, y historial de ventas
import { useEffect, useState } from 'react';
import FormField from '../components/FormField.jsx';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import { aNumero, cantidadVenta, montoOpcional, porcentaje } from '../utils/validators.js';
import {
  calcularSubtotal, calcularDescuento, calcularTotal, calcularIgv,
  calcularVuelto, calcularPagado, calcularGanancia, tieneStockBajo,
} from '../utils/calculos.js';
import { soles, fechaHora } from '../utils/formato.js';
import { CLAVES, guardar, leer, obtenerProductos } from '../utils/storage.js';

export default function VentasPage() {
  const { mostrar } = useToast();
  const [productos, setProductos] = useState(() => obtenerProductos());
  const [ventas, setVentas] = useState(() => leer(CLAVES.ventas, []));
  const [busqueda, setBusqueda] = useState('');
  const [carrito, setCarrito] = useState([]);
  const [descuentoTxt, setDescuentoTxt] = useState('0');
  const [efectivoTxt, setEfectivoTxt] = useState('');
  const [digitalTxt, setDigitalTxt] = useState('');
  const [tocado, setTocado] = useState({});
  const [intento, setIntento] = useState(false);
  const [verFormulas, setVerFormulas] = useState(false);

  useEffect(() => { guardar(CLAVES.productos, productos); }, [productos]);
  useEffect(() => { guardar(CLAVES.ventas, ventas); }, [ventas]);

  const filtrados = productos.filter((p) =>
    p.nombre.toLowerCase().includes(busqueda.trim().toLowerCase())
  );
  const stockDe = (id) => productos.find((p) => p.id === id)?.stock ?? 0;

  // Agrega 1 unidad al carrito (valida contra el stock)
  const agregar = (p) => {
    const enCarrito = carrito.find((c) => c.id === p.id);
    const nueva = (enCarrito ? enCarrito.cantidad : 0) + 1;
    const error = cantidadVenta(nueva, p.stock);
    if (error) { mostrar(error, 'error'); return; }
    if (enCarrito) {
      setCarrito(carrito.map((c) => (c.id === p.id ? { ...c, cantidad: nueva } : c)));
    } else {
      setCarrito([...carrito, { id: p.id, nombre: p.nombre, precio: p.precioVenta, precioCompra: p.precioCompra, cantidad: 1 }]);
    }
  };

  // Botones + y -
  const cambiarCantidad = (id, delta) => {
    const item = carrito.find((c) => c.id === id);
    const nueva = item.cantidad + delta;
    if (nueva < 1) return;
    const error = cantidadVenta(nueva, stockDe(id));
    if (error) { mostrar(error, 'error'); return; }
    setCarrito(carrito.map((c) => (c.id === id ? { ...c, cantidad: nueva } : c)));
  };

  const quitar = (id) => setCarrito(carrito.filter((c) => c.id !== id));

  // Cálculos en vivo
  const errDescuento = porcentaje(descuentoTxt);
  const pct = errDescuento ? 0 : aNumero(descuentoTxt);
  const subtotal = calcularSubtotal(carrito);
  const descuento = calcularDescuento(subtotal, pct);
  const total = calcularTotal(subtotal, descuento);
  const { igv } = calcularIgv(total);

  // Pago combinado: efectivo + Yape/Plin (cada monto es opcional)
  const errEfectivo = montoOpcional(efectivoTxt);
  const errDigital = montoOpcional(digitalTxt);
  const efectivo = errEfectivo ? 0 : aNumero(efectivoTxt);
  const digital = errDigital ? 0 : aNumero(digitalTxt);
  const pagado = calcularPagado(efectivo, digital);

  let errPago = '';
  if (!errEfectivo && !errDigital) {
    if (digital > total) errPago = 'El pago con Yape/Plin no puede ser mayor que el total';
    else if (pagado < total) errPago = `El monto pagado es menor que el total (${soles(total)})`;
  }
  const hayErrorPago = Boolean(errEfectivo || errDigital || errPago);
  // El vuelto solo sale del efectivo (el pago digital nunca supera el total)
  const vuelto = hayErrorPago ? 0 : calcularVuelto(pagado, total);
  const metodo = efectivo > 0 && digital > 0 ? 'Efectivo + Yape/Plin' : digital > 0 ? 'Yape/Plin' : 'Efectivo';

  // Muestra el error solo si el campo fue tocado o se intentó confirmar
  const ver = (campo, error) => (tocado[campo] || intento ? error : '');
  const marcar = (campo) => () => setTocado({ ...tocado, [campo]: true });

  const confirmar = () => {
    setIntento(true);
    if (carrito.length === 0) { mostrar('Agrega productos al carrito', 'error'); return; }
    if (errDescuento) { mostrar('Revisa el descuento', 'error'); return; }
    if (errEfectivo || errDigital) { mostrar('Revisa los montos de pago', 'error'); return; }
    if (errPago) { mostrar(errPago, 'error'); return; }

    const venta = {
      id: Date.now(),
      fecha: new Date().toISOString(),
      items: carrito,
      subtotal, descuentoPct: pct, descuento, total, igv,
      metodo,
      pagoEfectivo: efectivo,
      pagoDigital: digital,
      vuelto,
      ganancia: calcularGanancia(carrito),
    };

    // Descuenta el stock de cada producto vendido
    setProductos(productos.map((p) => {
      const item = carrito.find((c) => c.id === p.id);
      return item ? { ...p, stock: p.stock - item.cantidad } : p;
    }));
    setVentas([venta, ...ventas]);
    setCarrito([]);
    setDescuentoTxt('0');
    setEfectivoTxt('');
    setDigitalTxt('');
    setTocado({});
    setIntento(false);
    mostrar('Venta registrada correctamente');
  };

  return (
    <section>
      <div className="encabezado-pagina">
        <h1>Ventas</h1>
        <button type="button" className="btn btn-ambar" onClick={() => setVerFormulas(true)}>¿Cómo se calcula?</button>
      </div>

      <div className="rejilla-venta">
        {/* Catálogo */}
        <div className="tarjeta">
          <h2>Productos</h2>
          <div className="campo">
            <label htmlFor="buscarVenta">Buscar producto</label>
            <input id="buscarVenta" type="search" placeholder="Escribe un nombre..."
              value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </div>
          <ul className="lista-productos">
            {filtrados.map((p) => (
              <li key={p.id}>
                <button type="button" className="producto-btn" onClick={() => agregar(p)} disabled={p.stock === 0}>
                  <span>{p.nombre}</span>
                  <span className="producto-detalle">
                    {soles(p.precioVenta)} · stock {p.stock}
                    {tieneStockBajo(p.stock, p.stockMin) && <span className="etiqueta">Stock bajo</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {filtrados.length === 0 && <p className="vacio">No se encontraron productos.</p>}
        </div>

        {/* Carrito y pago */}
        <div className="tarjeta">
          <h2>Carrito</h2>
          {carrito.length === 0 ? (
            <p className="vacio">Haz clic en un producto para agregarlo.</p>
          ) : (
            <ul className="carrito">
              {carrito.map((c) => (
                <li key={c.id}>
                  <div className="carrito-nombre">
                    <strong>{c.nombre}</strong>
                    <span>{soles(c.precio)} c/u</span>
                  </div>
                  <div className="cantidad">
                    <button type="button" className="btn btn-secundario btn-chico" onClick={() => cambiarCantidad(c.id, -1)} aria-label={`Quitar una unidad de ${c.nombre}`}>−</button>
                    <span aria-live="polite">{c.cantidad}</span>
                    <button type="button" className="btn btn-secundario btn-chico" onClick={() => cambiarCantidad(c.id, 1)} aria-label={`Agregar una unidad de ${c.nombre}`}>+</button>
                  </div>
                  <strong className="carrito-importe">{soles(c.precio * c.cantidad)}</strong>
                  <button type="button" className="btn btn-peligro btn-chico" onClick={() => quitar(c.id)}>Quitar</button>
                </li>
              ))}
            </ul>
          )}

          <FormField id="descuento" label="Descuento (%)" inputMode="decimal" value={descuentoTxt}
            onChange={(e) => setDescuentoTxt(e.target.value)} onBlur={marcar('descuento')}
            error={ver('descuento', errDescuento)} />

          <dl className="totales">
            <div><dt>Subtotal</dt><dd>{soles(subtotal)}</dd></div>
            <div><dt>Descuento ({pct} %)</dt><dd>− {soles(descuento)}</dd></div>
            <div><dt>IGV incluido (18 %)</dt><dd>{soles(igv)}</dd></div>
            <div className="total"><dt>Total</dt><dd>{soles(total)}</dd></div>
          </dl>

          <fieldset className="pago">
            <legend>Pago (puedes combinar métodos)</legend>
            <FormField id="efectivo" label="Efectivo (S/)" inputMode="decimal" value={efectivoTxt}
              onChange={(e) => setEfectivoTxt(e.target.value)} onBlur={marcar('efectivo')}
              error={ver('efectivo', errEfectivo)} />
            <FormField id="digital" label="Yape/Plin (S/)" inputMode="decimal" value={digitalTxt}
              onChange={(e) => setDigitalTxt(e.target.value)} onBlur={marcar('digital')}
              error={ver('digital', errDigital)} />
            {(tocado.efectivo || tocado.digital || intento) && errPago && (
              <small className="error" role="alert">{errPago}</small>
            )}
          </fieldset>
          <p className="vuelto">Pagado: <strong>{soles(pagado)}</strong> · Vuelto: <strong>{soles(vuelto)}</strong></p>

          <button type="button" className="btn btn-completo" onClick={confirmar}>Confirmar venta</button>
        </div>
      </div>

      {/* Historial */}
      <div className="tarjeta">
        <h2>Historial de ventas</h2>
        {ventas.length === 0 ? (
          <p className="vacio">Aún no hay ventas registradas.</p>
        ) : (
          <div className="tabla-scroll">
            <table>
              <thead>
                <tr><th>Fecha</th><th>Total</th><th>Método de pago</th></tr>
              </thead>
              <tbody>
                {ventas.map((v) => (
                  <tr key={v.id}>
                    <td>{fechaHora(v.fecha)}</td>
                    <td>{soles(v.total)}</td>
                    <td>{v.metodo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal con las fórmulas */}
      <Modal titulo="¿Cómo se calcula?" abierto={verFormulas} alCerrar={() => setVerFormulas(false)}>
        <ul className="formulas">
          <li><strong>Subtotal</strong> = suma(precio × cantidad)</li>
          <li><strong>Descuento</strong> = subtotal × (porcentaje ÷ 100)</li>
          <li><strong>Total</strong> = subtotal − descuento</li>
          <li><strong>Base imponible</strong> = total ÷ 1.18</li>
          <li><strong>IGV incluido (18 %)</strong> = total − base imponible</li>
          <li><strong>Pagado</strong> = efectivo + Yape/Plin</li>
          <li><strong>Vuelto</strong> = pagado − total</li>
          <li><strong>Ganancia</strong> = suma((precio de venta − precio de compra) × cantidad)</li>
          <li><strong>Margen (%)</strong> = (precio de venta − precio de compra) ÷ precio de compra × 100</li>
          <li><strong>Stock bajo</strong> cuando stock ≤ stock mínimo</li>
        </ul>
        <div className="botones-modal">
          <button type="button" className="btn" onClick={() => setVerFormulas(false)}>Entendido</button>
        </div>
      </Modal>
    </section>
  );
}
