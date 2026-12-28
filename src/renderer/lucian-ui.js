// Lucian UX/UI Prompt #001 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#001
// Lucian UX/UI Prompt #009 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#009
// Lucian UX/UI Prompt #013 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#013
// Lucian UX/UI Prompt #017 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#017
// Lucian UX/UI Prompt #039 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#039

(() => {
  const prefersReduced = () =>
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // #001 Liquid glass button: magnetic pull + cursor-tracking specular sheen
  function initGlassButtons() {
    const roots = document.querySelectorAll('.u001');
    roots.forEach((root) => {
      const btn = root.querySelector('.u001-btn');
      const mag = root.querySelector('.u001-mag');
      if (!btn || !mag) return;

      root.addEventListener('pointermove', (e) => {
        const r = btn.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const pull = prefersReduced() ? 0 : Math.max(0, 1 - Math.hypot(dx, dy) / 140);
        mag.style.translate = `${(dx * 0.14 * pull).toFixed(1)}px ${(dy * 0.14 * pull).toFixed(1)}px`;
        btn.style.setProperty('--mx', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
        btn.style.setProperty('--my', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
      });

      root.addEventListener('pointerleave', () => {
        mag.style.translate = '0px 0px';
      });
    });
  }

  // #009 Rolling label button: split characters for staggered roll-up hover
  function initRollingButtons() {
    document.querySelectorAll('.u009-face').forEach((face) => {
      if (face.childElementCount > 0) return;
      const text = face.dataset.t || '';
      Array.from(text).forEach((ch, i) => {
        const span = document.createElement('span');
        const safe = ch === ' ' ? '\u00a0' : ch;
        span.textContent = safe;
        span.dataset.c = safe;
        span.style.setProperty('--i', String(i));
        face.appendChild(span);
      });
    });
  }

  // #013 Stretchy switch: rubber-stretch knob + pointer drag + SVG cross/check draw
  function initStretchySwitches(onChange) {
    const controllers = new Map();

    document.querySelectorAll('.u013').forEach((root) => {
      const sw = root.querySelector('.u013-sw');
      const knob = root.querySelector('.u013-knob');
      const key = root.dataset.setting;
      if (!sw || !knob || !key) return;

      let on = false;
      let stretchTimer = 0;

      function apply(next, animate) {
        on = Boolean(next);
        root.classList.toggle('is-on', on);
        sw.setAttribute('aria-checked', String(on));
        if (animate && !prefersReduced()) {
          root.classList.add('is-stretch');
          clearTimeout(stretchTimer);
          stretchTimer = setTimeout(() => root.classList.remove('is-stretch'), 160);
        }
      }

      function emit(next) {
        apply(next, true);
        if (typeof onChange === 'function') onChange(key, next);
      }

      let drag = null;
      sw.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        drag = { x: e.clientX, moved: false, start: on ? 28 : 4 };
        sw.setPointerCapture(e.pointerId);
      });

      sw.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x;
        if (Math.abs(dx) > 4) drag.moved = true;
        if (!drag.moved) return;
        root.classList.add('is-drag');
        const x = Math.max(4, Math.min(28, drag.start + dx));
        knob.style.left = `${x}px`;
        knob.style.width = `${22 + Math.min(10, Math.abs(dx) * 0.25)}px`;
      });

      const endDrag = () => {
        if (!drag) return;
        const d = drag;
        drag = null;
        root.classList.remove('is-drag');
        const x = parseFloat(knob.style.left || (on ? '28' : '4'));
        knob.style.left = '';
        knob.style.width = '';
        if (d.moved) {
          emit(x > 16);
          sw._skipClick = true;
        }
      };

      sw.addEventListener('pointerup', endDrag);
      sw.addEventListener('pointercancel', endDrag);
      sw.addEventListener('click', () => {
        if (sw._skipClick) {
          sw._skipClick = false;
          return;
        }
        emit(!on);
      });

      controllers.set(key, { set: (val) => apply(val, false) });
    });

    return {
      setSwitch: (key, val) => {
        const ctrl = controllers.get(key);
        if (ctrl) ctrl.set(val);
      }
    };
  }

  // #017 Tilting value bubble slider: velocity-tilting tooltip + keyboard arrows
  function initTiltingSlider(root, { onInput, onChange } = {}) {
    if (!root) return { setValue: () => {} };
    const track = root.querySelector('.u017-track');
    const thumb = root.querySelector('.u017-thumb');
    const out = root.querySelector('.u017-val');
    const label = root.querySelector('.u017-label-val');
    const bub = root.querySelector('.u017-bub');
    const ticks = Array.from(root.querySelectorAll('.u017-ticks span'));
    if (!track || !thumb || !out || !bub) return { setValue: () => {} };

    let v = 0.7;
    let lastX = 0;
    let lastT = 0;
    let stillTimer = 0;

    function render() {
      const pct = Math.round(v * 100);
      root.style.setProperty('--v', v.toFixed(4));
      out.textContent = `${pct}%`;
      if (label) label.textContent = `${pct}%`;
      thumb.setAttribute('aria-valuenow', String(pct));
      thumb.setAttribute('aria-valuetext', `${pct}%`);
      ticks.forEach((t, i) => t.classList.toggle('on', i / Math.max(1, ticks.length - 1) <= v + 0.001));
    }

    function tilt(deg) {
      if (prefersReduced()) return;
      bub.style.setProperty('--tilt', `${Math.max(-22, Math.min(22, deg)).toFixed(1)}deg`);
      clearTimeout(stillTimer);
      stillTimer = setTimeout(() => bub.style.setProperty('--tilt', '0deg'), 95);
    }

    function setFromClientX(clientX, isFinal) {
      const r = track.getBoundingClientRect();
      if (!r.width) return;
      const p = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      v = Math.round(p * 20) / 20;
      render();
      if (isFinal) {
        if (typeof onChange === 'function') onChange(v);
      } else if (typeof onInput === 'function') {
        onInput(v);
      }
    }

    track.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      track.setPointerCapture(e.pointerId);
      root.classList.add('is-drag');
      lastX = e.clientX;
      lastT = performance.now();
      setFromClientX(e.clientX, false);
      thumb.focus({ preventScroll: true });
    });

    track.addEventListener('pointermove', (e) => {
      if (!track.hasPointerCapture(e.pointerId)) return;
      const now = performance.now();
      const vel = (e.clientX - lastX) / Math.max(8, now - lastT);
      lastX = e.clientX;
      lastT = now;
      tilt(-vel * 14);
      setFromClientX(e.clientX, false);
    });

    const end = (e) => {
      if (!root.classList.contains('is-drag')) return;
      root.classList.remove('is-drag');
      bub.style.setProperty('--tilt', '0deg');
      setFromClientX(e.clientX, true);
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);

    thumb.addEventListener('keydown', (e) => {
      const map = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05, PageUp: 0.2, PageDown: -0.2 };
      let d = map[e.key];
      if (e.key === 'Home') d = -1;
      if (e.key === 'End') d = 1;
      if (d === undefined) return;
      e.preventDefault();
      v = Math.max(0, Math.min(1, Math.round((v + d) * 20) / 20));
      tilt(d > 0 ? -9 : 9);
      render();
      if (typeof onInput === 'function') onInput(v);
      if (typeof onChange === 'function') onChange(v);
    });

    render();
    return {
      setValue: (next) => {
        const clamped = Math.max(0, Math.min(1, Number(next)));
        v = Number.isFinite(clamped) ? clamped : 0.7;
        render();
      }
    };
  }

  // #039 Sliding pill tabs: spring-gliding pill indicator + arrow key navigation
  function initSlidingTabs(root, onSelect) {
    if (!root) return { setActiveValue: () => {}, refresh: () => {} };
    const tabs = Array.from(root.querySelectorAll('.u039-tab'));
    const pill = root.querySelector('.u039-pill');
    if (!tabs.length || !pill) return { setActiveValue: () => {}, refresh: () => {} };

    let cur = -1;

    function movePill(animate) {
      if (cur < 0 || !tabs[cur]) {
        pill.style.opacity = '0';
        return;
      }
      const t = tabs[cur];
      if (!t.offsetWidth) {
        // Drawer may be hidden on initial sync; recalc when opened
        return;
      }
      pill.style.opacity = '1';
      if (!animate || prefersReduced()) pill.style.transition = 'none';
      pill.style.setProperty('--x', `${t.offsetLeft}px`);
      pill.style.setProperty('--w', `${t.offsetWidth}px`);
      if (!animate || prefersReduced()) {
        void pill.offsetWidth;
        pill.style.transition = '';
      }
    }

    function setActiveIndex(i, focus, emit, animate = true) {
      cur = i;
      tabs.forEach((t, k) => {
        const active = k === i;
        t.setAttribute('aria-selected', String(active));
        t.tabIndex = active || (i < 0 && k === 0) ? 0 : -1;
      });
      if (focus && i >= 0 && tabs[i]) tabs[i].focus();
      movePill(animate);
      if (emit && i >= 0 && typeof onSelect === 'function') {
        onSelect(Number(tabs[i].dataset.min));
      }
    }

    tabs.forEach((t, i) => {
      t.addEventListener('click', () => setActiveIndex(i, false, true, true));
      t.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        setActiveIndex((i + d + tabs.length) % tabs.length, true, true, true);
      });
    });

    return {
      setActiveValue: (minVal) => {
        const idx = tabs.findIndex((t) => Number(t.dataset.min) === Number(minVal));
        setActiveIndex(idx, false, false, false);
      },
      refresh: () => movePill(false)
    };
  }

  window.ShrineLucianUI = {
    initGlassButtons,
    initRollingButtons,
    initStretchySwitches,
    initTiltingSlider,
    initSlidingTabs
  };
})();
