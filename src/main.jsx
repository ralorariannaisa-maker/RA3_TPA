// Punto de entrada: carga los datos desde la API y monta React con HashRouter y el proveedor de avisos
import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { cargarTodo } from './utils/storage.js';
import './styles/estilos.css';

const raiz = ReactDOM.createRoot(document.getElementById('root'));

cargarTodo()
  .then(() => raiz.render(
    <React.StrictMode>
      <HashRouter>
        <ToastProvider>
          <App />
        </ToastProvider>
      </HashRouter>
    </React.StrictMode>
  ))
  .catch((e) => raiz.render(
    <div className="fondo-auth">
      <div className="tarjeta-auth" role="alert">
        <h1 className="logo">Bodeguita</h1>
        <p className="error-general">{e.message}</p>
        <p className="subtitulo">Inicia la API con <code>npm run server</code> y recarga la página.</p>
        <button type="button" className="btn btn-completo" onClick={() => location.reload()}>Reintentar</button>
      </div>
    </div>
  ));
