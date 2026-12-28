(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ShrineIncense = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const FOOT_HEIGHT = 15;
  const FULL_BODY_HEIGHT = 56;

  /**
   * Pure deterministic math calculating physical incense burning progress.
   * Safe to import in Node unit tests and browser renderer.
   */
  function computeIncenseProgress(incenseState, nowMs = Date.now()) {
    if (!incenseState || !incenseState.active) {
      return {
        hasIncense: false,
        progress: 0,
        remainingRatio: 0,
        remainingMs: 0,
        isBurnedOut: false,
        sticks: []
      };
    }

    const durationMs = Math.max(1000, Number(incenseState.durationMs) || 3600000);
    const elapsedMs = Math.max(0, Number(nowMs) - Number(incenseState.litAt || nowMs));
    const progress = Math.max(0, Math.min(1, elapsedMs / durationMs));
    const remainingRatio = 1 - progress;
    const remainingMs = Math.max(0, durationMs - elapsedMs);
    const isBurnedOut = progress >= 1;

    const rawSticks = Array.isArray(incenseState.sticks) && incenseState.sticks.length
      ? incenseState.sticks
      : [
          { xOffset: -14, angle: -0.068, lengthFactor: 0.96, seed: 1 },
          { xOffset: 0, angle: 0.005, lengthFactor: 1.0, seed: 2 },
          { xOffset: 14, angle: 0.072, lengthFactor: 0.975, seed: 3 }
        ];

    const ashCycles = 12;
    const sticks = rawSticks.map((s, idx) => {
      const lenFactor = Number(s.lengthFactor) || 1;
      const bodyMax = FULL_BODY_HEIGHT * lenFactor;
      const bodyHeight = Math.max(0, bodyMax * remainingRatio);
      const totalHeightFromAsh = FOOT_HEIGHT + bodyHeight;
      const ashPhase = (progress * ashCycles + idx * 0.27) % 1;
      const ashLength = isBurnedOut ? 0 : 3 + ashPhase * 11;
      const ashDropCount = Math.floor(progress * ashCycles + idx * 0.27);
      const curlDir = ((s.seed || idx) % 2 === 0 ? 1 : -1);

      return {
        index: idx,
        xOffset: Number(s.xOffset) || 0,
        angle: Number(s.angle) || 0,
        seed: Number(s.seed) || idx,
        footHeight: FOOT_HEIGHT,
        bodyHeight,
        bodyMax,
        totalHeightFromAsh,
        ashLength,
        ashDropCount,
        curlDir,
        isLit: !isBurnedOut
      };
    });

    return {
      hasIncense: true,
      progress,
      remainingRatio,
      remainingMs,
      isBurnedOut,
      sticks
    };
  }

  function formatRemainingTime(remainingMs) {
    const totalSec = Math.ceil(Math.max(0, remainingMs) / 1000);
    if (totalSec <= 0) return '已燃尽';
    if (totalSec < 60) return `${totalSec} 秒`;
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    if (mins < 60) {
      return secs > 0 && mins < 10 ? `${mins} 分 ${secs} 秒` : `${mins} 分钟`;
    }
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return remMins > 0 ? `${hrs} 小时 ${remMins} 分钟` : `${hrs} 小时`;
  }

  class IncenseRenderer {
    constructor(canvas, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onAudioLight = callbacks.onAudioLight || (() => {});
      this.onAudioInsert = callbacks.onAudioInsert || (() => {});
      this.onCeremonyComplete = callbacks.onCeremonyComplete || (() => {});
      // WebGL2 integration callbacks (receive normalized viewport coords [0..1], top-left origin!)
      this.onFlameUpdate = callbacks.onFlameUpdate || (() => {});
      this.onFlameClear = callbacks.onFlameClear || (() => {});
      this.onSparkBurst = callbacks.onSparkBurst || (() => {});
      this.onInsertBurst = callbacks.onInsertBurst || (() => {});
      this.onEmberSmoke = callbacks.onEmberSmoke || (() => {});

      this.censerEl = callbacks.censerEl || (typeof document !== 'undefined' ? document.getElementById('censer-front') : null);
      this.packEl = callbacks.packEl || (typeof document !== 'undefined' ? document.getElementById('incense-pack') : null);

      this.width = 1280;
      this.height = 720;
      this.dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);

      this.censerAshX = 640;
      this.censerAshY = 560;
      this.packOriginX = 1040;
      this.packOriginY = 500;
      this.stickScale = 1.85;

      this.incenseState = null;
      this.ceremony = null;
      this.bounce = 0;

      // Subtle local 2D fallback smoke & falling ash
      this.smokePuffs = [];
      this.ashParticles = [];
      this.lastDropCounts = [0, 0, 0];
      this.fluidSmokeTimer = 0;

      this.resize();
    }

    resize() {
      const cw = this.canvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280);
      const ch = this.canvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720);
      this.width = Math.max(1, cw);
      this.height = Math.max(1, ch);
      this.dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
      const physW = Math.floor(this.width * this.dpr);
      const physH = Math.floor(this.height * this.dpr);
      if (this.canvas.width !== physW || this.canvas.height !== physH) {
        this.canvas.width = physW;
        this.canvas.height = physH;
      }
      this.syncAnchors();
    }

    /** Live viewport sync so sticks stay locked to the screen-hugging foreground censer during parallax */
    syncAnchors() {
      if (this.censerEl) {
        const cr = this.censerEl.getBoundingClientRect();
        if (cr.width > 20 && cr.height > 20) {
          this.censerAshX = cr.left + cr.width * 0.5;
          this.censerAshY = cr.top + cr.height * 0.1026;
          this.stickScale = Math.max(1.25, Math.min(2.35, cr.width / 410));
        }
      }
      if (this.packEl) {
        const pr = this.packEl.getBoundingClientRect();
        if (pr.width > 10 && pr.height > 10) {
          this.packOriginX = pr.left + pr.width * 0.5;
          this.packOriginY = pr.top + pr.height * 0.28;
        }
      }
    }

    /** Logical canvas coordinates are now true viewport CSS pixels */
    toViewportNorm(lx, ly) {
      return {
        nx: lx / Math.max(1, this.width),
        ny: ly / Math.max(1, this.height)
      };
    }

    setState(incenseState) {
      this.incenseState = incenseState;
      const calc = computeIncenseProgress(incenseState, Date.now());
      this.lastDropCounts = calc.hasIncense ? calc.sticks.map((s) => s.ashDropCount) : [0, 0, 0];
      if (!incenseState || !this.ceremony) {
        this.onFlameClear();
      }
    }

    startLightingCeremony(newIncenseState) {
      this.incenseState = newIncenseState;
      this.ceremony = {
        elapsed: 0,
        litAudioPlayed: false,
        insertAudioPlayed: false,
        done: false
      };
      this.lastDropCounts = [0, 0, 0];
    }

    isAnimating() {
      return Boolean(this.ceremony && !this.ceremony.done);
    }

    spawnFallingAsh(x, y) {
      for (let i = 0; i < 4; i++) {
        this.ashParticles.push({
          x: x + (Math.random() - 0.5) * 4,
          y: y + (Math.random() - 0.5) * 3,
          vx: (Math.random() - 0.5) * 18,
          vy: 14 + Math.random() * 22,
          life: 1.1 + Math.random() * 0.7,
          age: 0,
          r: 1.4 + Math.random() * 1.6
        });
      }
    }

    updateAndDraw(dt, nowMs = Date.now(), useFluidSmoke = true) {
      this.syncAnchors();
      const ctx = this.ctx;
      const sx = this.canvas.width / this.width;
      const sy = this.canvas.height / this.height;
      ctx.setTransform(sx, 0, 0, sy, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);

      const t = nowMs * 0.001;
      const s = this.stickScale;
      const calc = computeIncenseProgress(this.incenseState, nowMs);

      if (this.ceremony && !this.ceremony.done) {
        this.updateAndDrawCeremony(ctx, dt, t, calc);
      } else if (calc.hasIncense) {
        this.onFlameClear();
        if (this.bounce > 0.001) {
          this.bounce *= Math.pow(0.08, dt);
        } else {
          this.bounce = 0;
        }
        const bounceY = Math.sin(this.bounce * Math.PI * 3) * this.bounce * 5 * s;

        this.fluidSmokeTimer += dt;
        const shouldEmitFluid = useFluidSmoke && this.fluidSmokeTimer >= 0.095;
        if (shouldEmitFluid) this.fluidSmokeTimer = 0;

        for (const stick of calc.sticks) {
          const baseX = this.censerAshX + stick.xOffset * s * 1.45;
          const baseY = this.censerAshY + bounceY;
          const tip = this.drawStick(ctx, baseX, baseY, stick, t, stick.isLit, 0);

          if (stick.isLit) {
            if (stick.ashDropCount > (this.lastDropCounts[stick.index] || 0)) {
              this.spawnFallingAsh(tip.x, tip.y);
              this.lastDropCounts[stick.index] = stick.ashDropCount;
            }
            if (shouldEmitFluid) {
              const vp = this.toViewportNorm(tip.x, tip.y - 3 * s);
              this.onEmberSmoke(vp.nx, vp.ny);
            } else if (!useFluidSmoke && Math.random() < dt * 10) {
              this.smokePuffs.push({
                x: tip.x + (Math.random() - 0.5) * 2.5 * s,
                y: tip.y - 3 * s,
                vx: ((Math.random() - 0.5) * 8 + Math.sin(t * 1.4 + stick.index) * 5) * s,
                vy: -(24 + Math.random() * 18) * s,
                age: 0,
                life: 2.8 + Math.random() * 1.2,
                size: (3.5 + Math.random() * 3.0) * s,
                phase: Math.random() * Math.PI * 2
              });
            }
          }
        }
      }

      if (!useFluidSmoke) {
        this.updateAndDrawSmoke(ctx, dt, t);
      } else {
        this.smokePuffs.length = 0;
      }
      this.updateAndDrawAsh(ctx, dt);
      return calc;
    }

    updateAndDrawCeremony(ctx, dt, t, calc) {
      const c = this.ceremony;
      c.elapsed += dt;
      const e = c.elapsed;
      const s = this.stickScale;

      // Stage 1 (0 - 0.62s): 3 sticks lift from distant right-side pack & glide over giant foreground censer
      // Stage 2 (0.62 - 1.58s): WebGL2 Volumetric Perlin-Noise Sacred Fire sweeps across all 3 tips!
      // Stage 3 (1.58 - 2.18s): 3 lit sticks descend neatly into the foreground bronze censer ash mound
      const hoverY = this.censerAshY - 125 * s;

      if (e >= 0.62 && !c.litAudioPlayed) {
        c.litAudioPlayed = true;
        this.onAudioLight();
      }
      if (e >= 2.02 && !c.insertAudioPlayed) {
        c.insertAudioPlayed = true;
        this.onAudioInsert();
      }

      let baseXCenter = this.censerAshX;
      let baseYCenter = hoverY;
      let extraAngle = 0;

      if (e < 0.62) {
        const p = 1 - Math.pow(1 - e / 0.62, 3);
        baseXCenter = this.packOriginX + (this.censerAshX - this.packOriginX) * p;
        baseYCenter = this.packOriginY + (hoverY - this.packOriginY) * p - Math.sin(p * Math.PI) * 95 * s;
        extraAngle = (1 - p) * 0.42;
      } else if (e < 1.58) {
        baseXCenter = this.censerAshX;
        baseYCenter = hoverY + Math.sin((e - 0.62) * 5) * 2.5 * s;
      } else {
        const p = Math.min(1, (e - 1.58) / 0.58);
        const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        baseXCenter = this.censerAshX;
        baseYCenter = hoverY + (this.censerAshY - hoverY) * ease;
      }

      calc.sticks.forEach((stick, idx) => {
        const litTime = 0.76 + idx * 0.22;
        const isLitNow = e >= litTime;
        const spread = e < 0.62 ? (0.45 + 0.55 * (e / 0.62)) : 1;
        const sX = baseXCenter + stick.xOffset * s * 1.45 * spread;
        const sY = baseYCenter;
        const tip = this.drawStick(
          ctx, sX, sY,
          { ...stick, bodyHeight: stick.bodyMax, ashLength: isLitNow ? 3 : 0 },
          t, isLitNow, extraAngle
        );

        // Trigger massive WebGL2 spark shower right as each stick catches fire!
        if (isLitNow && !c[`spark_${idx}`]) {
          c[`spark_${idx}`] = true;
          const vp = this.toViewportNorm(tip.x, tip.y);
          this.onSparkBurst(vp.nx, vp.ny, 46, 0.36);
          this.onEmberSmoke(vp.nx, vp.ny);
        }
      });

      // Drive the WebGL2 Volumetric Perlin-Noise Flame sweeping across all 3 foreground tips!
      if (e >= 0.58 && e < 1.58) {
        const fadeIn = Math.min(1, (e - 0.58) / 0.16);
        const fadeOut = Math.min(1, (1.58 - e) / 0.2);
        const intensity = Math.min(fadeIn, fadeOut) * 1.24;
        const sweep = Math.max(0, Math.min(1, (e - 0.68) / 0.66));
        const fx = this.censerAshX - 26 * s + sweep * 52 * s;
        const fy = hoverY - (FULL_BODY_HEIGHT + FOOT_HEIGHT) * s + 2;
        const vp = this.toViewportNorm(fx, fy);
        this.onFlameUpdate(vp.nx, vp.ny, intensity, 0.96 + Math.sin(t * 14) * 0.08);
      } else {
        this.onFlameClear();
      }

      if (e >= 2.18) {
        c.done = true;
        this.bounce = 0.85;
        this.onFlameClear();
        const vp = this.toViewportNorm(this.censerAshX, this.censerAshY - 8 * s);
        this.onInsertBurst(vp.nx, vp.ny);
        this.onCeremonyComplete();
      }
    }

    drawStick(ctx, baseX, baseY, stick, t, isLit, extraAngle = 0) {
      const s = this.stickScale;
      const ang = stick.angle + extraAngle;
      const footH = stick.footHeight * s;
      const bodyH = stick.bodyHeight * s;
      const totalH = footH + bodyH;
      const rw = 2.2 * s;
      const bw = 3.2 * s;

      ctx.save();
      ctx.translate(baseX, baseY);
      ctx.rotate(ang);

      // Fixed red bamboo foot (extends beneath ash line for seamless censer occlusion)
      ctx.fillStyle = '#B82B26';
      ctx.beginPath();
      ctx.roundRect(-rw, -footH, rw * 2, footH + 22 * s, 2 * s);
      ctx.fill();
      ctx.fillStyle = '#E04B42';
      ctx.fillRect(-1.0 * s, -footH, 1.3 * s, footH + 10 * s);

      // Sandalwood / incense body (shortens with real elapsed time!)
      if (bodyH > 0.8) {
        const bodyGrad = ctx.createLinearGradient(-bw, 0, bw, 0);
        bodyGrad.addColorStop(0, '#9E6E3B');
        bodyGrad.addColorStop(0.45, '#DFB374');
        bodyGrad.addColorStop(1, '#845628');
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.roundRect(-bw, -totalH, bw * 2, bodyH + s, 2 * s);
        ctx.fill();
        ctx.strokeStyle = 'rgba(59, 30, 20, 0.52)';
        ctx.lineWidth = Math.max(0.9, 0.7 * s);
        ctx.stroke();
      }

      if (isLit) {
        const pulse = 0.72 + Math.sin(t * 5.8 + stick.index * 1.9) * 0.28;
        const emberY = -totalH;

        const eg = ctx.createRadialGradient(0, emberY, s, 0, emberY, 16 * s);
        eg.addColorStop(0, `rgba(255, 148, 52, ${(0.82 * pulse).toFixed(3)})`);
        eg.addColorStop(0.5, `rgba(255, 70, 20, ${(0.36 * pulse).toFixed(3)})`);
        eg.addColorStop(1, 'rgba(255, 50, 10, 0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(0, emberY, 16 * s, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = pulse > 0.8 ? '#FF7526' : '#E64212';
        ctx.fillRect(-bw, emberY - 3 * s, bw * 2, 4.4 * s);
        ctx.fillStyle = '#FFF0A0';
        ctx.fillRect(-1.8 * s, emberY - 2 * s, 3.6 * s, 2.0 * s);

        const ashH = Math.max(2, stick.ashLength || 3) * s;
        ctx.strokeStyle = '#CFCBC3';
        ctx.lineWidth = 4.6 * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, emberY - 3 * s);
        ctx.quadraticCurveTo(stick.curlDir * ashH * 0.22, emberY - ashH * 0.65, stick.curlDir * ashH * 0.35, emberY - ashH);
        ctx.stroke();

        ctx.strokeStyle = '#F2EFE9';
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath();
        ctx.moveTo(-0.6 * s, emberY - 3.5 * s);
        ctx.quadraticCurveTo(stick.curlDir * ashH * 0.16, emberY - ashH * 0.6, stick.curlDir * ashH * 0.3, emberY - ashH + 0.8 * s);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#C9C4BC';
        ctx.beginPath();
        ctx.ellipse(0, -totalH, 2.8 * s, 2.0 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      const tipLocalY = -totalH - 2 * s;
      return {
        x: baseX - Math.sin(ang) * tipLocalY,
        y: baseY + Math.cos(ang) * tipLocalY
      };
    }

    updateAndDrawSmoke(ctx, dt, t) {
      for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
        const p = this.smokePuffs[i];
        p.age += dt;
        if (p.age >= p.life) {
          this.smokePuffs.splice(i, 1);
          continue;
        }
        p.x += (p.vx + Math.sin(t * 1.8 + p.phase + p.age * 1.5) * 14) * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;

        const norm = p.age / p.life;
        const r = p.size + norm * 22;
        const alpha = Math.sin(norm * Math.PI) * (1 - norm * 0.65) * 0.16;

        const grad = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, r);
        grad.addColorStop(0, `rgba(255, 250, 240, ${alpha.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(222, 224, 232, ${(alpha * 0.48).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(222, 224, 232, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    updateAndDrawAsh(ctx, dt) {
      for (let i = this.ashParticles.length - 1; i >= 0; i--) {
        const a = this.ashParticles[i];
        a.age += dt;
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.vy += 38 * dt;
        if (a.age >= a.life || a.y >= this.censerAshY + 18 * this.stickScale) {
          this.ashParticles.splice(i, 1);
          continue;
        }
        const alpha = (1 - a.age / a.life) * 0.85;
        ctx.fillStyle = `rgba(216, 212, 204, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return {
    FOOT_HEIGHT,
    FULL_BODY_HEIGHT,
    computeIncenseProgress,
    formatRemainingTime,
    IncenseRenderer
  };
});
