const cv = document.getElementById("falls");
const cx = cv.getContext("2d");
const countEl = document.getElementById("count");
let W = 0;
let H = 0;

function size() {
  W = cv.width = window.innerWidth;
  H = cv.height = window.innerHeight;
}
size();
window.addEventListener("resize", size);

const drops = [];
const ripples = [];
const spray = [];
let splashes = 0;
let leaps = 0;
let peeks = 0;
let crumbs = 0;
let digs = 0;

// stones are kept as fractions so they stay in place when the window changes
// wet goes from 0 (dry) to 1 (soaked); it dries slowly
const stones = [
  { fx: 0.5, fy: 0.45, fr: 0.035, wet: 0 },
  { fx: 0.43, fy: 0.62, fr: 0.03, wet: 0 }
];

// one little leaf that floats on the pool
// it drifts slowly and jiggles when drops land near it
const leaf = { x: W * 0.3, vx: 0.15, bob: 0, t: 0 };

// one small fish under the water
// jy is how deep it is under the surface (negative = in the air)
// when drops land right above it, sometimes it jumps
const SWIM_DEPTH = 22;
const fish = { x: W * 0.7, dir: -1, t: 0, jy: SWIM_DEPTH, jvy: 0, jumping: false };

// one pale crab with a hole in the little sand bank on the right
// it peeks out, walks sideways, and runs home when water lands near it
const crab = { x: W * 0.9, out: 0, state: "hide", timer: 150, dir: 1, legT: 0, pause: 0, fast: false, steps: 0 };

// tiny prints the crab leaves in the sand; they fade slowly
// fx is a fraction of the width, side makes them zig and zag
const tracks = [];

// when the crab is deep in its hole, it digs
// little bits of sand fly out of the hole and make a small heap around it
// grains are flying, heap is the sand that landed (it fades slowly)
const grains = [];
const heap = [];

// the waterline: the pool slides up the sand and slides back, again and again
// reach is how far the water is on the sand now, wet is how far the sand is still dark
const shore = { t: 0, reach: 0, wet: 0 };

// the wind: sometimes calm, sometimes a breeze, sometimes windy
// s is how strong it is now (0 to 1), it slowly goes toward target
// when it blows, the pool gets little waves and things drift to the right
const wind = { t: 0, s: 0, target: 0, timer: 300 };

// an old stump on the mossy edge, on the left
// ants live inside; they come out by a little door at the bottom
// they walk on the moss, and go home when it is windy or when you tap the stump
// when a walk ends calmly, an ant often finds a tiny crumb and carries it home
const ants = [];
for (let i = 0; i < 6; i++) {
  ants.push({ x: 0, dir: 1, inside: true, timer: 60 + i * 90, legT: 0, home: false, fast: false, sp: 0.5, carry: false });
}

function ledgeY() { return H * 0.12; }
function poolY() { return H * 0.85; }
function bankL() { return W * 0.78; }
function bankTop() { return poolY() - 6; }
function holeX() { return W * 0.9; }
function stumpX() { return W * 0.22; }
function stumpTop() { return ledgeY() - 8 - 26; }

// how high the little waves make the water at x
function waveAt(x) {
  return Math.sin(x * 0.04 - wind.t * 2) * wind.s * 2.5 +
    Math.sin(x * 0.09 - wind.t * 3.1) * wind.s * 1.2;
}

function spawn() {
  if (drops.length > 900) return;
  for (let i = 0; i < 3; i++) {
    drops.push({
      x: W * (0.46 + Math.random() * 0.08),
      y: ledgeY(),
      vx: (Math.random() - 0.5) * 0.4,
      vy: Math.random() * 0.5
    });
  }
}

function makeSpray(x) {
  const n = 1 + Math.floor(Math.random() * 2);
  for (let k = 0; k < n; k++) {
    spray.push({
      x: x,
      y: poolY(),
      vx: (Math.random() - 0.5) * 2,
      vy: -1.2 - Math.random() * 2,
      a: 0.9
    });
  }
}

function mix(a, b, t) {
  return Math.round(a + (b - a) * t);
}

function scareCrab(x, near) {
  if (crab.out > 0.3 && crab.state !== "hide" && Math.abs(crab.x - x) < near) {
    crab.state = "home";
    crab.fast = true;
  }
}

