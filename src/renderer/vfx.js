(() => {
  /**
   * WebGL2 Volumetric God Rays, Perlin-Noise Sacred Fire (inspired by neungkl/fire-simulation),
   * Expanding Halo Shockwaves, and Object-Pooled Spark & Golden Dust Particle System.
   *
   * Both canvases use premultiplied-alpha transparency so Wallpaper Engine stays 100% visible!
   */
  function hexToRgb(hex) {
    const clean = (hex || '#ffd24c').replace('#', '');
    const num = parseInt(clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean, 16);
    return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
  }

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(`VFX shader error: ${gl.getShaderInfoLog(sh)}`);
    }
    return sh;
  }

  function makeProg(gl, vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`VFX link error: ${gl.getProgramInfoLog(p)}`);
    }
    const uniforms = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      uniforms[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { program: p, uniforms };
  }

  class ShrineVFXEngine {
    constructor(backCanvas, frontCanvas) {
      this.backCanvas = backCanvas;
      this.frontCanvas = frontCanvas;
      this.enabled = true;

      this.auraPrimary = [1.0, 0.82, 0.30];
      this.auraSecondary = [1.0, 0.44, 0.22];

      this.rayIntensity = 0.0;
      this.targetRayIntensity = 0.0;
      this.rayCenter = [0.5, 0.52]; // viewport normalized (top-left origin)

      // Expanding halo shockwave ring
      this.ring = { active: false, x: 0.5, y: 0.52, age: 0, duration: 0.95, maxRadius: 0.65 };

      // Volumetric Perlin-noise sacred flame (for incense lighting)
      this.flame = { active: false, x: 0.5, y: 0.5, intensity: 0.0, scale: 1.0 };

      // Object-pooled sparks + full-screen golden dust motes
      this.DUST_COUNT = 130;
      this.SPARK_COUNT = 220;
      this.TOTAL_PARTICLES = this.DUST_COUNT + this.SPARK_COUNT;
      this.dust = [];
      this.sparks = [];
      this.sparkCursor = 0;

      // GPU typed arrays for single draw call
      this.pPos = new Float32Array(this.TOTAL_PARTICLES * 2);
      this.pSize = new Float32Array(this.TOTAL_PARTICLES);
      this.pAlpha = new Float32Array(this.TOTAL_PARTICLES);
      this.pColor = new Float32Array(this.TOTAL_PARTICLES * 3);

      this.backReady = false;
      this.frontReady = false;
      this.time = 0;

      this.initBack();
      this.initFront();
      this.initParticles();
      this.resize();
    }

    initBack() {
      const gl = this.backCanvas.getContext('webgl2', {
        alpha: true, premultipliedAlpha: true, depth: false, stencil: false, antialias: false
      });
      if (!gl) return;
      this.backGl = gl;

      const vs = `#version 300 es
        precision highp float;
        in vec2 aPos;
        out vec2 vUv;
        void main() {
          vUv = aPos * 0.5 + 0.5;
          gl_Position = vec4(aPos, 0.0, 1.0);
        }
      `;

      // Volumetric radial god rays + shimmering sacred halo + shockwave ring
      const fs = `#version 300 es
        precision highp float;
        in vec2 vUv;
        out vec4 fragColor;
        uniform float uTime;
        uniform float uAspect;
        uniform vec2 uCenter;
        uniform float uIntensity;
        uniform vec3 uColor1;
        uniform vec3 uColor2;
        uniform float uRingRadius;
        uniform float uRingAlpha;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.02;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec2 uv = vUv;
          vec2 p = uv - vec2(uCenter.x, 1.0 - uCenter.y);
          p.x *= uAspect;
          float dist = length(p);
          float angle = atan(p.y, p.x);

          // Seamless 360° volumetric shafts sampled on periodic circle (zero atan branch seam!)
          vec2 dir = vec2(cos(angle), sin(angle));
          float n1 = fbm(dir * 2.6 + vec2(uTime * 0.08, -uTime * 0.06) + dir * (dist * 0.85));
          float n2 = fbm(dir * 5.2 - vec2(uTime * 0.11, uTime * 0.07) - dir * (dist * 1.15));
          float rays = pow(clamp(n1 * 0.65 + n2 * 0.55, 0.0, 1.0), 2.1);

          // Distinct radial sun-beam spikes
          float beams = 0.5 + 0.5 * cos(angle * 12.0 + uTime * 0.15);
          float fineBeams = 0.5 + 0.5 * sin(angle * 24.0 - uTime * 0.22);
          float rayMask = mix(rays, rays * (0.45 + 0.85 * beams * 0.7 + 0.35 * fineBeams), 0.72);

          // Radial falloff reaching majestically toward full screen corners (16:9 / 21:9!)
          float falloff = exp(-dist * 1.15) * smoothstep(1.55, 0.06, dist);
          float coreGlow = exp(-dist * dist * 5.8) * 0.95;

          vec3 rayCol = mix(uColor2, uColor1, smoothstep(0.75, 0.06, dist));
          vec3 col = rayCol * (rayMask * falloff * 2.15 + coreGlow) * uIntensity;
          float a = clamp((rayMask * falloff * 1.55 + coreGlow * 0.65) * uIntensity, 0.0, 0.92);

          // Expanding sacred shockwave halo ring on door-open / incense-insert climax
          if (uRingAlpha > 0.005) {
            float ringDist = abs(dist - uRingRadius);
            float ringLine = exp(-ringDist * ringDist * 1450.0);
            float ringGlow = exp(-ringDist * ringDist * 120.0) * 0.38;
            float rSum = (ringLine + ringGlow) * uRingAlpha;
            col += mix(uColor1, vec3(1.0, 0.97, 0.85), ringLine) * rSum * 1.4;
            a = clamp(a + rSum * 0.85, 0.0, 0.95);
          }

          if (a < 0.003) discard;
          // Filmic tone-mapping & premultiplied alpha output
          col = col / (1.0 + col * 0.45);
          fragColor = vec4(col * a, a);
        }
      `;

      try {
        this.backProg = makeProg(gl, vs, fs);
        this.backVao = gl.createVertexArray();
        gl.bindVertexArray(this.backVao);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        this.backReady = true;
      } catch (err) {
        console.error('[vfx-back] init error:', err);
      }
    }

    initFront() {
      const gl = this.frontCanvas.getContext('webgl2', {
        alpha: true, premultipliedAlpha: true, depth: false, stencil: false, antialias: true
      });
      if (!gl) return;
      this.frontGl = gl;

      // 1. Volumetric Perlin-Noise Sacred Fire Shader (inspired by neungkl/fire-simulation)
      const flameVS = `#version 300 es
        precision highp float;
        in vec2 aPos;
        out vec2 vUv;
        void main() {
          vUv = aPos * 0.5 + 0.5;
          gl_Position = vec4(aPos, 0.0, 1.0);
        }
      `;

      const flameFS = `#version 300 es
        precision highp float;
        in vec2 vUv;
        out vec4 fragColor;
        uniform float uTime;
        uniform float uAspect;
        uniform vec2 uFlamePos;   // GL UV (bottom-left)
        uniform float uFlameInt;
        uniform float uFlameScale;

        // Smooth 2D gradient/Perlin-style noise
        vec2 hash2(vec2 p) {
          p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
          return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
        }
        float pnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(dot(hash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0)),
                dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
            mix(dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)),
                dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          for (int i = 0; i < 4; i++) {
            v += a * pnoise(p);
            p = p * 2.05 + vec2(1.7, -3.2);
            a *= 0.5;
          }
          return v;
        }

        float flameLobe(vec2 q, float t, float seed) {
          float y = q.y;
          // Sleek organic upward-scrolling Perlin flame tongues with crisp wispy tips
          float turbX = fbm(vec2(q.x * 7.5 + seed, y * 6.2 - t * 5.4)) * (0.022 + smoothstep(-0.01, 0.14, y) * 0.075);
          float turbY = fbm(vec2(q.x * 6.0 - seed, y * 5.5 - t * 4.5)) * 0.018;
          vec2 d = vec2((q.x + turbX) * (1.55 + max(0.0, y) * 14.5), (y + turbY) * 0.95 - 0.026);
          float dist = length(d);
          return smoothstep(0.056, 0.0, dist);
        }

        void main() {
          if (uFlameInt <= 0.005) discard;
          vec2 q = vUv - uFlamePos;
          q.x *= uAspect;
          q /= max(0.25, uFlameScale);

          // Combine 4 interpolated volumetric flame lobes (like multi-ball interpolation)
          float f0 = flameLobe(q, uTime, 0.0);
          float f1 = flameLobe(q - vec2(-0.009, 0.016), uTime * 1.18, 7.3) * 0.72;
          float f2 = flameLobe(q - vec2( 0.010, 0.024), uTime * 1.10, 13.7) * 0.72;
          float f3 = flameLobe(q - vec2( 0.000, 0.044), uTime * 1.32, 21.1) * 0.56;
          float core = clamp((f0 + f1 + f2 + f3) * 0.58, 0.0, 1.0);

          // Soft warm volumetric heat glow around the flame
          float halo = exp(-dot(q * vec2(1.4, 0.95) - vec2(0.0, 0.032), q * vec2(1.4, 0.95) - vec2(0.0, 0.032)) * 95.0);

          // Rich depth-mapped sacred fire gradient: crimson -> fiery orange -> gold -> delicate white-gold core
          vec3 col = mix(vec3(0.86, 0.12, 0.02), vec3(1.0, 0.40, 0.04), smoothstep(0.05, 0.36, core));
          col = mix(col, vec3(1.0, 0.78, 0.18), smoothstep(0.36, 0.72, core));
          col = mix(col, vec3(1.0, 0.97, 0.80), smoothstep(0.76, 0.98, core));

          // Balanced non-clipping additive blend so licking orange/gold tongues read clearly!
          vec3 finalCol = col * core * 0.96 + vec3(1.0, 0.48, 0.12) * halo * 0.36;
          float a = clamp((core * 0.92 + halo * 0.30) * uFlameInt, 0.0, 0.92);
          if (a < 0.004) discard;
          fragColor = vec4(finalCol * a, a);
        }
      `;

      // 2. Object-Pooled Spark & Golden Bokeh Dust Point Shader
      const ptVS = `#version 300 es
        precision highp float;
        in vec2 aPos;
        in float aSize;
        in float aAlpha;
        in vec3 aColor;
        uniform float uDpr;
        out float vAlpha;
        out vec3 vColor;
        void main() {
          gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
          gl_PointSize = aSize * uDpr;
          vAlpha = aAlpha;
          vColor = aColor;
        }
      `;

      const ptFS = `#version 300 es
        precision highp float;
        in float vAlpha;
        in vec3 vColor;
        out vec4 fragColor;
        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c) * 2.0;
          if (d > 1.0) discard;
          // Crisp luminous core + silky bokeh halo
          float core = exp(-d * d * 7.5);
          float halo = pow(1.0 - d, 2.2) * 0.55;
          float intensity = (core + halo) * vAlpha;
          vec3 col = mix(vColor, vec3(1.0, 0.98, 0.88), core * 0.65);
          fragColor = vec4(col * intensity, intensity);
        }
      `;

      try {
        this.flameProg = makeProg(gl, flameVS, flameFS);
        this.ptProg = makeProg(gl, ptVS, ptFS);

        this.flameVao = gl.createVertexArray();
        gl.bindVertexArray(this.flameVao);
        const fBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, fBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        this.ptVao = gl.createVertexArray();
        gl.bindVertexArray(this.ptVao);

        const bindAttr = (name, arr, size) => {
          const loc = gl.getAttribLocation(this.ptProg.program, name);
          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
          return buf;
        };

        this.ptBufPos = bindAttr('aPos', this.pPos, 2);
        this.ptBufSize = bindAttr('aSize', this.pSize, 1);
        this.ptBufAlpha = bindAttr('aAlpha', this.pAlpha, 1);
        this.ptBufColor = bindAttr('aColor', this.pColor, 3);

        this.frontReady = true;
      } catch (err) {
        console.error('[vfx-front] init error:', err);
      }
    }

    initParticles() {
      // Persistent full-screen golden floating dust motes (works across 16:9 / 16:10 / 21:9)
      this.dust = [];
      for (let i = 0; i < this.DUST_COUNT; i++) {
        this.dust.push({
          x: Math.random(),
          y: Math.random(),
          vx: (Math.random() - 0.5) * 0.012,
          vy: 0.012 + Math.random() * 0.026,
          size: 3.5 + Math.random() * 11.5,
          phase: Math.random() * Math.PI * 2,
          twinkleSpeed: 1.2 + Math.random() * 2.4,
          baseAlpha: 0.25 + Math.random() * 0.55
        });
      }

      // Pre-allocated spark pool (zero GC overhead!)
      this.sparks = [];
      for (let i = 0; i < this.SPARK_COUNT; i++) {
        this.sparks.push({
          active: false, x: 0, y: 0, vx: 0, vy: 0,
          age: 0, life: 1, size: 6, r: 1, g: 0.85, b: 0.35
        });
      }
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      this.dpr = dpr;

      [this.backCanvas, this.frontCanvas].forEach((c) => {
        c.width = w;
        c.height = h;
        c.style.width = `${window.innerWidth}px`;
        c.style.height = `${window.innerHeight}px`;
      });
    }

    setAuraColors(hex1, hex2) {
      this.auraPrimary = hexToRgb(hex1 || '#ffd24c');
      this.auraSecondary = hexToRgb(hex2 || '#ff6f3c');
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      if (!this.enabled) {
        this.rayIntensity = 0;
        this.targetRayIntensity = 0;
        this.flame.active = false;
        this.clearCanvases();
      }
    }

    clearCanvases() {
      if (this.backReady) {
        const gl = this.backGl;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      if (this.frontReady) {
        const gl = this.frontGl;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
    }

    setGodRayTarget(val) {
      this.targetRayIntensity = Math.max(0, Number(val) || 0);
    }

    spikeGodRays(peak = 1.45, settle = 0.46) {
      this.rayIntensity = Math.max(this.rayIntensity, peak);
      this.targetRayIntensity = settle;
    }

    triggerShockwave(nx = 0.5, ny = 0.52, maxRadius = 0.72, duration = 0.95) {
      this.ring = { active: true, x: nx, y: ny, age: 0, duration, maxRadius };
    }

    setFlame(nx, ny, intensity = 1.0, scale = 1.0) {
      this.flame.active = intensity > 0.01;
      this.flame.x = nx;
      this.flame.y = ny;
      this.flame.intensity = intensity;
      this.flame.scale = scale;
    }

    clearFlame() {
      this.flame.active = false;
      this.flame.intensity = 0;
    }

    burstSparks(nx, ny, count = 42, speed = 0.36) {
      if (!this.enabled) return;
      for (let i = 0; i < count; i++) {
        const s = this.sparks[this.sparkCursor];
        this.sparkCursor = (this.sparkCursor + 1) % this.SPARK_COUNT;
        const ang = Math.random() * Math.PI * 2;
        const spd = speed * (0.28 + Math.random() * 0.95);
        s.active = true;
        s.x = nx;
        s.y = 1.0 - ny; // GL bottom-left space
        s.vx = Math.cos(ang) * spd * 0.72;
        s.vy = Math.sin(ang) * spd + 0.14;
        s.age = 0;
        s.life = 0.45 + Math.random() * 0.75;
        s.size = 6.0 + Math.random() * 14.0;
        // Blend between warm gold & deity accent
        const mix = Math.random();
        s.r = mix > 0.35 ? 1.0 : this.auraPrimary[0];
        s.g = mix > 0.35 ? 0.76 + Math.random() * 0.22 : this.auraPrimary[1];
        s.b = mix > 0.35 ? 0.22 + Math.random() * 0.18 : this.auraPrimary[2];
      }
    }

    stepAndRender(dt) {
      if (!this.enabled) return;
      this.time += dt;

      // Smoothly ease god ray intensity
      this.rayIntensity += (this.targetRayIntensity - this.rayIntensity) * Math.min(1, dt * 2.6);

      // Update expanding halo shockwave
      let ringR = 0;
      let ringA = 0;
      if (this.ring.active) {
        this.ring.age += dt;
        const p = Math.min(1, this.ring.age / this.ring.duration);
        const ease = 1 - Math.pow(1 - p, 3);
        ringR = ease * this.ring.maxRadius;
        ringA = Math.pow(1 - p, 1.55);
        if (p >= 1) this.ring.active = false;
      }

      // Render Back Canvas: Volumetric God Rays & Shockwave Ring
      if (this.backReady) {
        const gl = this.backGl;
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        if (this.rayIntensity > 0.008 || ringA > 0.008) {
          gl.useProgram(this.backProg.program);
          gl.uniform1f(this.backProg.uniforms.uTime, this.time);
          gl.uniform1f(this.backProg.uniforms.uAspect, gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight));
          gl.uniform2f(this.backProg.uniforms.uCenter, this.rayCenter[0], this.rayCenter[1]);
          gl.uniform1f(this.backProg.uniforms.uIntensity, this.rayIntensity);
          gl.uniform3fv(this.backProg.uniforms.uColor1, this.auraPrimary);
          gl.uniform3fv(this.backProg.uniforms.uColor2, this.auraSecondary);
          gl.uniform1f(this.backProg.uniforms.uRingRadius, ringR);
          gl.uniform1f(this.backProg.uniforms.uRingAlpha, ringA);
          gl.bindVertexArray(this.backVao);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }

      // Render Front Canvas: Volumetric Perlin-Noise Sacred Fire + Pooled Sparks & Dust
      if (this.frontReady) {
        const gl = this.frontGl;
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        // 1. Update & upload particles (dust motes + sparks)
        const dustVis = Math.min(1, this.rayIntensity * 1.45);
        for (let i = 0; i < this.DUST_COUNT; i++) {
          const d = this.dust[i];
          d.x += (d.vx + Math.sin(this.time * 0.7 + d.phase) * 0.007) * dt;
          d.y += d.vy * dt;
          if (d.y > 1.04) { d.y = -0.04; d.x = Math.random(); }
          if (d.x < -0.03) d.x = 1.03;
          if (d.x > 1.03) d.x = -0.03;

          const twinkle = 0.52 + 0.48 * Math.sin(this.time * d.twinkleSpeed + d.phase);
          this.pPos[i * 2] = d.x;
          this.pPos[i * 2 + 1] = d.y;
          this.pSize[i] = d.size * (0.85 + 0.25 * twinkle);
          this.pAlpha[i] = d.baseAlpha * twinkle * dustVis;
          this.pColor[i * 3] = this.auraPrimary[0];
          this.pColor[i * 3 + 1] = Math.min(1, this.auraPrimary[1] + 0.08);
          this.pColor[i * 3 + 2] = Math.min(1, this.auraPrimary[2] + 0.14);
        }

        for (let i = 0; i < this.SPARK_COUNT; i++) {
          const s = this.sparks[i];
          const idx = this.DUST_COUNT + i;
          if (!s.active) {
            this.pAlpha[idx] = 0;
            this.pSize[idx] = 0;
            continue;
          }
          s.age += dt;
          if (s.age >= s.life) {
            s.active = false;
            this.pAlpha[idx] = 0;
            continue;
          }
          s.vx *= Math.pow(0.28, dt);
          s.vy -= 0.42 * dt; // gentle ember gravity
          s.x += s.vx * dt;
          s.y += s.vy * dt;

          const p = s.age / s.life;
          this.pPos[idx * 2] = s.x;
          this.pPos[idx * 2 + 1] = s.y;
          this.pSize[idx] = s.size * (1.0 - p * 0.55);
          this.pAlpha[idx] = (1.0 - p) * (1.0 - p) * 0.96;
          this.pColor[idx * 3] = s.r;
          this.pColor[idx * 3 + 1] = s.g;
          this.pColor[idx * 3 + 2] = s.b;
        }

        gl.useProgram(this.ptProg.program);
        gl.uniform1f(this.ptProg.uniforms.uDpr, this.dpr);
        gl.bindVertexArray(this.ptVao);

        const upload = (buf, data) => {
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
        };
        upload(this.ptBufPos, this.pPos);
        upload(this.ptBufSize, this.pSize);
        upload(this.ptBufAlpha, this.pAlpha);
        upload(this.ptBufColor, this.pColor);
        gl.drawArrays(gl.POINTS, 0, this.TOTAL_PARTICLES);

        // 2. Volumetric Perlin-Noise Sacred Fire (drawn on top with warm additive glow!)
        if (this.flame.active && this.flame.intensity > 0.01) {
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.useProgram(this.flameProg.program);
          gl.uniform1f(this.flameProg.uniforms.uTime, this.time);
          gl.uniform1f(this.flameProg.uniforms.uAspect, gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight));
          gl.uniform2f(this.flameProg.uniforms.uFlamePos, this.flame.x, 1.0 - this.flame.y);
          gl.uniform1f(this.flameProg.uniforms.uFlameInt, this.flame.intensity);
          gl.uniform1f(this.flameProg.uniforms.uFlameScale, this.flame.scale);
          gl.bindVertexArray(this.flameVao);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
    }
  }

  window.ShrineVFX = ShrineVFXEngine;
})();
