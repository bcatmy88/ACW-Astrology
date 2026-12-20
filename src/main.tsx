import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Disable pinch-to-zoom, Safari gesture zoom, trackpad/Ctrl+wheel zoom, and keyboard zoom shortcuts
const preventDefault = (e: Event) => {
  e.preventDefault();
};

document.addEventListener('gesturestart', preventDefault, {passive: false});
document.addEventListener('gesturechange', preventDefault, {passive: false});
document.addEventListener('gestureend', preventDefault, {passive: false});

document.addEventListener(
  'touchmove',
  (e: TouchEvent) => {
    if (e.touches.length > 1) {
      e.preventDefault();
    }
  },
  {passive: false},
);

document.addEventListener(
  'wheel',
  (e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
    }
  },
  {passive: false},
);

document.addEventListener('keydown', (e: KeyboardEvent) => {
  if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '-' || e.key === '=' || e.key === '0')) {
    e.preventDefault();
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