function leavePrint(every) {
  crab.steps++;
  if (crab.steps % every !== 0) return;
  // no prints right on top of the hole
  if (Math.abs(crab.x - holeX()) < 8) return;
  tracks.push({ fx: crab.x / W, a: 0.75, side: (crab.steps / every) % 2 === 0 ? 1 : -1 });
  if (tracks.length > 90) tracks.shift();
}

// the crab, deep in its hole, throws a little sand out
function flickSand() {
  const n = 1 + Math.floor(Math.random() * 3);
  const side = Math.random() < 0.5 ? -1 : 1;
  for (let k = 0; k < n; k++) {
    grains.push({
      x: holeX() + side * 3,
      y: bankTop(),
      vx: side * (0.5 + Math.random() * 1.3),
      vy: -1.4 - Math.random() * 1.3
    });
  }
  digs++;
}

function stepGrains() {
  const top = bankTop();
  for (let i = grains.length - 1; i >= 0; i--) {
    const g = grains[i];
    g.vy += 0.15;
    g.x += g.vx;
    g.y += g.vy;
    if (g.vy > 0 && g.y >= top + 1) {
      const x = Math.min(W - 2, Math.max(bankL() + 30, g.x));
      heap.push({ fx: x / W, a: 0.9, dy: Math.random() * 1.5 });
      if (heap.length > 120) heap.shift();
      grains.splice(i, 1);
    }
  }
  for (let i = heap.length - 1; i >= 0; i--) {
    heap[i].a -= 0.0006;
    if (heap[i].a <= 0) heap.splice(i, 1);
  }
}

function poke(x) {
  // a drop landed near the leaf: it bobs and gets pushed away a bit
  const dx = leaf.x - x;
  if (Math.abs(dx) < 40) {
    leaf.bob = Math.min(6, leaf.bob + 1.5);
    leaf.vx += dx > 0 ? 0.25 : -0.25;
    if (leaf.vx > 2) leaf.vx = 2;
    if (leaf.vx < -2) leaf.vx = -2;
  }
  // a drop landed right above the fish: maybe it jumps
  if (!fish.jumping && Math.abs(fish.x - x) < 20 && Math.random() < 0.02) {
    fish.jumping = true;
    fish.jvy = -5 - Math.random() * 1.2;
    leaps++;
  }
  // a drop landed near the crab: it runs home
  scareCrab(x, 60);
}

function stepWind() {
  wind.timer--;
  if (wind.timer <= 0) {
    const r = Math.random();
    if (r < 0.45) wind.target = 0;
    else if (r < 0.8) wind.target = 0.3 + Math.random() * 0.3;
    else wind.target = 0.7 + Math.random() * 0.3;
    wind.timer = 300 + Math.random() * 600;
  }
  wind.s += (wind.target - wind.s) * 0.005;
  wind.t += 0.03 + wind.s * 0.05;
}

function stepLeaf() {
  leaf.t += 0.05;
  leaf.bob *= 0.95;
  leaf.vx += (0.15 + wind.s * 0.8 - leaf.vx) * 0.01;
  leaf.x += leaf.vx;
  if (leaf.x > W + 20) leaf.x = -20;
  if (leaf.x < -20) leaf.x = W + 20;
}

function stepFish() {
  fish.t += 0.04;
  if (fish.jumping) {
    const before = fish.jy;
    fish.x += fish.dir * 1.5;
    fish.jvy += 0.15;
    fish.jy += fish.jvy;
    // it went back into the water: a big splash
    if (before < 0 && fish.jy >= 0) {
      ripples.push({ x: fish.x, r: 3, a: 0.9 });
      ripples.push({ x: fish.x, r: 1, a: 0.7 });
      makeSpray(fish.x);
      makeSpray(fish.x);
      leaf.bob = Math.min(6, leaf.bob + (Math.abs(leaf.x - fish.x) < 60 ? 3 : 0));
      scareCrab(fish.x, 90);
    }
    if (fish.jvy > 0 && fish.jy >= SWIM_DEPTH) {
      fish.jy = SWIM_DEPTH;
      fish.jvy = 0;
      fish.jumping = false;
    }
  } else {
    fish.x += fish.dir * 0.6;
    if (Math.random() < 0.003) fish.dir = -fish.dir;
  }
  if (fish.x < 20) { fish.x = 20; fish.dir = 1; }
  if (fish.x > W - 20) { fish.x = W - 20; fish.dir = -1; }
}

