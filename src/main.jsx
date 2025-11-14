import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';

// Suppress React Router v7 warnings
const routerConfig = {
  future: {
    v7_startTransition: true,
    v7_relativeSplatPath: true,
  },
};
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import './index.css';

console.log('EchoMeet: Starting app...');

const rootElement = document.getElementById('root');
if (!rootElement) {
  console.error('Root element not found!');
  document.body.innerHTML = '<div style="padding: 20px; color: red;">Error: Root element not found</div>';
  throw new Error('Root element not found');
}

try {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        <HashRouter future={routerConfig.future}>
          <App />
        </HashRouter>
      </ErrorBoundary>
    </React.StrictMode>
  );
  console.log('EchoMeet: App rendered successfully');
} catch (error) {
  console.error('EchoMeet: Failed to render app', error);
  rootElement.innerHTML = `
    <div style="padding: 20px; font-family: system-ui;">
      <h1 style="color: red;">Failed to load app</h1>
      <p>${error.message}</p>
      <pre style="background: #f0f0f0; padding: 10px; overflow: auto;">${error.stack}</pre>
    </div>
  `;
}
