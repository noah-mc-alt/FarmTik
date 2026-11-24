import { createFarmTikApp, type FarmTikApp } from './core/app';
import { registerModules } from './integration/registerModules';
import './integration/overlay.css';
import './integration/stream.css';

function reportBootError(error: unknown): void {
  const message = `FarmTik konnte nicht gestartet werden: ${String(error)}`;
  console.error(message, error);
  if (typeof document === 'undefined') return;
  const target = document.getElementById('farmtik-ui') ?? document.body;
  const node = document.createElement('div');
  node.setAttribute('role', 'alert');
  node.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;padding:24px;color:#f8faf9;background:#0d1512;font:14px system-ui,sans-serif;text-align:center';
  node.textContent = message;
  target.appendChild(node);
}

function bootstrap(): void {
  const app: FarmTikApp = createFarmTikApp();
  // Public registration surface for tools and future modules; the delivered
  // packages are wired explicitly by registerModules().
  (globalThis as typeof globalThis & { FarmTik?: FarmTikApp }).FarmTik = app;
  // Boss integration: wire world, gameplay and UI before the loop starts.
  registerModules(app);
  app.start().catch(reportBootError);
}

bootstrap();