function stepCrab() {
  const hole = holeX();
  const lo = bankL() + 34;
  const hi = W - 12;
  if (crab.state === "hide") {
    crab.out = Math.max(0, crab.out - 0.06);
    crab.x = hole;
    // deep inside, it digs now and then
    if (crab.out === 0 && Math.random() < 0.02) flickSand();
    crab.timer--;
    if (crab.timer <= 0) {
      crab.state = "peek";
      peeks++;
    }
  } else if (crab.state === "peek") {
    crab.out += 0.015;
    if (crab.out >= 1) {
      crab.out = 1;
      crab.state = "walk";
      crab.timer = 300 + Math.random() * 400;
      crab.dir = Math.random() < 0.5 ? -1 : 1;
    }
  } else if (crab.state === "walk") {
    if (crab.pause > 0) {
      crab.pause--;
    } else {
      crab.x += crab.dir * 0.6;
      crab.legT += 0.35;
      leavePrint(14);
      if (Math.random() < 0.01) crab.dir = -crab.dir;
      if (Math.random() < 0.006) crab.pause = 30 + Math.random() * 60;
    }
    if (crab.x < lo) { crab.x = lo; crab.dir = 1; }
    if (crab.x > hi) { crab.x = hi; crab.dir = -1; }
    crab.timer--;
    if (crab.timer <= 0) crab.state = "home";
  } else if (crab.state === "home") {
    const sp = crab.fast ? 3 : 1.2;
    crab.legT += crab.fast ? 0.9 : 0.4;
    leavePrint(crab.fast ? 3 : 7);
    if (Math.abs(crab.x - hole) <= sp) {
      crab.x = hole;
      crab.state = "hide";
      crab.timer = 200 + Math.random() * 400;
      crab.fast = false;
    } else {
      crab.x += crab.x < hole ? sp : -sp;
    }
  }
}

function stepShore() {
  shore.t += 0.006;
  const s = Math.max(0, Math.sin(shore.t));
  // never all the way to the crab's hole
  const max = Math.min(30 + W * 0.05, (holeX() - bankL()) * 0.6);
  shore.reach = s * s * max;
  if (shore.reach > shore.wet) {
    shore.wet = shore.reach;
  } else {
    shore.wet = Math.max(0, shore.wet - 0.03);
  }
  const front = bankL() + shore.reach;
  // the water rubs out the prints and the sand heap it covers
  for (const t of tracks) {
    if (t.fx * W < front) t.a -= 0.03;
  }
  for (const h of heap) {
    if (h.fx * W < front) h.a -= 0.03;
  }
  // the crab steps back from the water, sideways
  if (crab.state === "walk" && crab.x < front + 12) {
    crab.x = Math.min(front + 12, W - 12);
    crab.dir = 1;
    crab.pause = 0;
    crab.legT += 0.3;
  }
}

function stepTracks() {
  for (let i = tracks.length - 1; i >= 0; i--) {
    tracks[i].a -= 0.0012;
    if (tracks[i].a <= 0) tracks.splice(i, 1);
  }
}

function stepAnts() {
  const sx = stumpX();
  const lo = W * 0.03;
  const hi = W * 0.42;
  for (const a of ants) {
    if (a.inside) {
      a.x = sx;
      // nobody comes out when it is windy
      if (wind.s < 0.6) a.timer--;
      if (a.timer <= 0) {
        a.inside = false;
        a.home = false;
        a.fast = false;
        a.carry = false;
        a.dir = Math.random() < 0.5 ? -1 : 1;
        a.timer = 200 + Math.random() * 500;
        a.sp = 0.4 + Math.random() * 0.3;
      }
      continue;
    }
    a.legT += a.fast ? 0.9 : 0.5;
    if (wind.s > 0.6) a.home = true;
    if (!a.home) {
      a.x += a.dir * a.sp;
      if (Math.random() < 0.01) a.dir = -a.dir;
      if (a.x < lo) { a.x = lo; a.dir = 1; }
      if (a.x > hi) { a.x = hi; a.dir = -1; }
      a.timer--;
      if (a.timer <= 0) {
        a.home = true;
        // a calm walk: often it found a crumb
        a.carry = Math.random() < 0.6;
      }
    } else {
      const v = a.fast ? 1.6 : 0.9;
      if (Math.abs(a.x - sx) <= v) {
        a.inside = true;
        a.fast = false;
        if (a.carry) crumbs++;
        a.carry = false;
        a.timer = 150 + Math.random() * 400;
      } else {
        a.dir = a.x < sx ? 1 : -1;
        a.x += a.dir * v;
      }
    }
  }
}

