// Record dev/demo-video.html frame by frame into an MP4.
// Called by scripts/record-demo.sh:  node record-demo.js <debug-port> <url> <out.mp4> [worker] [workers]
// Each worker replays the whole simulation but only captures its own share of frames.
// The page advances one frame per call, so a slow machine gives the same video.
// Clicks go through CDP because Bugsy only reacts to trusted pointer events.
const [port, url, out, worker = 0, workers = 1] = process.argv.slice(2);
const { spawn } = require('child_process');

(async () => {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = {};
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending[++id] = { resolve, reject };
    ws.send(JSON.stringify({ id, method, params }));
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (!m.id || !pending[m.id]) return;
    if (m.error) pending[m.id].reject(new Error(m.error.message));
    else pending[m.id].resolve(m.result);
    delete pending[m.id];
  };
  await new Promise((resolve) => (ws.onopen = resolve));
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  // 1280x720 CSS pixels at 1.5x = 1920x1080
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1.5, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url });
  await new Promise((resolve) => setTimeout(resolve, 2000));
  await evaluate('demo.ready()');
  const { fps, frames } = await evaluate('({ fps: demo.fps, frames: demo.frames })');

  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out],
    { stdio: ['pipe', 'inherit', 'inherit'] });
  const finished = new Promise((resolve, reject) => ff.on('close', (c) => (c ? reject(new Error('ffmpeg exit ' + c)) : resolve())));

  const first = Math.round((frames * worker) / workers);
  const last = Math.round((frames * (+worker + 1)) / workers);
  for (let n = 0; n < last; n++) {
    const s = await evaluate(`demo.frame(${n})`);
    if (n >= first) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      if (!ff.stdin.write(Buffer.from(shot.data, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    }
    const at = { x: s.x, y: s.y, pointerType: 'mouse' };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
    if (s.click) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...at });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...at });
    }
    // Every worker must print the same line for the same frame.
    if (s.click || n % 60 === 0) console.log(`${n} bugs=${s.bugs} ${JSON.stringify(s.at[0])}${s.click ? ' click' : ''}`);
  }
  ff.stdin.end();
  await finished;
  ws.close();
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
