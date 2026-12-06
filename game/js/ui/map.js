// The situation map on the command deck: the world with the ice as it stands on that date, the lift sites, where
// the next mission is, and a small plan of the Earth, the Moon and the Ark Yard. Drawn on a 2D canvas.
import { LANDMASK } from '../data/landmask.js';

let land = null;
function landBits() {
  if (land) return land;
  const { w, h, b64 } = LANDMASK, bin = atob(b64); land = { w, h, at: (x, y) => (bin.charCodeAt((y * w + x) >> 3) >> ((y * w + x) & 7)) & 1 };
  return land;
}
// a ragged, repeatable edge for the ice, in degrees
const rag = lon => 2.2 * Math.sin(lon * 0.11) + 1.4 * Math.sin(lon * 0.37 + 1.3) + 0.8 * Math.sin(lon * 0.9 + 0.4);

// a label on a dark plate, so it reads over ice or sea
function tag(g, text, x, y, colour, left) {
  const w = g.measureText(text).width + 10, x0 = left ? x - 10 - w : x + 10;
  g.fillStyle = 'rgba(2,12,14,.82)'; g.fillRect(x0, y - 8, w, 16);
  g.fillStyle = colour; g.textAlign = 'left'; g.fillText(text, x0 + 5, y);
}

/**
 * @param {HTMLCanvasElement} cv
 * @param {object} o { ice: degrees, sites: [{name, lat, lon, state: 'next'|'used'|'ahead'}], ship: {lat, lon}|null,
 *                     where: 'earth'|'moon'|'yard', label: string, t: seconds (for the pulse) }
 */