function step() {
  spawn();
  stepWind();
  const g = 0.15;
  for (const s of stones) {
    s.wet *= 0.996;
  }
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.vy += g;
    d.vx += wind.s * 0.004;
    d.x += d.vx;
    d.y += d.vy;
    for (const s of stones) {
      const sx = s.fx * W;
      const sy = s.fy * H;
      const r = s.fr * Math.min(W, H) * 2;
      const dx = d.x - sx;
      const dy = d.y - sy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < r && dist > 0) {
        const nx = dx / dist;
        const ny = dy / dist;
        d.x = sx + nx * r;
        d.y = sy + ny * r;
        const dot = d.vx * nx + d.vy * ny;
        if (dot < 0) {
          d.vx = (d.vx - 2 * dot * nx) * 0.5 + (Math.random() - 0.5) * 0.6;
          d.vy = (d.vy - 2 * dot * ny) * 0.5;
          s.wet = Math.min(1, s.wet + 0.03);
        }
      }
    }
    if (d.y > poolY() + waveAt(d.x)) {
      if (Math.random() < 0.08) {
        ripples.push({ x: d.x, r: 2, a: 0.8 });
      }
      if (Math.random() < 0.12) {
        makeSpray(d.x);
      }
      poke(d.x);
      splashes++;
      drops.splice(i, 1);
    } else if (d.x < -20 || d.x > W + 20) {
      drops.splice(i, 1);
    }
  }
  for (let i = spray.length - 1; i >= 0; i--) {
    const p = spray[i];
    p.vy += g;
    p.vx += wind.s * 0.01;
    p.x += p.vx;
    p.y += p.vy;
    p.a -= 0.01;
    if ((p.y > poolY() && p.vy > 0) || p.a <= 0) spray.splice(i, 1);
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    const rp = ripples[i];
    rp.r += 0.8;
    rp.a -= 0.015;
    if (rp.a <= 0) ripples.splice(i, 1);
  }
  stepLeaf();
  stepFish();
  stepCrab();
  stepGrains();
  stepShore();
  stepTracks();
  stepAnts();
}

function drawStump() {
  const sx = stumpX();
  const top = stumpTop();
  const base = ledgeY() - 8;
  // little roots
  cx.fillStyle = "#5a4129";
  cx.beginPath();
  cx.moveTo(sx - 22, base - 8);
  cx.lineTo(sx - 32, base + 1);
  cx.lineTo(sx - 18, base + 1);
  cx.closePath();
  cx.fill();
  cx.beginPath();
  cx.moveTo(sx + 22, base - 8);
  cx.lineTo(sx + 30, base + 1);
  cx.lineTo(sx + 18, base + 1);
  cx.closePath();
  cx.fill();
  // the trunk
  cx.fillStyle = "#6b4f33";
  cx.fillRect(sx - 22, top, 44, base - top + 2);
  // bark lines
  cx.strokeStyle = "#55402a";
  cx.lineWidth = 1;
  cx.beginPath();
  cx.moveTo(sx - 12, top + 4);
  cx.lineTo(sx - 13, base - 2);
  cx.moveTo(sx + 10, top + 5);
  cx.lineTo(sx + 12, base - 4);
  cx.stroke();
  // the top, with rings
  cx.fillStyle = "#a8845a";
  cx.beginPath();
  cx.ellipse(sx, top, 22, 5, 0, 0, Math.PI * 2);
  cx.fill();
  cx.strokeStyle = "#7a5a3a";
  cx.beginPath();
  cx.ellipse(sx, top, 14, 3.2, 0, 0, Math.PI * 2);
  cx.stroke();
  cx.beginPath();
  cx.ellipse(sx, top, 7, 1.6, 0, 0, Math.PI * 2);
  cx.stroke();
  // the ants' little door
  cx.fillStyle = "#2a1f14";
  cx.beginPath();
  cx.ellipse(sx, base - 3, 4, 3.5, 0, 0, Math.PI * 2);
  cx.fill();
}

