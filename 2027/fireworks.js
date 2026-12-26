// Analytic particle paths keep the trails smooth even when the display drops a frame.
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const themes = {
  gold: ['#ffad4f', '#ffdf94', '#fff4d6', '#ff8158'],
  pink: ['#ff658a', '#ffabc5', '#fff1d4', '#ffbc61'],
  blue: ['#6d92ff', '#8ddfff', '#f3edff', '#bd87ff'],
};
const color = (hex, a) =>
  hex +
  Math.round(a * 255)
    .toString(16)
    .padStart(2, '0');
function light(hex, sharp = false) {
  const node = document.createElement('canvas');
  const n = (node.width = node.height = 64);
  const ctx = node.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#fffdf4');
  if (sharp) {
    grad.addColorStop(0.095, '#fffbe9');
    grad.addColorStop(0.16, hex);
    grad.addColorStop(0.29, color(hex, 0.35));
    grad.addColorStop(0.54, color(hex, 0.08));
  } else {
    grad.addColorStop(0.12, color(hex, 0.7));
    grad.addColorStop(0.42, color(hex, 0.21));
    grad.addColorStop(0.7, color(hex, 0.06));
  }
  grad.addColorStop(1, color(hex, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, n, n);
  return node;
}
function smoke(hex, random) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 192;
  const c = sprite.getContext('2d');
  const vapor = light(hex);
  for (let j = 0; j < 86; j++) {
    let angle = j * 2.4;
    let r = random() * 66;
    let x = Math.cos(angle) * r,
      y = Math.sin(angle) * r;
    for (let k = 0; k < 4; k++) {
      const size = (60 + random() * 30 - r * 0.4) / (1 + k * 0.55);
      c.globalAlpha = 0.12 + 0.13 * random();
      c.drawImage(vapor, 96 + x - size * 0.5, 96 + y - size * 0.5, size, size);
      x += random() * 22 - 11;
      y -= random() * 12;
    }
  }
  return sprite;
}

