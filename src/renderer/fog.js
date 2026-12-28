(() => {
  class FogLayer {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.isFront = Boolean(opts.isFront);
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.mode = 'hidden'; // hidden | billowIn | partReveal | ambient | fadeOut
      this.modeTime = 0;
      this.globalOpacity = 0;
      this.puffs = [];

      this.resize();
      this.initPuffs();
    }

    resize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
    }

    initPuffs() {
      this.puffs = [];
      const count = this.isFront ? 22 : 28;
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const spread = (Math.random() * 0.42 + 0.04) * side;
        this.puffs.push({
          baseX: 0.5 + spread * (this.isFront ? 0.95 : 1.15),
          baseY: this.isFront
            ? 0.62 + Math.random() * 0.34
            : 0.42 + Math.random() * 0.48,
          side,
          radius: (this.isFront ? 130 : 170) + Math.random() * (this.isFront ? 130 : 160),
          driftSpeed: 0.14 + Math.random() * 0.25,
          phase: Math.random() * Math.PI * 2,
          alpha: (this.isFront ? 0.16 : 0.22) + Math.random() * 0.12,
          warm: Math.random() > 0.45
        });
      }
    }

    setMode(mode) {
      this.mode = mode;
      this.modeTime = 0;
    }

    updateAndDraw(dt) {
      this.modeTime += dt;
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      let partProgress = 0; // 0 = gathered center, 1 = parted outward
      if (this.mode === 'hidden') {
        this.globalOpacity = Math.max(0, this.globalOpacity - dt * 2.5);
        if (this.globalOpacity <= 0.005) return;
      } else if (this.mode === 'billowIn') {
        this.globalOpacity = Math.min(1, this.globalOpacity + dt * 1.65);
        partProgress = 0.06;
      } else if (this.mode === 'partReveal') {
        this.globalOpacity = Math.min(1, this.globalOpacity + dt * 0.6);
        partProgress = Math.min(1, this.modeTime / 1.45);
        // easeOutCubic
        partProgress = 1 - Math.pow(1 - partProgress, 3);
      } else if (this.mode === 'ambient') {
        this.globalOpacity = Math.max(0.32, this.globalOpacity - dt * 0.45);
        partProgress = 1.0;
      } else if (this.mode === 'fadeOut') {
        this.globalOpacity = Math.max(0, this.globalOpacity - dt * 2.3);
        partProgress = Math.max(0.15, 1 - this.modeTime * 1.8);
      }

      if (this.globalOpacity <= 0.005) return;

      const t = performance.now() * 0.001;
      for (const p of this.puffs) {
        const swayX = Math.sin(t * p.driftSpeed + p.phase) * 34;
        const swayY = Math.cos(t * p.driftSpeed * 0.72 + p.phase) * 14;

        // Pull toward center when billowing in, push gently outward when shrine reveals
        const gatherFactor = 1 - partProgress;
        const cx = w * (0.5 + (p.baseX - 0.5) * (0.34 + 0.92 * partProgress)) + p.side * (this.isFront ? 90 : 35) * partProgress + swayX;
        const cy = h * (p.baseY + (this.isFront ? 0.08 : -0.02) * partProgress) - gatherFactor * 45 + swayY;

        const r = p.radius * (this.mode === 'billowIn' ? 1.18 : 1.0) * (Math.min(w, h) / 960 + 0.16);
        const alpha = p.alpha * this.globalOpacity * (this.mode === 'ambient' && this.isFront ? 0.5 : 1.0);

        const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
        if (p.warm) {
          grad.addColorStop(0, `rgba(255, 245, 224, ${alpha.toFixed(3)})`);
          grad.addColorStop(0.55, `rgba(246, 222, 186, ${(alpha * 0.58).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(246, 222, 186, 0)');
        } else {
          grad.addColorStop(0, `rgba(255, 252, 244, ${(alpha * 0.96).toFixed(3)})`);
          grad.addColorStop(0.55, `rgba(232, 220, 205, ${(alpha * 0.52).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(232, 220, 205, 0)');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  window.ShrineFogLayer = FogLayer;
})();