function drawAnts() {
  const y = ledgeY() - 10;
  cx.lineWidth = 0.7;
  for (const a of ants) {
    if (a.inside) continue;
    const d = a.dir;
    cx.fillStyle = "#1a1410";
    cx.strokeStyle = "#1a1410";
    cx.beginPath();
    cx.arc(a.x - d * 2.6, y, 1.3, 0, Math.PI * 2);
    cx.arc(a.x, y, 0.9, 0, Math.PI * 2);
    cx.arc(a.x + d * 2.2, y - 0.3, 1.1, 0, Math.PI * 2);
    cx.fill();
    cx.beginPath();
    for (let k = -1; k <= 1; k++) {
      const lift = Math.sin(a.legT + k * 2) * 0.8;
      cx.moveTo(a.x + k * 1.2, y);
      cx.lineTo(a.x + k * 1.8 + lift, y + 2);
    }
    cx.stroke();
    // a tiny crumb held in front
    if (a.carry) {
      cx.fillStyle = "#e8dcb0";
      cx.beginPath();
      cx.arc(a.x + d * 4, y - 1.2, 1.1, 0, Math.PI * 2);
      cx.fill();
    }
  }
}

function drawLeaf() {
  const y = poolY() + 3 + waveAt(leaf.x) + Math.sin(leaf.t) * 1.2 - Math.abs(Math.sin(leaf.t * 4)) * leaf.bob;
  const ang = Math.sin(leaf.t * 0.7) * 0.2 + Math.sin(leaf.t * 5) * leaf.bob * 0.04 + (waveAt(leaf.x + 4) - waveAt(leaf.x - 4)) * 0.08;
  cx.save();
  cx.translate(leaf.x, y);
  cx.rotate(ang);
  cx.fillStyle = "#c9a14a";
  cx.beginPath();
  cx.ellipse(0, 0, 11, 4, 0, 0, Math.PI * 2);
  cx.fill();
  cx.strokeStyle = "#8a6a2a";
  cx.lineWidth = 1;
  cx.beginPath();
  cx.moveTo(-10, 0);
  cx.lineTo(14, -1);
  cx.stroke();
  cx.restore();
}

function drawFish() {
  let y = poolY() + fish.jy;
  let ang = 0;
  if (fish.jumping) {
    ang = Math.atan2(fish.jvy, 1.5);
  } else {
    y += Math.sin(fish.t) * 3;
    ang = Math.sin(fish.t * 2) * 0.08;
  }
  const under = y > poolY() + 2;
  cx.save();
  cx.globalAlpha = under ? 0.45 : 1;
  cx.translate(fish.x, y);
  cx.scale(fish.dir, 1);
  cx.rotate(ang);
  const wag = Math.sin(fish.t * 8) * 2;
  cx.fillStyle = "#d9824a";
  cx.beginPath();
  cx.moveTo(-8, 0);
  cx.lineTo(-15, -5 + wag);
  cx.lineTo(-15, 5 + wag);
  cx.closePath();
  cx.fill();
  cx.beginPath();
  cx.ellipse(0, 0, 10, 4.5, 0, 0, Math.PI * 2);
  cx.fill();
  cx.fillStyle = "#1d2f2a";
  cx.beginPath();
  cx.arc(5, -1, 1.2, 0, Math.PI * 2);
  cx.fill();
  cx.restore();
}

function bankPath() {
  const bl = bankL();
  const top = bankTop();
  cx.beginPath();
  cx.moveTo(bl, poolY() + 4);
  cx.quadraticCurveTo(bl + 20, top, bl + 40, top);
  cx.lineTo(W, top);
  cx.lineTo(W, poolY() + 4);
  cx.closePath();
}

