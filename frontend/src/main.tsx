import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
// AdminLTE 3.2 (Bootstrap 4.6 inside), CSS only: React drives the layout.
import './vendor/adminlte/adminlte.min.css';
import './styles/adminator.css';
import './styles/workspace.css';
import './styles/theme.css'; // AdminLTE integration, must load last

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
