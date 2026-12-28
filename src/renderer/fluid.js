(() => {
  /**
   * True-transparent WebGL2 Navier-Stokes GPU Fluid Smoke Solver
   * Inspired by PavelDoGreat/WebGL-Fluid-Simulation.
   * Always outputs premultiplied alpha so Wallpaper Engine shines right through!
   */
  function hexToRgbNorm(hex) {
    const clean = (hex || '#ffd24c').replace('#', '');
    const num = parseInt(clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean, 16);
    return {
      r: ((num >> 16) & 255) / 255,
      g: ((num >> 8) & 255) / 255,
      b: (num & 255) / 255
    };
  }

  class FluidSmokeEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.enabled = true;
      this.ready = false;
      this.fadingOut = false;

      this.config = {
        SIM_RESOLUTION: 128,
        DYE_RESOLUTION: 512,
        DENSITY_DISSIPATION: 0.972,
        VELOCITY_DISSIPATION: 0.985,
        PRESSURE_DISSIPATION: 0.8,
        PRESSURE_ITERATIONS: 14,
        CURL: 36,
        ALPHA_SCALE: 0.92,
        BLOOM_STRENGTH: 0.34
      };

      this.gl = null;
      this.ext = null;
      this.programs = {};
      this.velocity = null;
      this.dye = null;
      this.divergence = null;
      this.curl = null;
      this.pressure = null;

      this.billowTimers = [];
      this.lastMouse = { x: 0.5, y: 0.5, active: false };
      this.init();
    }

    init() {
      const params = {
        alpha: true,
        premultipliedAlpha: true,
        depth: false,
        stencil: false,
        antialias: false,
        preserveDrawingBuffer: false
      };
      const gl = this.canvas.getContext('webgl2', params);
      if (!gl) {
        console.warn('[fluid] WebGL2 unavailable; fluid smoke disabled.');
        return;
      }
      this.gl = gl;

      const colorFloat = gl.getExtension('EXT_color_buffer_float');
      const halfLinear = gl.getExtension('OES_texture_half_float_linear') || gl.getExtension('OES_texture_float_linear');
      const supportFloat = Boolean(colorFloat);
      const filter = (!supportFloat || halfLinear) ? gl.LINEAR : gl.NEAREST;

      this.ext = {
        formatRGBA: supportFloat
          ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
          : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE },
        formatRG: supportFloat
          ? { internalFormat: gl.RG16F, format: gl.RG, type: gl.HALF_FLOAT }
          : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE },
        formatR: supportFloat
          ? { internalFormat: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT }
          : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE },
        filtering: filter,
        supportFloat
      };

      try {
        this.compilePrograms();
        this.setupQuad();
        this.resize();
        this.initFramebuffers();
        this.ready = true;
      } catch (err) {
        console.error('[fluid] Init failed:', err);
        this.ready = false;
      }
    }

    compileShader(type, src) {
      const gl = this.gl;
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`Fluid shader error: ${log}`);
      }
      return sh;
    }

    createProgram(vsSrc, fsSrc) {
      const gl = this.gl;
      const p = gl.createProgram();
      const vs = this.compileShader(gl.VERTEX_SHADER, vsSrc);
      const fs = this.compileShader(gl.FRAGMENT_SHADER, fsSrc);
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error(`Fluid link error: ${gl.getProgramInfoLog(p)}`);
      }
      const uniforms = {};
      const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) {
        const info = gl.getActiveUniform(p, i);
        uniforms[info.name] = gl.getUniformLocation(p, info.name);
      }
      return { program: p, uniforms };
    }

    compilePrograms() {
      const baseVS = `#version 300 es
        precision highp float;
        in vec2 aPosition;
        out vec2 vUv;
        out vec2 vL;
        out vec2 vR;
        out vec2 vT;
        out vec2 vB;
        uniform vec2 texelSize;
        void main() {
          vUv = aPosition * 0.5 + 0.5;
          vL = vUv - vec2(texelSize.x, 0.0);
          vR = vUv + vec2(texelSize.x, 0.0);
          vT = vUv + vec2(0.0, texelSize.y);
          vB = vUv - vec2(0.0, texelSize.y);
          gl_Position = vec4(aPosition, 0.0, 1.0);
        }
      `;

      const clearFS = `#version 300 es
        precision mediump float;
        in vec2 vUv;
        out vec4 fragColor;
        uniform sampler2D uTexture;
        uniform float value;
        void main() {
          fragColor = value * texture(uTexture, vUv);
        }
      `;

      const splatFS = `#version 300 es
        precision highp float;
        in vec2 vUv;
        out vec4 fragColor;
        uniform sampler2D uTarget;
        uniform float aspectRatio;
        uniform vec3 color;
        uniform vec2 point;
        uniform float radius;
        void main() {
          vec2 p = vUv - point;
          p.x *= aspectRatio;
          vec3 splat = exp(-dot(p, p) / radius) * color;
          vec3 base = texture(uTarget, vUv).xyz;
          fragColor = vec4(base + splat, 1.0);
        }
      `;

      const advectionFS = `#version 300 es
        precision highp float;
        in vec2 vUv;
        out vec4 fragColor;
        uniform sampler2D uVelocity;
        uniform sampler2D uSource;
        uniform vec2 texelSize;
        uniform float dt;
        uniform float dissipation;
        void main() {
          vec2 coord = vUv - dt * texture(uVelocity, vUv).xy * texelSize;
          vec4 result = texture(uSource, clamp(coord, 0.0, 1.0));
          float decay = 1.0 + dissipation * dt;
          fragColor = result / decay;
        }
      `;

      const divergenceFS = `#version 300 es
        precision mediump float;
        in vec2 vUv;
        in vec2 vL;
        in vec2 vR;
        in vec2 vT;
        in vec2 vB;
        out vec4 fragColor;
        uniform sampler2D uVelocity;
        void main() {
          float L = texture(uVelocity, vL).x;
          float R = texture(uVelocity, vR).x;
          float T = texture(uVelocity, vT).y;
          float B = texture(uVelocity, vB).y;
          vec2 C = texture(uVelocity, vUv).xy;
          if (vL.x < 0.0) { L = -C.x; }
          if (vR.x > 1.0) { R = -C.x; }
          if (vT.y > 1.0) { T = -C.y; }
          if (vB.y < 0.0) { B = -C.y; }
          float div = 0.5 * (R - L + T - B);
          fragColor = vec4(div, 0.0, 0.0, 1.0);
        }
      `;

      const curlFS = `#version 300 es
        precision mediump float;
        in vec2 vUv;
        in vec2 vL;
        in vec2 vR;
        in vec2 vT;
        in vec2 vB;
        out vec4 fragColor;
        uniform sampler2D uVelocity;
        void main() {
          float L = texture(uVelocity, vL).y;
          float R = texture(uVelocity, vR).y;
          float T = texture(uVelocity, vT).x;
          float B = texture(uVelocity, vB).x;
          float vorticity = R - L - T + B;
          fragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);
        }
      `;

      const vorticityFS = `#version 300 es
        precision highp float;
        in vec2 vUv;
        in vec2 vL;
        in vec2 vR;
        in vec2 vT;
        in vec2 vB;
        out vec4 fragColor;
        uniform sampler2D uVelocity;
        uniform sampler2D uCurl;
        uniform float curl;
        uniform float dt;
        void main() {
          float L = texture(uCurl, vL).x;
          float R = texture(uCurl, vR).x;
          float T = texture(uCurl, vT).x;
          float B = texture(uCurl, vB).x;
          float C = texture(uCurl, vUv).x;
          vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
          force /= length(force) + 0.0001;
          force *= curl * C;
          force.y *= -1.0;
          vec2 vel = texture(uVelocity, vUv).xy;
          vel += force * dt;
          fragColor = vec4(clamp(vel, -1000.0, 1000.0), 0.0, 1.0);
        }
      `;

      const pressureFS = `#version 300 es
        precision mediump float;
        in vec2 vUv;
        in vec2 vL;
        in vec2 vR;
        in vec2 vT;
        in vec2 vB;
        out vec4 fragColor;
        uniform sampler2D uPressure;
        uniform sampler2D uDivergence;
        void main() {
          float L = texture(uPressure, vL).x;
          float R = texture(uPressure, vR).x;
          float T = texture(uPressure, vT).x;
          float B = texture(uPressure, vB).x;
          float divergence = texture(uDivergence, vUv).x;
          float pressure = (L + R + B + T - divergence) * 0.25;
          fragColor = vec4(pressure, 0.0, 0.0, 1.0);
        }
      `;

      const gradSubFS = `#version 300 es
        precision mediump float;
        in vec2 vUv;
        in vec2 vL;
        in vec2 vR;
        in vec2 vT;
        in vec2 vB;
        out vec4 fragColor;
        uniform sampler2D uPressure;
        uniform sampler2D uVelocity;
        void main() {
          float L = texture(uPressure, vL).x;
          float R = texture(uPressure, vR).x;
          float T = texture(uPressure, vT).x;
          float B = texture(uPressure, vB).x;
          vec2 velocity = texture(uVelocity, vUv).xy;
          velocity.xy -= vec2(R - L, T - B);
          fragColor = vec4(velocity, 0.0, 1.0);
        }
      `;

      // Transparent premultiplied-alpha display pass with soft built-in luminous edge bloom
      const displayFS = `#version 300 es
        precision highp float;
        in vec2 vUv;
        in vec2 vL;
        in vec2 vR;
        in vec2 vT;
        in vec2 vB;
        out vec4 fragColor;
        uniform sampler2D uTexture;
        uniform vec2 texelSize;
        uniform float alphaScale;
        uniform float bloomStrength;
        void main() {
          vec3 c = max(texture(uTexture, vUv).rgb, 0.0);
          // Subtle 8-tap wide glow halo approximating bloom in single fast pass
          vec3 b1 = (
            texture(uTexture, vUv + texelSize * vec2( 3.0,  0.0)).rgb +
            texture(uTexture, vUv + texelSize * vec2(-3.0,  0.0)).rgb +
            texture(uTexture, vUv + texelSize * vec2( 0.0,  3.0)).rgb +
            texture(uTexture, vUv + texelSize * vec2( 0.0, -3.0)).rgb
          ) * 0.25;
          vec3 b2 = (
            texture(uTexture, vUv + texelSize * vec2( 7.0,  7.0)).rgb +
            texture(uTexture, vUv + texelSize * vec2(-7.0,  7.0)).rgb +
            texture(uTexture, vUv + texelSize * vec2( 7.0, -7.0)).rgb +
            texture(uTexture, vUv + texelSize * vec2(-7.0, -7.0)).rgb
          ) * 0.25;
          vec3 combined = c + max(b1 * 0.55 + b2 * 0.45, 0.0) * bloomStrength;
          // Filmic shoulder prevents harsh clipping while keeping golden smoke lush
          vec3 mapped = combined / (1.0 + combined * 0.85);
          float lum = max(mapped.r, max(mapped.g, mapped.b));
          float a = clamp(pow(lum, 1.05) * alphaScale, 0.0, 0.68);
          if (a < 0.004) discard;
          // Premultiplied alpha: RGB already multiplied by alpha so empty space stays 100% transparent!
          fragColor = vec4(mapped * a, a);
        }
      `;

      this.programs = {
        clear: this.createProgram(baseVS, clearFS),
        splat: this.createProgram(baseVS, splatFS),
        advection: this.createProgram(baseVS, advectionFS),
        divergence: this.createProgram(baseVS, divergenceFS),
        curl: this.createProgram(baseVS, curlFS),
        vorticity: this.createProgram(baseVS, vorticityFS),
        pressure: this.createProgram(baseVS, pressureFS),
        gradSub: this.createProgram(baseVS, gradSubFS),
        display: this.createProgram(baseVS, displayFS)
      };
    }

    setupQuad() {
      const gl = this.gl;
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
      const ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    }

    blit(target) {
      const gl = this.gl;
      if (target == null) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      } else {
        gl.viewport(0, 0, target.width, target.height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      }
      gl.bindVertexArray(this.vao);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }

    createFBO(w, h, internalFormat, format, type, param) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, param);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, param);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      return {
        texture: tex,
        fbo,
        width: w,
        height: h,
        texelSizeX: 1.0 / w,
        texelSizeY: 1.0 / h,
        attach(id) {
          gl.activeTexture(gl.TEXTURE0 + id);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          return id;
        }
      };
    }

    createDoubleFBO(w, h, internalFormat, format, type, param) {
      let fbo1 = this.createFBO(w, h, internalFormat, format, type, param);
      let fbo2 = this.createFBO(w, h, internalFormat, format, type, param);
      return {
        width: w,
        height: h,
        texelSizeX: fbo1.texelSizeX,
        texelSizeY: fbo1.texelSizeY,
        get read() { return fbo1; },
        get write() { return fbo2; },
        swap() { const tmp = fbo1; fbo1 = fbo2; fbo2 = tmp; }
      };
    }

    getResolution(res) {
      const gl = this.gl;
      let aspect = gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight);
      if (aspect < 1) aspect = 1.0 / aspect;
      const min = Math.round(res);
      const max = Math.round(res * aspect);
      if (gl.drawingBufferWidth > gl.drawingBufferHeight) {
        return { width: max, height: min };
      }
      return { width: min, height: max };
    }

    initFramebuffers() {
      const gl = this.gl;
      const simRes = this.getResolution(this.config.SIM_RESOLUTION);
      const dyeRes = this.getResolution(this.config.DYE_RESOLUTION);
      const rgba = this.ext.formatRGBA;
      const rg = this.ext.formatRG;
      const r = this.ext.formatR;
      const filter = this.ext.filtering;

      this.velocity = this.createDoubleFBO(simRes.width, simRes.height, rg.internalFormat, rg.format, rg.type, filter);
      this.dye = this.createDoubleFBO(dyeRes.width, dyeRes.height, rgba.internalFormat, rgba.format, rgba.type, filter);
      this.divergence = this.createFBO(simRes.width, simRes.height, r.internalFormat, r.format, r.type, gl.NEAREST);
      this.curl = this.createFBO(simRes.width, simRes.height, r.internalFormat, r.format, r.type, gl.NEAREST);
      this.pressure = this.createDoubleFBO(simRes.width, simRes.height, r.internalFormat, r.format, r.type, gl.NEAREST);
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
        this.canvas.style.width = `${window.innerWidth}px`;
        this.canvas.style.height = `${window.innerHeight}px`;
        if (this.ready) {
          this.initFramebuffers();
        }
      }
    }

    clearAll() {
      if (!this.ready) return;
      const gl = this.gl;
      const targets = [
        this.velocity.read, this.velocity.write,
        this.dye.read, this.dye.write,
        this.pressure.read, this.pressure.write,
        this.divergence, this.curl
      ];
      for (const t of targets) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    clearTimers() {
      while (this.billowTimers.length) {
        clearTimeout(this.billowTimers.pop());
      }
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      if (!this.enabled) {
        this.clearTimers();
        this.clearAll();
      }
    }

    setFadeOut(enabled) {
      this.fadingOut = Boolean(enabled);
      if (enabled) this.clearTimers();
    }

    // Core splat: (nx, ny) in [0..1] viewport space (top-left origin), converted to GL bottom-left UV
    splat(nx, ny, dx, dy, r, g, b, radius = 0.008) {
      if (!this.ready || !this.enabled) return;
      const gl = this.gl;
      const uvX = nx;
      const uvY = 1.0 - ny;
      const aspect = this.canvas.width / Math.max(1, this.canvas.height);

      gl.useProgram(this.programs.splat.program);
      gl.uniform1i(this.programs.splat.uniforms.uTarget, this.velocity.read.attach(0));
      gl.uniform1f(this.programs.splat.uniforms.aspectRatio, aspect);
      gl.uniform2f(this.programs.splat.uniforms.point, uvX, uvY);
      gl.uniform3f(this.programs.splat.uniforms.color, dx, -dy, 0.0);
      gl.uniform1f(this.programs.splat.uniforms.radius, radius);
      this.blit(this.velocity.write);
      this.velocity.swap();

      gl.uniform1i(this.programs.splat.uniforms.uTarget, this.dye.read.attach(0));
      gl.uniform3f(this.programs.splat.uniforms.color, r, g, b);
      gl.uniform1f(this.programs.splat.uniforms.radius, radius * 1.15);
      this.blit(this.dye.write);
      this.dye.swap();
    }

    splatMouse(nx, ny) {
      if (!this.ready || !this.enabled) return;
      if (!this.lastMouse.active) {
        this.lastMouse = { x: nx, y: ny, active: true };
        return;
      }
      const dx = (nx - this.lastMouse.x) * 900;
      const dy = (ny - this.lastMouse.y) * 900;
      this.lastMouse.x = nx;
      this.lastMouse.y = ny;
      if (Math.abs(dx) + Math.abs(dy) < 0.8) return;
      // Subtle translucent swirl with whisper-light gold sheen when waving cursor
      this.splat(nx, ny, dx, dy, 0.16, 0.12, 0.06, 0.0028);
    }

    splatIncense(nx, ny, auraHex = '#ffd24c') {
      if (!this.ready || !this.enabled || this.fadingOut) return;
      const c = hexToRgbNorm(auraHex);
      const driftX = (Math.random() - 0.5) * 38;
      const riseY = -(120 + Math.random() * 60);
      this.splat(
        nx, ny,
        driftX, riseY,
        0.13 + c.r * 0.05,
        0.12 + c.g * 0.04,
        0.10 + c.b * 0.03,
        0.00042
      );
    }

    triggerEntranceBillow(auraHex = '#ffd24c') {
      this.clearTimers();
      this.fadingOut = false;
      this.clearAll();
      if (!this.ready || !this.enabled) return;
      const c = hexToRgbNorm(auraHex);

      // Ethereal warm-ivory & soft-gold smoke jets billowing from bottom & sides
      const fireWave = (waveIdx) => {
        const yBase = 0.84 - waveIdx * 0.08;
        const left = [
          { x: 0.14 + Math.random() * 0.08, y: yBase, dx: 290, dy: -210 },
          { x: 0.28 + Math.random() * 0.06, y: 0.90, dx: 150, dy: -280 }
        ];
        const right = [
          { x: 0.86 - Math.random() * 0.08, y: yBase, dx: -290, dy: -210 },
          { x: 0.72 - Math.random() * 0.06, y: 0.90, dx: -150, dy: -280 }
        ];
        [...left, ...right].forEach((p, idx) => {
          const isGold = idx % 2 === 0;
          const r = isGold ? 0.30 + c.r * 0.22 : 0.42;
          const g = isGold ? 0.22 + c.g * 0.16 : 0.38;
          const b = isGold ? 0.11 + c.b * 0.10 : 0.32;
          this.splat(p.x, p.y, p.dx, p.dy, r, g, b, 0.011);
        });
      };

      fireWave(0);
      this.billowTimers.push(setTimeout(() => fireWave(1), 160));
      this.billowTimers.push(setTimeout(() => fireWave(2), 340));
      this.billowTimers.push(setTimeout(() => {
        this.splat(0.5, 0.78, 0, -320, 0.38, 0.30, 0.19, 0.012);
      }, 480));
    }

    triggerRadialPart(auraHex = '#ffd24c') {
      if (!this.ready || !this.enabled) return;
      const c = hexToRgbNorm(auraHex);
      const count = 16;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        // Start slightly outward so center clears immediately instead of clustering
        const nx = 0.5 + Math.cos(ang) * 0.13;
        const ny = 0.52 + Math.sin(ang) * 0.15;
        const speed = 720 + Math.random() * 180;
        this.splat(
          nx, ny,
          Math.cos(ang) * speed,
          Math.sin(ang) * speed,
          0.11 + c.r * 0.14,
          0.08 + c.g * 0.10,
          0.04 + c.b * 0.06,
          0.0045
        );
      }
    }

    triggerDoorBurst(auraHex = '#ffd24c') {
      if (!this.ready || !this.enabled) return;
      const c = hexToRgbNorm(auraHex);
      const plumes = [
        { x: 0.36, y: 0.48, dx: -560, dy: -220 },
        { x: 0.64, y: 0.48, dx: 560, dy: -220 },
        { x: 0.34, y: 0.62, dx: -620, dy: 90 },
        { x: 0.66, y: 0.62, dx: 620, dy: 90 },
        { x: 0.5, y: 0.30, dx: 0, dy: -520 }
      ];
      plumes.forEach((p) => {
        this.splat(
          p.x, p.y, p.dx, p.dy,
          0.22 + c.r * 0.24,
          0.15 + c.g * 0.18,
          0.06 + c.b * 0.10,
          0.006
        );
      });
    }

    stepAndRender(dt) {
      if (!this.ready) return;
      const gl = this.gl;
      if (!this.enabled) return;

      const simDt = Math.min(dt, 0.025);
      const dyeDiss = this.fadingOut ? 3.8 : 1.18;
      const velDiss = this.fadingOut ? 2.4 : 0.62;

      gl.disable(gl.BLEND);

      // 1. Curl
      gl.useProgram(this.programs.curl.program);
      gl.uniform2f(this.programs.curl.uniforms.texelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1i(this.programs.curl.uniforms.uVelocity, this.velocity.read.attach(0));
      this.blit(this.curl);

      // 2. Vorticity confinement
      gl.useProgram(this.programs.vorticity.program);
      gl.uniform2f(this.programs.vorticity.uniforms.texelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1i(this.programs.vorticity.uniforms.uVelocity, this.velocity.read.attach(0));
      gl.uniform1i(this.programs.vorticity.uniforms.uCurl, this.curl.attach(1));
      gl.uniform1f(this.programs.vorticity.uniforms.curl, this.config.CURL);
      gl.uniform1f(this.programs.vorticity.uniforms.dt, simDt);
      this.blit(this.velocity.write);
      this.velocity.swap();

      // 3. Divergence
      gl.useProgram(this.programs.divergence.program);
      gl.uniform2f(this.programs.divergence.uniforms.texelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1i(this.programs.divergence.uniforms.uVelocity, this.velocity.read.attach(0));
      this.blit(this.divergence);

      // 4. Pressure damping + Jacobi iterations
      gl.useProgram(this.programs.clear.program);
      gl.uniform1i(this.programs.clear.uniforms.uTexture, this.pressure.read.attach(0));
      gl.uniform1f(this.programs.clear.uniforms.value, this.config.PRESSURE_DISSIPATION);
      this.blit(this.pressure.write);
      this.pressure.swap();

      gl.useProgram(this.programs.pressure.program);
      gl.uniform2f(this.programs.pressure.uniforms.texelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1i(this.programs.pressure.uniforms.uDivergence, this.divergence.attach(0));
      for (let i = 0; i < this.config.PRESSURE_ITERATIONS; i++) {
        gl.uniform1i(this.programs.pressure.uniforms.uPressure, this.pressure.read.attach(1));
        this.blit(this.pressure.write);
        this.pressure.swap();
      }

      // 5. Gradient subtraction
      gl.useProgram(this.programs.gradSub.program);
      gl.uniform2f(this.programs.gradSub.uniforms.texelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1i(this.programs.gradSub.uniforms.uPressure, this.pressure.read.attach(0));
      gl.uniform1i(this.programs.gradSub.uniforms.uVelocity, this.velocity.read.attach(1));
      this.blit(this.velocity.write);
      this.velocity.swap();

      // 6. Advect velocity
      gl.useProgram(this.programs.advection.program);
      gl.uniform2f(this.programs.advection.uniforms.texelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1i(this.programs.advection.uniforms.uVelocity, this.velocity.read.attach(0));
      gl.uniform1i(this.programs.advection.uniforms.uSource, this.velocity.read.attach(0));
      gl.uniform1f(this.programs.advection.uniforms.dt, simDt);
      gl.uniform1f(this.programs.advection.uniforms.dissipation, velDiss);
      this.blit(this.velocity.write);
      this.velocity.swap();

      // 7. Advect dye
      gl.uniform1i(this.programs.advection.uniforms.uVelocity, this.velocity.read.attach(0));
      gl.uniform1i(this.programs.advection.uniforms.uSource, this.dye.read.attach(1));
      gl.uniform1f(this.programs.advection.uniforms.dissipation, dyeDiss);
      this.blit(this.dye.write);
      this.dye.swap();

      // 8. Display to transparent screen framebuffer with premultiplied alpha
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.programs.display.program);
      gl.uniform2f(this.programs.display.uniforms.texelSize, 1.0 / gl.drawingBufferWidth, 1.0 / gl.drawingBufferHeight);
      gl.uniform1i(this.programs.display.uniforms.uTexture, this.dye.read.attach(0));
      gl.uniform1f(this.programs.display.uniforms.alphaScale, this.config.ALPHA_SCALE);
      gl.uniform1f(this.programs.display.uniforms.bloomStrength, this.config.BLOOM_STRENGTH);
      gl.bindVertexArray(this.vao);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }
  }

  window.ShrineFluid = FluidSmokeEngine;
})();
