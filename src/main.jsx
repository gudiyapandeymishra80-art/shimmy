
window.addEventListener('error', (e) => {
  let box = document.getElementById('__shimmyErrBox');
  if (!box) {
    box = document.createElement('pre');
    box.id = '__shimmyErrBox';
    box.style.cssText = 'position:fixed;inset:12px;z-index:99999;background:rgba(15,23,42,.95);color:#f87171;padding:14px;border-radius:10px;border:1px solid #ef4444;font-size:12px;white-space:pre-wrap;overflow:auto;';
    document.body.appendChild(box);
  }
  box.textContent += 'ERROR: ' + (e.message || e) + '\n@ ' + (e.filename || '') + ':' + (e.lineno || '') + '\n\n';
});
window.addEventListener('unhandledrejection', (e) => {
  let box = document.getElementById('__shimmyErrBox');
  if (!box) {
    box = document.createElement('pre');
    box.id = '__shimmyErrBox';
    box.style.cssText = 'position:fixed;inset:12px;z-index:99999;background:rgba(15,23,42,.95);color:#f87171;padding:14px;border-radius:10px;border:1px solid #ef4444;font-size:12px;white-space:pre-wrap;overflow:auto;';
    document.body.appendChild(box);
  }
  box.textContent += 'PROMISE: ' + (e.reason?.stack || e.reason || e) + '\n\n';
});
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
