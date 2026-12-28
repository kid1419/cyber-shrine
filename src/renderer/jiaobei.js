(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ShrineJiaobei = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  /**
   * Pure deterministic Jiaobei (Moon Blocks / 掷筊) classification.
   * Each face is either 'flat' (阳/平面) or 'convex' (阴/凸面).
   */
  function classifyJiaobei(faceA, faceB) {
    const a = faceA === 'flat' ? 'flat' : 'convex';
    const b = faceB === 'flat' ? 'flat' : 'convex';

    if (a !== b) {
      return {
        type: 'sheng',
        title: '圣杯',
        short: '圣',
        subtitle: '一平一凸 · 神明应允',
        desc: '所求之事顺遂可行，心诚则灵。',
        tone: 'gold',
        faces: [a, b]
      };
    }
    if (a === 'flat' && b === 'flat') {
      return {
        type: 'xiao',
        title: '笑杯',
        short: '笑',
        subtitle: '两平朝上 · 笑而不答',
        desc: '神明微笑未决，或心愿尚需更明晰，可整理思绪再请示。',
        tone: 'amber',
        faces: [a, b]
      };
    }
    return {
      type: 'yin',
      title: '阴杯',
      short: '阴',
      subtitle: '两凸朝上 · 时机未到',
      desc: '此事暂不宜行或另有机缘，建议静观其变、换个角度思考。',
      tone: 'crimson',
      faces: [a, b]
    };
  }

  function randomFace(rng = Math.random) {
    return rng() < 0.5 ? 'flat' : 'convex';
  }

  function createTracker() {
    const state = {
      shengStreak: 0,
      bestStreak: 0,
      counts: { sheng: 0, xiao: 0, yin: 0 },
      history: []
    };

    return {
      getState() {
        return {
          shengStreak: state.shengStreak,
          bestStreak: state.bestStreak,
          counts: { ...state.counts },
          history: state.history.slice()
        };
      },
      record(result) {
        if (!result || !result.type) return this.getState();
        if (result.type === 'sheng') {
          state.shengStreak += 1;
          state.counts.sheng += 1;
          if (state.shengStreak > state.bestStreak) {
            state.bestStreak = state.shengStreak;
          }
        } else if (result.type === 'xiao') {
          state.shengStreak = 0;
          state.counts.xiao += 1;
        } else if (result.type === 'yin') {
          state.shengStreak = 0;
          state.counts.yin += 1;
        }
        state.history.unshift({
          type: result.type,
          title: result.title,
          short: result.short || result.title.slice(0, 1),
          tone: result.tone,
          ts: Date.now()
        });
        if (state.history.length > 10) {
          state.history.length = 10;
        }
        return this.getState();
      },
      reset() {
        state.shengStreak = 0;
        state.bestStreak = 0;
        state.counts = { sheng: 0, xiao: 0, yin: 0 };
        state.history = [];
        return this.getState();
      }
    };
  }

  /** Build classic crescent / kidney-shaped wooden moon block path centered around (0,0) */
  function traceCrescentPath(ctx, halfLen, thickness) {
    ctx.beginPath();
    // Outer sweeping arc (top)
    ctx.moveTo(-halfLen, thickness * 0.16);
    ctx.bezierCurveTo(
      -halfLen * 0.72, -thickness * 1.12,
      halfLen * 0.72, -thickness * 1.12,
      halfLen, thickness * 0.16
    );
    // Right rounded horn tip
    ctx.quadraticCurveTo(
      halfLen * 1.04, thickness * 0.56,
      halfLen * 0.78, thickness * 0.58
    );
    // Inner gentle concave curve (bottom)
    ctx.bezierCurveTo(
      halfLen * 0.34, thickness * 0.08,
      -halfLen * 0.34, thickness * 0.08,
      -halfLen * 0.78, thickness * 0.58
    );
    // Left rounded horn tip
    ctx.quadraticCurveTo(
      -halfLen * 1.04, thickness * 0.56,
      -halfLen, thickness * 0.16
    );
    ctx.closePath();
  }

  /**
   * Paint a realistic Pixar-3D-shaded crescent Moon Block.
   * rx = pitch rotation in radians (0 => flat side facing viewer, PI => convex red dome facing viewer).
   */
  function drawMoonBlock(ctx, opts) {
    const {
      x = 0,
      y = 0,
      z = 0,
      rx = Math.PI,
      rz = 0,
      scale = 1,
      halfLen = 58,
      thickness = 30
    } = opts;

    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const isFlatUp = c >= 0;
    const squashY = Math.max(0.24, Math.abs(c));
    const depthOffset = Math.abs(s) * 16 * scale;
    const edgeSign = s >= 0 ? 1 : -1;
    const liftScale = 1 + Math.min(0.42, z / 280);

    // 1. Dynamic soft floor contact shadow (shifts & blurs cleanly with airborne height z)
    ctx.save();
    ctx.translate(x + z * 0.24, y + 10 * scale + z * 0.36);
    ctx.rotate(rz);
    const shScale = Math.max(0.55, 1 - z / 380);
    const shAlpha = Math.max(0.08, 0.44 - z / 420);
    ctx.scale(scale * shScale, scale * shScale * Math.max(0.32, squashY * 0.92));
    traceCrescentPath(ctx, halfLen * 1.03, thickness * 1.04);
    ctx.fillStyle = `rgba(10, 4, 2, ${shAlpha.toFixed(3)})`;
    ctx.filter = `blur(${Math.min(18, 3 + z * 0.08).toFixed(1)}px)`;
    ctx.fill();
    ctx.restore();

    // 2. Airborne 3D wooden moon block body
    ctx.save();
    ctx.translate(x, y - z);
    ctx.rotate(rz);
    ctx.scale(scale * liftScale, scale * liftScale);

    // Extruded wooden rim thickness band visible during flip or gentle resting angle
    const rimShiftY = isFlatUp ? (5.5 + depthOffset * 0.72) : (6.5 + depthOffset * 0.72);
    ctx.save();
    ctx.translate(0, rimShiftY * edgeSign * 0.5 + 3.5);
    ctx.scale(1, squashY);
    traceCrescentPath(ctx, halfLen, thickness);
    const sideGrad = ctx.createLinearGradient(0, -thickness, 0, thickness);
    sideGrad.addColorStop(0, '#5a110c');
    sideGrad.addColorStop(0.5, '#8c2218');
    sideGrad.addColorStop(1, '#3b0906');
    ctx.fillStyle = sideGrad;
    ctx.fill();
    ctx.restore();

    // Main facing surface
    ctx.save();
    ctx.scale(1, squashY);
    traceCrescentPath(ctx, halfLen, thickness);

    if (isFlatUp) {
      // FLAT (阳面): carved pale honey/bamboo-root wood framed by crisp cinnabar lacquer lip!
      ctx.fillStyle = '#a8261a';
      ctx.fill();

      ctx.save();
      ctx.clip();
      ctx.scale(0.92, 0.87);
      traceCrescentPath(ctx, halfLen, thickness);
      const woodGrad = ctx.createLinearGradient(-halfLen, -thickness, halfLen, thickness * 0.6);
      woodGrad.addColorStop(0, '#f3dab0');
      woodGrad.addColorStop(0.45, '#e2b980');
      woodGrad.addColorStop(1, '#c38c52');
      ctx.fillStyle = woodGrad;
      ctx.fill();

      // Fine longitudinal wood grain lines
      ctx.strokeStyle = 'rgba(128, 76, 30, 0.22)';
      ctx.lineWidth = 1.25;
      for (let g = -3; g <= 3; g++) {
        ctx.beginPath();
        const gy = g * 5.2 - 5;
        ctx.moveTo(-halfLen * 0.95, gy + 5);
        ctx.bezierCurveTo(
          -halfLen * 0.3, gy - 5,
          halfLen * 0.3, gy - 4,
          halfLen * 0.95, gy + 6
        );
        ctx.stroke();
      }
      ctx.restore();

      // Subtle inner rim bevel line separating lacquer edge from flat wood core
      ctx.strokeStyle = 'rgba(72, 16, 10, 0.55)';
      ctx.lineWidth = 1.6;
      traceCrescentPath(ctx, halfLen * 0.94, thickness * 0.91);
      ctx.stroke();

      // Soft warm specular edge on top crescent lip
      ctx.strokeStyle = 'rgba(255, 240, 206, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-halfLen * 0.62, -thickness * 0.42);
      ctx.quadraticCurveTo(0, -thickness * 0.72, halfLen * 0.62, -thickness * 0.42);
      ctx.stroke();
    } else {
      // CONVEX (阴面): glossy curved cinnabar-vermilion lacquered dome with Pixar studio highlight
      const domeGrad = ctx.createRadialGradient(
        -halfLen * 0.2, -thickness * 0.38, thickness * 0.14,
        0, -thickness * 0.08, halfLen * 1.15
      );
      domeGrad.addColorStop(0, '#f0553a');
      domeGrad.addColorStop(0.28, '#d4321e');
      domeGrad.addColorStop(0.72, '#911911');
      domeGrad.addColorStop(1, '#540d08');
      ctx.fillStyle = domeGrad;
      ctx.fill();

      // Curved glossy lacquer highlight ribbon across the rounded crest
      ctx.strokeStyle = 'rgba(255, 224, 192, 0.52)';
      ctx.lineWidth = 5.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-halfLen * 0.62, -thickness * 0.18);
      ctx.bezierCurveTo(
        -halfLen * 0.26, -thickness * 0.68,
        halfLen * 0.24, -thickness * 0.70,
        halfLen * 0.58, -thickness * 0.26
      );
      ctx.stroke();

      // Crisp specular pinpoint reflection
      ctx.fillStyle = 'rgba(255, 246, 228, 0.72)';
      ctx.beginPath();
      ctx.ellipse(-halfLen * 0.26, -thickness * 0.48, 8.5, 2.8, -0.22, 0, Math.PI * 2);
      ctx.fill();

      // Subtle warm gold rim catchlight along outer edge
      ctx.strokeStyle = 'rgba(255, 196, 134, 0.32)';
      ctx.lineWidth = 1.6;
      traceCrescentPath(ctx, halfLen * 0.985, thickness * 0.975);
      ctx.stroke();
    }

    ctx.restore();
    ctx.restore();
  }

  /** Paint a crisp Retina resting pair of Moon Blocks for the side prop button beside the incense canister */
  function renderJiaobeiIcon(canvas) {
    if (!canvas) return;
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    const w = 220;
    const h = 220;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Back block tilted up showing glossy cinnabar convex lacquer
    drawMoonBlock(ctx, {
      x: 92,
      y: 120,
      z: 0,
      rx: Math.PI,
      rz: -0.58,
      scale: 0.92,
      halfLen: 58,
      thickness: 30
    });
    // Front block angled slightly forward showing warm honey-wood flat face
    drawMoonBlock(ctx, {
      x: 132,
      y: 146,
      z: 0,
      rx: 0.16,
      rz: 0.48,
      scale: 0.94,
      halfLen: 58,
      thickness: 30
    });
  }

  /** Interactive 3D Multi-Bounce Tumble Arena for the Divination Modal */
  class JiaobeiArena {
    constructor(canvas, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onBounce = callbacks.onBounce || (() => {});
      this.onLanded = callbacks.onLanded || (() => {});
      this.tracker = createTracker();

      this.width = 560;
      this.height = 270;
      this.dpr = 2;

      this.tossing = false;
      this.elapsed = 0;
      this.pendingResult = null;
      this.rafId = null;
      this.lastTs = 0;
      this.breathPhase = 0;

      // Start nestled in a welcoming default pose (one flat, one convex — showing both faces!)
      this.blocks = [
        this._makeBlock(-92, 22, 0, -0.34, 'convex'),
        this._makeBlock(92, 20, 0, 0.40, 'flat')
      ];

      this.resize();
      this.render();
      this._startIdleLoop();
    }

    _makeBlock(x, y, z, rz, face) {
      return {
        x, y, z,
        vx: 0, vy: 0, vz: 0,
        rx: face === 'flat' ? 0 : Math.PI,
        rz,
        vrx: 0, vrz: 0,
        targetFace: face,
        targetRx: face === 'flat' ? 0 : Math.PI,
        targetRz: rz,
        bounces: 0,
        settled: true
      };
    }

    resize() {
      const cw = this.canvas.clientWidth || 560;
      const ch = this.canvas.clientHeight || 270;
      this.width = Math.max(240, cw);
      this.height = Math.max(160, ch);
      this.dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
      const pw = Math.floor(this.width * this.dpr);
      const ph = Math.floor(this.height * this.dpr);
      if (this.canvas.width !== pw || this.canvas.height !== ph) {
        this.canvas.width = pw;
        this.canvas.height = ph;
      }
    }

    _startIdleLoop() {
      const tick = (ts) => {
        if (!this.lastTs) this.lastTs = ts;
        const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
        this.lastTs = ts;
        this.breathPhase += dt;
        if (this.tossing) {
          this._stepPhysics(dt);
        }
        this.render();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    destroy() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    reset() {
      this.tossing = false;
      this.pendingResult = null;
      this.blocks = [
        this._makeBlock(-92, 22, 0, -0.34, 'convex'),
        this._makeBlock(92, 20, 0, 0.40, 'flat')
      ];
      const st = this.tracker.reset();
      this.render();
      return st;
    }

    toss(forcedFaces = null) {
      if (this.tossing) return false;
      const faceA = forcedFaces ? forcedFaces[0] : randomFace();
      const faceB = forcedFaces ? forcedFaces[1] : randomFace();
      this.pendingResult = classifyJiaobei(faceA, faceB);
      this.tossing = true;
      this.elapsed = 0;

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (reduced) {
        this.blocks[0] = this._makeBlock(-86, 18, 0, -0.30 + (Math.random() - 0.5) * 0.25, faceA);
        this.blocks[1] = this._makeBlock(86, 18, 0, 0.34 + (Math.random() - 0.5) * 0.25, faceB);
        this.tossing = false;
        const res = this.pendingResult;
        this.pendingResult = null;
        const st = this.tracker.record(res);
        this.render();
        this.onLanded(res, st);
        return true;
      }

      const specs = [
        { side: -1, face: faceA },
        { side: 1, face: faceB }
      ];
      specs.forEach((sp, i) => {
        const b = this.blocks[i];
        const spins = 3 + Math.floor(Math.random() * 2);
        const endAngle = (sp.face === 'flat' ? 0 : Math.PI) + spins * Math.PI * 2;
        b.x = sp.side * (36 + Math.random() * 14);
        b.y = 42;
        b.z = 12;
        b.vx = sp.side * (55 + Math.random() * 65);
        b.vy = -(22 + Math.random() * 30);
        b.vz = 330 + Math.random() * 55;
        b.rx = Math.random() * Math.PI * 0.5;
        b.rz = (Math.random() - 0.5) * 1.4;
        b.vrx = (endAngle - b.rx) / 1.15;
        b.vrz = sp.side * (2.6 + Math.random() * 2.2);
        b.targetFace = sp.face;
        b.targetRx = sp.face === 'flat' ? 0 : Math.PI;
        b.targetRz = sp.side * (0.28 + Math.random() * 0.42);
        b.bounces = 0;
        b.settled = false;
      });
      return true;
    }

    _stepPhysics(dt) {
      this.elapsed += dt;
      const gravity = 1480;
      let allSettled = true;

      for (let i = 0; i < this.blocks.length; i++) {
        const b = this.blocks[i];
        if (b.settled) continue;

        b.vz -= gravity * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.rx += b.vrx * dt;
        b.rz += b.vrz * dt;

        // Keep gently inside wooden mat bounds
        const maxX = this.width * 0.31;
        if (b.x < -maxX) { b.x = -maxX; b.vx = Math.abs(b.vx) * 0.6; }
        if (b.x > maxX) { b.x = maxX; b.vx = -Math.abs(b.vx) * 0.6; }
        if (b.y < -34) { b.y = -34; b.vy = Math.abs(b.vy) * 0.5; }
        if (b.y > 46) { b.y = 46; b.vy = -Math.abs(b.vy) * 0.5; }

        if (b.z <= 0) {
          b.z = 0;
          b.bounces += 1;
          const speed = Math.abs(b.vz);
          if (speed > 75 && b.bounces <= 4) {
            const intensity = Math.min(1, speed / 420);
            this.onBounce(intensity, 0.92 + i * 0.14 + Math.random() * 0.08);
            b.vz = speed * (0.44 - b.bounces * 0.05);
            b.vx *= 0.64;
            b.vy *= 0.64;
            b.vrx *= 0.42;
            b.vrz *= 0.52;
          } else {
            b.vz = 0;
            b.vx *= 0.80;
            b.vy *= 0.80;
            b.vrz *= 0.72;
            // Smoothly settle rx to exact target flat (0) or convex (PI) orientation
            const diff = Math.atan2(Math.sin(b.targetRx - b.rx), Math.cos(b.targetRx - b.rx));
            b.rx += diff * Math.min(1, dt * 14);
            b.vrx = 0;
            if (Math.abs(diff) < 0.025 && Math.hypot(b.vx, b.vy) < 8) {
              b.rx = b.targetRx;
              b.vx = 0;
              b.vy = 0;
              b.settled = true;
            }
          }
        }

        if (!b.settled) allSettled = false;
      }

      // Soft horizontal separation so landed blocks never overlap awkwardly
      const [a, b] = this.blocks;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = 148;
      if (dist > 0.01 && dist < minDist) {
        const push = (minDist - dist) * 0.5 * Math.min(1, dt * 10);
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }

      if (allSettled || this.elapsed > 1.75) {
        this.blocks.forEach((bl) => {
          bl.z = 0;
          bl.rx = bl.targetRx;
          bl.settled = true;
        });
        this.tossing = false;
        const res = this.pendingResult;
        this.pendingResult = null;
        if (res) {
          const st = this.tracker.record(res);
          this.onLanded(res, st);
        }
      }
    }

    render() {
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);

      const cx = this.width * 0.5;
      const cy = this.height * 0.56;

      // Subtle warm wooden temple mat radial ground illumination
      const matGrad = ctx.createRadialGradient(cx, cy + 16, 18, cx, cy + 16, this.width * 0.44);
      matGrad.addColorStop(0, 'rgba(234, 185, 92, 0.16)');
      matGrad.addColorStop(0.55, 'rgba(138, 62, 34, 0.10)');
      matGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = matGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 16, this.width * 0.46, this.height * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle concentric golden mat guide ring
      ctx.strokeStyle = 'rgba(242, 198, 108, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 18, this.width * 0.36, this.height * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Sort by height z so higher airborne block renders on top cleanly
      const order = this.blocks.slice().sort((p, q) => p.z - q.z);
      const bob = this.tossing ? 0 : Math.sin(this.breathPhase * 2.2) * 1.4;
      const blockScale = Math.max(0.84, Math.min(1.08, this.width / 540));

      for (const bl of order) {
        drawMoonBlock(ctx, {
          x: cx + bl.x,
          y: cy + bl.y,
          z: bl.z + (this.tossing ? 0 : bob),
          rx: bl.rx,
          rz: bl.rz,
          scale: blockScale,
          halfLen: 58,
          thickness: 30
        });
      }
    }
  }

  return {
    classifyJiaobei,
    randomFace,
    createTracker,
    drawMoonBlock,
    renderJiaobeiIcon,
    JiaobeiArena
  };
});