function drawBank() {
  const bl = bankL();
  const top = bankTop();
  cx.fillStyle = "#b9a878";
  bankPath();
  cx.fill();
  // wet sand and the thin sheet of water that slides up and back
  cx.save();
  bankPath();
  cx.clip();
  if (shore.wet > 0.5) {
    cx.fillStyle = "rgba(90, 78, 52, 0.45)";
    cx.fillRect(bl, 0, shore.wet, H);
  }
  if (shore.reach > 1) {
    cx.fillStyle = "rgba(44, 93, 107, 0.6)";
    cx.fillRect(bl, top - 2, shore.reach, H);
    cx.fillStyle = "rgba(230, 248, 252, 0.8)";
    cx.fillRect(bl + shore.reach - 2, top - 2, 3, H);
  }
  cx.restore();
  // the crab's hole
  cx.fillStyle = "#5a4e34";
  cx.beginPath();
  cx.ellipse(holeX(), top, 7, 2, 0, 0, Math.PI * 2);
  cx.fill();
}

function drawTracks() {
  const top = bankTop();
  for (const t of tracks) {
    const x = t.fx * W;
    cx.fillStyle = "rgba(110, 96, 64, " + Math.max(0, t.a) + ")";
    cx.fillRect(x - 4, top + 2 + (t.side > 0 ? 0 : 1.5), 1.5, 1.5);
    cx.fillRect(x + 3, top + 2 + (t.side > 0 ? 1.5 : 0), 1.5, 1.5);
  }
}

function drawSand() {
  const top = bankTop();
  // the little heap: fresh dug sand is a bit lighter
  for (const h of heap) {
    cx.fillStyle = "rgba(214, 198, 150, " + Math.max(0, h.a) + ")";
    cx.fillRect(h.fx * W - 1, top - 1 + h.dy, 2, 2);
  }
  // grains in the air
  cx.fillStyle = "#d6c696";
  for (const g of grains) {
    cx.fillRect(g.x, g.y, 1.5, 1.5);
  }
}

function drawCrab() {
  if (crab.out <= 0) return;
  const top = bankTop();
  const y = top - 5 + (1 - crab.out) * 16;
  cx.save();
  cx.beginPath();
  cx.rect(0, 0, W, top + 1);
  cx.clip();
  cx.translate(crab.x, y);
  // legs
  cx.strokeStyle = "#cbbd94";
  cx.lineWidth = 1.2;
  for (let s = -1; s <= 1; s += 2) {
    for (let k = 0; k < 3; k++) {
      const lift = Math.sin(crab.legT + k * 1.3 + (s > 0 ? 0 : 1.5)) * 1.5;
      cx.beginPath();
      cx.moveTo(s * 3, 1);
      cx.lineTo(s * (7 + k * 2), 5 + lift);
      cx.stroke();
    }
  }
  // eye stalks
  cx.beginPath();
  cx.moveTo(-2, -3);
  cx.lineTo(-3, -8);
  cx.moveTo(2, -3);
  cx.lineTo(3, -8);
  cx.stroke();
  // body
  cx.fillStyle = "#e3d6b0";
  cx.beginPath();
  cx.ellipse(0, 0, 7, 4, 0, 0, Math.PI * 2);
  cx.fill();
  // claws
  cx.beginPath();
  cx.arc(-7, -2, 2, 0, Math.PI * 2);
  cx.arc(7, -2, 2.4, 0, Math.PI * 2);
  cx.fill();
  // eyes
  cx.fillStyle = "#2a2a22";
  cx.beginPath();
  cx.arc(-3, -8, 1.1, 0, Math.PI * 2);
  cx.arc(3, -8, 1.1, 0, Math.PI * 2);
  cx.fill();
  cx.restore();
}

function drawPool() {
  const py = poolY();
  cx.fillStyle = "#2c5d6b";
  cx.beginPath();
  cx.moveTo(0, H);
  for (let x = 0; x <= W + 6; x += 6) {
    cx.lineTo(x, py + waveAt(x));
  }
  cx.lineTo(W + 6, H);
  cx.closePath();
  cx.fill();
  // a thin bright line on top of the water, brighter when it is windy
  if (wind.s > 0.05) {
    cx.strokeStyle = "rgba(220, 245, 250, " + (wind.s * 0.35) + ")";
    cx.lineWidth = 1;
    cx.beginPath();
    for (let x = 0; x <= W + 6; x += 6) {
      const y = py + waveAt(x);
      if (x === 0) cx.moveTo(x, y);
      else cx.lineTo(x, y);
    }
    cx.stroke();
  }
}

