// Rutas de la aplicación. Las pantallas internas viven dentro de Layout,
// que redirige a /login si no hay sesión.
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegistroPage from './pages/RegistroPage.jsx';
import InicioPage from './pages/InicioPage.jsx';
import ProductosPage from './pages/ProductosPage.jsx';
import ComprasPage from './pages/ComprasPage.jsx';
import VentasPage from './pages/VentasPage.jsx';
import AsistentePage from './pages/AsistentePage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/registro" element={<RegistroPage />} />
      <Route element={<Layout />}>
        <Route path="/inicio" element={<InicioPage />} />
        <Route path="/productos" element={<ProductosPage />} />
        <Route path="/compras" element={<ComprasPage />} />
        <Route path="/ventas" element={<VentasPage />} />
        <Route path="/asistente" element={<AsistentePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/inicio" replace />} />
    </Routes>
  );
}