export function createShow(canvas, { theme = 'gold' } = {}) {
  const ctx = canvas.getContext('2d', { alpha: true });
  let seed = 0x543971;
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const between = (a, b) => a + (b - a) * rng();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const small = (navigator.hardwareConcurrency || 6) <= 4 || (navigator.deviceMemory || 6) < 4;
  const palettes = {};
  let paint;
  function setTheme(name) {
    const key = Object.prototype.hasOwnProperty.call(themes, name) ? name : 'gold';
    paint = palettes[key] ||= {
      key,
      colors: themes[key],
      bulbs: themes[key].map((c) => light(c, true)),
      halo: light(themes[key][0]),
      fog: smoke(themes[key][0], rng),
    };
  }
  setTheme(theme);

  let W = 1,
    H = 1,
    S = 1,
    px = 1;
  const flares = [],
    rockets = [],
    queue = [];
  let serial = 0,
    mode = 'intro',
    elapsed = 0,
    previous = null;
  let next = 0.14,
    side = 0,
    request = 0,
    stopped = false,
    paused = false;
  let slow = 0,
    quality = small ? 0.76 : 1;
  function size() {
    const w = canvas.clientWidth || innerWidth || 390;
    const h = canvas.clientHeight || innerHeight || 844;
    const pixel = Math.min(
      window.devicePixelRatio || 1,
      small ? 1.55 : 2.4,
      Math.sqrt((small ? 1300000 : 2600000) / (w * h))
    );
    if (W === w && H === h && px === pixel) return;
    W = w;
    H = h;
    S = Math.min(W, H * 0.93);
    px = pixel;
    canvas.width = Math.round(w * px);
    canvas.height = Math.round(h * px);
    ctx.setTransform(px, 0, 0, px, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
  }
  const stamp = (sprite, x, y, n, a) => {
    if (a < 0.008 || n <= 0) return;
    ctx.globalAlpha = Math.min(a, 1);
    ctx.drawImage(sprite, x - n * 0.5, y - n * 0.5, n, n);
  };
  // Style 0 is a long weeping willow, 1 is a round peony, 2 is a two-color palm.
  function fire(x, y, power, age = 0, style = serial++ % 3) {
    const scale = clamp(power, 0.38, 1.65);
    const willow = style === 0;
    const palm = style === 2;
    const groups = [];
    const total = Math.round((willow ? 140 : palm ? 112 : 172) * quality * Math.sqrt(scale));
    const fall = willow ? 0.057 : palm ? 0.035 : 0.029;
    const drag = willow ? 1.28 : palm ? 1.82 : 2.1;
    const lifetime = willow ? 2.5 : palm ? 1.95 : 1.62;
    const positions = Array.from({ length: 5 }, () => between(0, TAU));
    for (let layer = 0; layer < 5; layer++) {
      const center = layer === 4;
      const stars = [];
      const n = Math.round(
        total * (center ? 0.25 : layer === 0 ? 0.32 : layer === 1 ? 0.23 : layer === 2 ? 0.12 : 0.08)
      );
      const tone = (palm ? [0, 3, 1, 2, 2] : willow ? [0, 1, 2, 3, 2] : [0, 0, 1, 3, 2])[layer];
      for (let i = 0; i < n; i++) {
        const angle = ((i + rng() * 0.86) * TAU) / n + positions[layer];
        // A spherical shell: foreshortening gives a luminous edge without a flat ring.
        const z = between(-1, 1);
        const shell = Math.sqrt(1 - z * z);
        const range =
          (center
            ? between(0.2, 0.55)
            : palm
              ? between(0.6, 1.14)
              : willow
                ? between(0.72, 1.17)
                : between(0.92, 1.05)) *
          shell *
          (1 + 0.08 * z);
        const jitter = between(0.04, 0.22);
        const hue = between(0.55, 1.05);
        const end = lifetime * between(0.72, 1.22) * (center ? 0.72 : 1);
        const split = !center && rng() < (willow ? 0.14 : 0.23);
        const glints = [];
        const count = quality > 0.71 ? (willow ? 11 : 6) : 4;
        for (let j = 0; j < count; j++) glints.push([rng(), rng() - 0.5, rng() - 0.5, between(0, TAU)]);
        stars.push({
          dx: Math.cos(angle) * range,
          dy: Math.sin(angle) * range,
          speed: drag * between(0.89, 1.13),
          gravity: fall * between(0.77, 1.3),
          hue,
          end,
          angle,
          phase: between(0, TAU),
          jitter,
          glints,
          split: split ? end * between(0.32, 0.63) : 0,
          tail: (willow ? 0.98 : palm ? 0.52 : 0.35) * between(0.72, 1.2),
        });
      }
      groups.push({ tone, stars, center });
    }
    flares.push({
      x,
      y,
      size: scale * 0.384,
      age,
      lifetime,
      groups,
      pal: paint,
      willow,
      drift: between(0.009, 0.043),
    });
    while (flares.length > (small ? 5 : 8)) flares.shift();
  }
  function drawFire(shell) {
    const { age: t, pal, willow, drift, lifetime } = shell;
    const cx = W * shell.x,
      cy = H * shell.y;
    const scale = S * shell.size;
    const glow = clamp(1 - t / (lifetime + 0.3));
    const f = 1 - Math.exp(-t * 2);
    const span = scale * f;
    // Don't clip all the sparks to pure white when the shell first opens.
    const density = clamp(t * 7, 0.025, 1);
    const gravity = scale * t * t;
    stamp(pal.fog, cx + scale * drift * t * 0.7, cy + span * 0.04, span * 2.7, 0.28 * glow);
    stamp(pal.halo, cx, cy, scale * (0.86 + f * 2), 0.27 * glow);
    stamp(pal.halo, cx, cy, scale * 0.93, 1.25 * Math.exp(-t * 8));
    stamp(pal.bulbs[2], cx, cy, scale * 0.2, Math.exp(-t * 7));
    const u = clamp(S / 420, 0.76, 1.38);
    for (const group of shell.groups) {
      const { tone, center, stars } = group;
      const base = pal.colors[tone];
      const path = new Path2D(),
        ends = new Path2D(),
        debris = new Path2D(),
        glitter = new Path2D();
      for (const star of stars) {
        const { speed, dx, dy, phase, split, angle, end } = star;
        if (t > end) continue;
        const k = 1 - Math.exp(-speed * t);
        const tx = scale * dx,
          ty = scale * dy;
        const curve = star.jitter * scale * 0.055;
        const gx = scale * drift,
          gy = scale * star.gravity;
        const glide = willow ? Math.min(1, t * 0.82) : 1;
        const x = cx + tx * k + gx * t * glide + curve * Math.sin(phase + t * 2) * k;
        const y = cy + ty * k + star.gravity * gravity;
        const tailTime = Math.max(0, t - star.tail * (1 + 0.14 * Math.sin(phase + t * 3)));
        const tailK = 1 - Math.exp(-speed * tailTime);
        const x0 =
          cx + tx * tailK + gx * tailTime * glide + curve * Math.sin(phase + tailTime * 2) * tailK;
        const y0 = cy + ty * tailK + gy * tailTime * tailTime;
        const d = t - tailTime,
          m = (t + tailTime) * 0.5;
        const midK = 1 - Math.exp(-speed * m);
        const mx = cx + tx * midK + gx * m * glide + curve * Math.sin(phase + m * 2) * midK;
        const my = cy + ty * midK + gy * m * m;
        const a = clamp((end - t) * 3) * star.hue * density;
        const sparkle = Math.sin(t * 10 + phase) * 0.39 + 0.69;
        if (a > 0.13) {
          const ox = 2 * mx - (x + x0) * 0.5,
            oy = 2 * my - (y + y0) * 0.5;
          path.moveTo(x0, y0);
          path.quadraticCurveTo(ox, oy, x, y);
          if (sparkle > 0.42) {
            ends.moveTo(mx, my);
            ends.quadraticCurveTo((ox + x) / 2, (oy + y) / 2, x, y);
          }
        }
        if (a > 0.08) {
          const sz = (0.6 + 0.53 * star.hue) * u;
          for (const [b, jx, jy, ph] of star.glints) {
            const glint = Math.sin(phase + ph + t * 13);
            if (glint < -0.31) continue;
            const t0 = t - b * d;
            const k0 = 1 - Math.exp(-speed * t0);
            const width = scale * 0.04 * b;
            const xp =
              cx + tx * k0 + gx * t0 * glide + width * jx + curve * Math.sin(phase + t0 * 2) * k0;
            const yp = cy + ty * k0 + gy * t0 * t0 + width * jy;
            const dot = sz * (1 - b * 0.48) * (0.86 + 0.51 * glint);
            (glint > 0.85 ? glitter : debris).rect(xp - dot / 2, yp - dot / 2, dot, dot);
          }
          if (split && t > split && t < split + 0.65) {
            const z = (t - split) / 0.65;
            const leak = scale * 0.145 * (1 - Math.exp(-z * 2.9));
            for (let j = -1; j <= 1; j++) {
              const beta = angle + j * 0.86 + phase;
              const ex = x + leak * Math.cos(beta),
                ey = y + leak * Math.sin(beta) + scale * 0.035 * z * z;
              const n = clamp(1 - z);
              ends.moveTo(x + (ex - x) * (1 - n * 0.65), y + (ey - y) * (1 - n * 0.65));
              ends.lineTo(ex, ey);
              stamp(pal.bulbs[2], ex, ey, u * 6, n * 0.82);
            }
          }
        }
        const mag = (center ? 7 : 9) * u * (0.62 + sparkle * 0.64);
        stamp(pal.bulbs[tone], x, y, mag, a * (0.6 + sparkle * 0.6));
      }
      const alpha = clamp((lifetime * 1.16 - t) * 1.32) * density;
      ctx.strokeStyle = base;
      ctx.globalAlpha = (willow ? 0.34 : 0.24) * alpha;
      ctx.lineWidth = u * (willow ? 0.82 : 0.66);
      ctx.stroke(path);
      ctx.globalAlpha = (willow ? 0.41 : 0.32) * alpha;
      ctx.lineWidth = u * (willow ? 0.63 : 0.56);
      ctx.stroke(ends);
      ctx.globalAlpha = 0.74 * alpha;
      ctx.fillStyle = base;
      ctx.fill(debris);
      ctx.globalAlpha = 0.95 * alpha;
      ctx.fillStyle = pal.colors[2];
      ctx.fill(glitter);
    }
  }

  function launch(x = between(0.18, 0.82), y = between(0.13, 0.34), power = 1) {
    if (stopped) return;
    if (reduced.matches) {
      burst(x, y, power);
      return;
    }
    rockets.push({
      x,
      y,
      power,
      from: clamp(x + between(-0.17, 0.17), 0.12, 0.88),
      age: 0,
      dur: between(0.72, 1.12),
      pal: paint,
      nu: between(-0.028, 0.028),
    });
    if (rockets.length > 7) rockets.shift();
    wake();
  }
  function drawRocket(r) {
    const t = r.age / r.dur;
    const pos = (a) => [
      W * (r.from + (r.x - r.from) * a + r.nu * Math.sin(a * Math.PI)),
      H * (r.y + (0.85 - r.y) * Math.pow(1 - a, 1.53)),
    ];
    const [x, y] = pos(t);
    const [xo, yo] = pos(Math.max(0, t - 0.2));
    const [xm, ym] = pos(Math.max(0, t - 0.1));
    const trail = ctx.createLinearGradient(xo, yo, x, y);
    trail.addColorStop(0, color(r.pal.colors[3], 0));
    trail.addColorStop(0.72, color(r.pal.colors[1], 0.48));
    trail.addColorStop(1, '#fff3ca');
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = trail;
    ctx.lineWidth = 0.94;
    ctx.beginPath();
    ctx.moveTo(xo, yo);
    ctx.quadraticCurveTo(2 * xm - 0.5 * (xo + x), 2 * ym - 0.5 * (yo + y), x, y);
    ctx.stroke();
    for (let j = 1; j < 24; j++) {
      const a = j / 24;
      const [sx, sy] = pos(Math.max(0, t - a * 0.24));
      stamp(r.pal.bulbs[1], sx + Math.sin(j * 37 + t * 11) * 6 * a, sy + 6 * a, 7 * (1 - a), 1 - a);
    }
    stamp(r.pal.halo, x, y, 31, 0.6);
    stamp(r.pal.bulbs[2], x, y, 16, 1);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (const shell of flares) drawFire(shell);
    for (const r of rockets) drawRocket(r);
    ctx.globalAlpha = 1;
  }
  function step(dt) {
    elapsed += dt;
    for (let j = flares.length - 1; j >= 0; j--) {
      const s = flares[j];
      s.age += dt;
      if (s.age > s.lifetime * 1.25) flares.splice(j, 1);
    }
    for (let j = rockets.length - 1; j >= 0; j--) {
      const r = rockets[j];
      r.age += dt;
      if (r.age >= r.dur) {
        rockets.splice(j, 1);
        fire(r.x, r.y, r.power, r.age - r.dur);
      }
    }
    while (queue.length && queue[0][0] <= elapsed) {
      const [when, x, y, p, style] = queue.shift();
      fire(x, y, p, elapsed - when, style);
    }
    if (elapsed >= next && mode !== 'off') {
      const x = side++ % 2 ? between(0.69, 0.89) : between(0.11, 0.31);
      const y = between(0.155, 0.35);
      const power = between(0.66, 1.09);
      if (mode === 'party' || mode === 'intro') launch(x, y, power);
      else fire(x, y, mode === 'quiet' ? power * 0.74 : power);
      next =
        elapsed +
        (mode === 'quiet'
          ? between(3.2, 5.2)
          : mode === 'party'
            ? between(0.58, 1.06)
            : between(0.85, 1.28));
    }
  }
  function frame(now) {
    request = 0;
    if (paused || stopped || document.hidden) return;
    const delta = previous === null ? 0 : Math.max(0, (now - previous) / 1000);
    if (delta > 0 && delta < 1 / 64 && (small || quality < 0.76)) {
      wake();
      return;
    }
    previous = now;
    if (delta > 0.042 && delta < 0.2) slow++;
    else if (slow > 0) slow--;
    if (slow > 8) {
      quality = Math.max(0.52, quality - 0.15);
      slow = 0;
    }
    step(Math.min(0.1, delta));
    draw();
    if (flares.length || rockets.length || queue.length || mode !== 'off') wake();
    else previous = null;
  }
  function wake() {
    if (!paused && !stopped && !document.hidden && !request && !reduced.matches)
      request = requestAnimationFrame(frame);
  }
  function rest() {
    if (request) cancelAnimationFrame(request);
    request = 0;
    previous = null;
  }
  function burst(x = 0.5, y = 0.3, power = 1) {
    if (stopped) return;
    if (reduced.matches) flares.length = 0;
    fire(x, y, power, reduced.matches ? 0.7 : 0.018);
    if (reduced.matches) draw();
    else wake();
  }
  function finale() {
    if (stopped) return;
    queue.length = rockets.length = 0;
    if (reduced.matches) {
      flares.length = 0;
      fire(0.28, 0.25, 0.93, 0.83, 0);
      fire(0.74, 0.23, 0.94, 0.68, 1);
      draw();
      return;
    }
    fire(0.5, 0.285, 1.35, 0.035, 1);
    for (const [lag, x, y, p, style] of [
      [0.18, 0.15, 0.36, 0.77, 2],
      [0.36, 0.83, 0.22, 1.08, 0],
      [0.67, 0.21, 0.16, 0.8, 1],
      [1.02, 0.69, 0.35, 0.76, 2],
      [1.32, 0.32, 0.29, 1.12, 0],
      [1.72, 0.76, 0.19, 0.9, 1],
    ])
      queue.push([elapsed + lag, x, y, p, style]);
    next = elapsed + 2.21;
    wake();
  }
  function setAuto(value) {
    if (stopped || !['intro', 'quiet', 'party', 'off'].includes(value)) return;
    if (value === mode) return;
    mode = value;
    if (value === 'off') {
      rockets.length = queue.length = 0;
      if (reduced.matches) {
        flares.length = 0;
        draw();
      }
    } else {
      next = elapsed + (value === 'quiet' ? 3 : value === 'party' ? 0.55 : 0.14);
      if (!flares.length) initial();
    }
    wake();
  }
  function initial() {
    flares.length = rockets.length = queue.length = 0;
    if (mode !== 'off') {
      next = elapsed + (mode === 'quiet' ? 3 : 0.14);
      fire(0.205, 0.21, 1.11, 0.88, 0);
      fire(0.805, 0.298, 0.82, 0.48, 1);
      fire(0.697, 0.113, 0.42, 1.01, 2);
    }
    draw();
    rest();
    wake();
  }
  function onResize() {
    if (!stopped) {
      size();
      draw();
    }
  }
  function onVisible() {
    document.hidden ? rest() : wake();
  }
  const watcher = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
  size();
  initial();
  watcher?.observe(canvas);
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisible);
  reduced.addEventListener?.('change', initial);
  return {
    setTheme(name) {
      if (stopped) return;
      setTheme(name);
      for (const f of flares) f.pal = paint;
      for (const r of rockets) r.pal = paint;
      draw();
    },
    setAuto,
    burst,
    launch,
    finale,
    pause() {
      paused = true;
      rest();
    },
    resume() {
      paused = false;
      wake();
    },
    destroy() {
      stopped = true;
      rest();
      watcher?.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisible);
      reduced.removeEventListener?.('change', initial);
      flares.length = rockets.length = queue.length = 0;
      ctx.clearRect(0, 0, W, H);
    },
  };
}