function windWord() {
  if (wind.s < 0.2) return "calm";
  if (wind.s < 0.6) return "a breeze";
  return "windy";
}

function antsOut() {
  let n = 0;
  for (const a of ants) if (!a.inside) n++;
  return n;
}

function draw() {
  cx.fillStyle = "#1d2f2a";
  cx.fillRect(0, 0, W, H);

  // mossy rocks on the sides
  cx.fillStyle = "#2f4a3a";
  cx.fillRect(0, ledgeY(), W * 0.44, H);
  cx.fillRect(W * 0.56, ledgeY(), W * 0.44, H);
  cx.fillStyle = "#3d5e45";
  cx.fillRect(0, ledgeY() - 8, W, 10);

  drawStump();
  drawAnts();

  // stones: dry is light grey, wet is dark and a bit shiny
  for (const s of stones) {
    const r = s.fr * Math.min(W, H) * 2;
    const t = s.wet;
    cx.fillStyle = "rgb(" + mix(124, 70, t) + "," + mix(133, 82, t) + "," + mix(128, 80, t) + ")";
    cx.beginPath();
    cx.arc(s.fx * W, s.fy * H, r, 0, Math.PI * 2);
    cx.fill();
    cx.fillStyle = "#5f8a5a";
    cx.beginPath();
    cx.arc(s.fx * W - r * 0.2, s.fy * H - r * 0.4, r * 0.4, 0, Math.PI * 2);
    cx.fill();
    if (t > 0.2) {
      cx.fillStyle = "rgba(230, 248, 252, " + (t * 0.5) + ")";
      cx.beginPath();
      cx.arc(s.fx * W + r * 0.35, s.fy * H - r * 0.3, r * 0.12, 0, Math.PI * 2);
      cx.fill();
    }
  }

  // drops
  cx.fillStyle = "#bfe6f2";
  for (const d of drops) {
    cx.fillRect(d.x, d.y, 2, 4);
  }

  drawPool();

  drawBank();
  drawTracks();
  drawSand();
  drawCrab();
  drawFish();

  for (const rp of ripples) {
    cx.strokeStyle = "rgba(220, 245, 250, " + rp.a + ")";
    cx.lineWidth = 1;
    cx.beginPath();
    cx.ellipse(rp.x, poolY() + 6 + waveAt(rp.x), rp.r, rp.r * 0.3, 0, 0, Math.PI * 2);
    cx.stroke();
  }

  drawLeaf();

  // little jumps of water above the pool
  for (const p of spray) {
    cx.fillStyle = "rgba(230, 248, 252, " + Math.max(0, p.a) + ")";
    cx.fillRect(p.x, p.y, 2, 2);
  }

  countEl.textContent = "splashes: " + splashes + "   fish jumps: " + leaps + "   crab peeks: " + peeks + "   crab digs: " + digs + "   ants out: " + antsOut() + "   crumbs home: " + crumbs + "   wind: " + windWord();
}

function loop() {
  step();
  draw();
  requestAnimationFrame(loop);
}
loop();

cv.addEventListener("pointerdown", function (e) {
  const px = e.clientX;
  const py = e.clientY;
  // tap the stump: all the ants hurry home
  const sx = stumpX();
  if (Math.abs(px - sx) < 26 && py > stumpTop() - 8 && py < ledgeY() + 2) {
    for (const a of ants) {
      if (!a.inside) {
        a.home = true;
        a.fast = true;
      }
    }
    return;
  }
  // tap the crab: it runs home
  if (crab.out > 0.5 && crab.state !== "hide") {
    const cdx = px - crab.x;
    const cdy = py - (bankTop() - 5);
    if (cdx * cdx + cdy * cdy < 15 * 15) {
      crab.state = "home";
      crab.fast = true;
      return;
    }
  }
  for (let i = 0; i < stones.length; i++) {
    const s = stones[i];
    const r = s.fr * Math.min(W, H) * 2;
    const dx = px - s.fx * W;
    const dy = py - s.fy * H;
    if (dx * dx + dy * dy < r * r) {
      stones.splice(i, 1);
      return;
    }
  }
  if (stones.length < 12 && py > ledgeY() && py < poolY()) {
    stones.push({ fx: px / W, fy: py / H, fr: 0.02 + Math.random() * 0.02, wet: 0 });
  }
});
