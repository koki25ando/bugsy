// Capture one page at an exact size through the Chrome DevTools Protocol.
// Real time is used on purpose: headless virtual time starves requestAnimationFrame,
// which leaves the bugs half faded in.
//   node scripts/cdp-shot.js <debug-port> <url> <out.png> <waitMs> [width height]
const [port, url, out, wait, w = 1280, h = 800] = process.argv.slice(2);
const fs = require('fs');

(async () => {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = {};
  const send = (method, params = {}) => new Promise((resolve) => {
    const i = ++id;
    pending[i] = resolve;
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending[m.id]) pending[m.id](m.result);
  };
  await new Promise((resolve) => (ws.onopen = resolve));

  await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url });
  await new Promise((resolve) => setTimeout(resolve, +wait));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  ws.close();
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
