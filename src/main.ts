import { createFarmTikApp, type FarmTikApp } from './core/app';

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
  // Public registration surface for Panko, Miso and Clover. Their entry modules
  // are discovered automatically; explicit registration also works at any time.
  (globalThis as typeof globalThis & { FarmTik?: FarmTikApp }).FarmTik = app;
  app.start().catch(reportBootError);
}

bootstrap();
