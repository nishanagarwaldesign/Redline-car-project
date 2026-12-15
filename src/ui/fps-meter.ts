/**
 * A frame-rate readout, shown only with ?fps=1 in the URL.
 *
 * Emulating a phone viewport on a desktop GPU says nothing useful about how
 * the page runs on a phone, so this exists to be read off an actual device.
 * It reports a one-second rolling average and the worst frame in that second,
 * because a steady 60 with an occasional 120 ms stall feels worse than the
 * average suggests.
 */
export function createFpsMeter(): ((dt: number) => void) | null {
  if (!new URLSearchParams(location.search).has('fps')) return null;

  const readout = document.createElement('div');
  readout.style.cssText =
    'position:fixed;left:8px;bottom:8px;z-index:999;padding:6px 9px;' +
    'background:#0b0c0e;color:#fff;font:12px/1.3 ui-monospace,monospace;' +
    'font-variant-numeric:tabular-nums;pointer-events:none;white-space:pre';
  document.body.append(readout);

  let frames = 0;
  let elapsed = 0;
  let worst = 0;

  return (dt: number) => {
    frames++;
    elapsed += dt;
    worst = Math.max(worst, dt);

    if (elapsed < 1) return;
    readout.textContent = `${Math.round(frames / elapsed)} fps\nworst ${Math.round(worst * 1000)} ms`;
    frames = 0;
    elapsed = 0;
    worst = 0;
  };
}