export function drawMap(cv, o) {
  const dpr = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
  const W = cv.clientWidth || 800, H = cv.clientHeight || 300;
  if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; cv._base = null; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const inset = Math.min(260, W * 0.3), mw = W - inset - 14, mh = Math.min(H, mw / 2), my = (H - mh) / 2;
  const X = lon => (lon + 180) / 360 * mw, Y = lat => my + (90 - lat) / 180 * mh;
  // --- the world, drawn once per size and ice line
  const key = [W, H, Math.round(o.ice * 4)].join();
  if (cv._key !== key || !cv._base) {
    const b = document.createElement('canvas'); b.width = Math.round(mw * dpr); b.height = Math.round(mh * dpr);
    const bg = b.getContext('2d'), img = bg.createImageData(b.width, b.height), L = landBits();
    for (let y = 0; y < b.height; y++) {
      const lat = 90 - (y + 0.5) / b.height * 180, sy = Math.min(L.h - 1, Math.floor((y + 0.5) / b.height * L.h));
      for (let x = 0; x < b.width; x++) {
        const lon = (x + 0.5) / b.width * 360 - 180, isLand = L.at(Math.min(L.w - 1, Math.floor((x + 0.5) / b.width * L.w)), sy);
        const over = Math.abs(lat) - (o.ice + rag(lon + (lat < 0 ? 77 : 0)));      // how far inside the ice, degrees
        let r, gg, bb;
        if (over > 0) { const s = isLand ? 1 : 0.86; r = 196 * s; gg = 226 * s; bb = 232 * s; }
        else if (isLand) { const f = Math.max(0, 1 + over / 14); r = 22 + 70 * f * f; gg = 70 + 60 * f * f; bb = 66 + 70 * f * f; }
        else { r = 4; gg = 22; bb = 30; }
        const i = (y * b.width + x) * 4; img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = bb; img.data[i + 3] = 255;
      }
    }
    bg.putImageData(img, 0, 0); cv._base = b; cv._key = key;
  }
  g.clearRect(0, 0, W, H);
  g.drawImage(cv._base, 0, my, mw, mh);
  // graticule
  g.strokeStyle = 'rgba(53,245,208,.13)'; g.lineWidth = 1; g.beginPath();
  for (let lon = -150; lon <= 150; lon += 30) { g.moveTo(X(lon) + 0.5, my); g.lineTo(X(lon) + 0.5, my + mh); }
  for (let lat = -60; lat <= 60; lat += 30) { g.moveTo(0, Y(lat) + 0.5); g.lineTo(mw, Y(lat) + 0.5); }
  g.stroke();
  g.strokeStyle = 'rgba(53,245,208,.5)'; g.strokeRect(0.5, my + 0.5, mw - 1, mh - 1);
  // the ice line, both hemispheres
  g.font = '10px ui-monospace, Menlo, Consolas, monospace'; g.textBaseline = 'middle';
  for (const s of [1, -1]) {
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(0, Y(s * o.ice)); g.lineTo(mw, Y(s * o.ice)); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(`ICE LINE ${o.ice.toFixed(0)}°${s > 0 ? 'N' : 'S'}`, 6, Y(s * o.ice) + (s > 0 ? 9 : -9));
  }
  // lift sites
  const pulse = 0.5 + 0.5 * Math.sin((o.t || 0) * 4);
  for (const s of o.sites || []) {
    const x = X(s.lon), y = Y(s.lat), next = s.state === 'next';
    g.fillStyle = next ? '#ff7a2a' : s.state === 'used' ? '#35f5d0' : 'rgba(216,244,238,.55)';
    g.beginPath(); g.arc(x, y, next ? 4 : 3, 0, 6.283); g.fill();
    if (next) { g.strokeStyle = `rgba(255,122,42,${1 - pulse})`; g.beginPath(); g.arc(x, y, 5 + pulse * 10, 0, 6.283); g.stroke(); }
    if (next) tag(g, s.name.toUpperCase(), x, y - 14, '#ffb07a', x > mw * 0.6);
  }
  // the ship, for missions in Earth orbit
  if (o.ship) {
    const x = X(o.ship.lon), y = Y(o.ship.lat);
    g.strokeStyle = '#35f5d0'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.moveTo(x, y - 7); g.lineTo(x, y + 7); g.stroke();
    g.beginPath(); g.arc(x, y, 9 + pulse * 3, 0, 6.283); g.stroke(); g.lineWidth = 1;
    tag(g, 'WINDWARD', x, y + 18, '#35f5d0', x > mw * 0.6);
  }
  // --- the plan: Earth, the Moon's orbit, the Moon, the Ark Yard 60 degrees behind it (not to scale)
  const cx = mw + 14 + inset / 2, cy = H / 2 + 4, R = Math.min(inset, H) * 0.36;
  g.strokeStyle = 'rgba(53,245,208,.35)'; g.beginPath(); g.arc(cx, cy, R, 0, 6.283); g.stroke();
  const am = -0.6, ay = am + Math.PI / 3;                     // drawn clockwise on screen, so "behind" is +60 degrees
  const mx = cx + Math.cos(am) * R, myy = cy + Math.sin(am) * R, yx = cx + Math.cos(ay) * R, yy = cy + Math.sin(ay) * R;
  g.setLineDash([3, 4]); g.beginPath(); g.moveTo(cx, cy); g.lineTo(mx, myy); g.lineTo(yx, yy); g.closePath(); g.stroke(); g.setLineDash([]);
  const dot = (x, y, r, col, label, on, dx = 0, dy = -14) => {
    g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    if (on) { g.strokeStyle = `rgba(255,122,42,${1 - pulse})`; g.beginPath(); g.arc(x, y, r + 3 + pulse * 9, 0, 6.283); g.stroke(); g.strokeStyle = '#ff7a2a'; g.beginPath(); g.arc(x, y, r + 3, 0, 6.283); g.stroke(); }
    g.fillStyle = on ? '#ffb07a' : 'rgba(216,244,238,.8)'; g.textAlign = 'center'; g.fillText(label, x + dx, y + dy);
  };
  dot(cx, cy, 9, '#2a6f9a', 'EARTH', o.where === 'earth', 0, 20);
  dot(mx, myy, 5, '#b9c2c4', 'MOON', o.where === 'moon');
  dot(yx, yy, 3.5, '#35f5d0', 'ARK YARD', o.where === 'yard', 0, 16);
  g.fillStyle = 'rgba(216,244,238,.5)'; g.textAlign = 'center';
  g.fillText('384,400 KM · 60° BEHIND THE MOON', cx, cy + R + 30 > H - 6 ? H - 8 : cy + R + 30);
  g.fillText('NOT TO SCALE', cx, 10);
}
