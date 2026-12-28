(() => {
  const { getAllDeities, getDeityById, pickBlessing } = window.ShrineDeities;
  const { computeIncenseProgress, formatRemainingTime, IncenseRenderer } = window.ShrineIncense;

  const audio = new window.ShrineAudio();
  const fluid = new window.ShrineFluid(document.getElementById('fluid-canvas'));
  const vfx = new window.ShrineVFX(
    document.getElementById('vfx-back'),
    document.getElementById('vfx-front')
  );

  const el = {
    vignette: document.getElementById('vignette'),
    scene: document.getElementById('shrine-scene'),
    backdrop: document.getElementById('backdrop-panel'),
    shrineBody: document.getElementById('shrine-body'),
    alcove: document.getElementById('alcove'),
    deityWrap: document.getElementById('deity-wrap'),
    doorsStage: document.getElementById('doors-stage'),
    doorSeamGlow: document.getElementById('door-seam-glow'),
    foregroundAltar: document.getElementById('foreground-altar'),
    censerBack: document.getElementById('censer-back'),
    censerFront: document.getElementById('censer-front'),
    incenseStation: document.getElementById('incense-station'),
    plaque: document.getElementById('shrine-plaque'),
    plaqueText: document.getElementById('plaque-text'),
    alcoveGlow: document.getElementById('alcove-glow'),
    deityImg: document.getElementById('deity-img'),
    incensePack: document.getElementById('incense-pack'),
    hudTop: document.getElementById('hud-top'),
    hudBottom: document.getElementById('hud-bottom'),
    incenseStatus: document.getElementById('incense-status'),
    blessingBanner: document.getElementById('blessing-banner'),
    blessingText: document.getElementById('blessing-text'),
    btnDeities: document.getElementById('btn-deities'),
    btnSettings: document.getElementById('btn-settings'),
    btnSound: document.getElementById('btn-sound'),
    btnSoundIcon: document.getElementById('btn-sound-icon'),
    btnClose: document.getElementById('btn-close'),
    drawerDeities: document.getElementById('drawer-deities'),
    drawerSettings: document.getElementById('drawer-settings'),
    deityGrid: document.getElementById('deity-grid'),
    btnImportCustom: document.getElementById('btn-import-custom'),
    durationPresets: document.getElementById('duration-presets'),
    inputBurnMin: document.getElementById('input-burn-min'),
    btnFastForward: document.getElementById('btn-fast-forward'),
    btnClearIncense: document.getElementById('btn-clear-incense'),
    volumeSlider: document.getElementById('volume-slider'),
    btnEmergencyRestore: document.getElementById('btn-emergency-restore'),
    jiaobeiProp: document.getElementById('jiaobei-prop'),
    jiaobeiPropCanvas: document.getElementById('jiaobei-prop-canvas'),
    jiaobeiModal: document.getElementById('jiaobei-modal'),
    jiaobeiBackdrop: document.getElementById('jiaobei-backdrop'),
    jiaobeiTitle: document.getElementById('jiaobei-title'),
    jiaobeiStreak: document.getElementById('jiaobei-streak'),
    btnCloseJiaobei: document.getElementById('btn-close-jiaobei'),
    jiaobeiWish: document.getElementById('jiaobei-wish'),
    jiaobeiStage: document.getElementById('jiaobei-stage'),
    jiaobeiCanvas: document.getElementById('jiaobei-canvas'),
    jiaobeiResultBadge: document.getElementById('jiaobei-result-badge'),
    jiaobeiResultTitle: document.getElementById('jiaobei-result-title'),
    jiaobeiResultDesc: document.getElementById('jiaobei-result-desc'),
    btnTossJiaobei: document.getElementById('btn-toss-jiaobei'),
    btnResetJiaobei: document.getElementById('btn-reset-jiaobei'),
    jiaobeiStats: document.getElementById('jiaobei-stats'),
    jiaobeiHistory: document.getElementById('jiaobei-history'),
    bindingDeityLabel: document.getElementById('binding-deity-label'),
    bindingNameRow: document.getElementById('binding-name-row'),
    inputBindingName: document.getElementById('input-binding-name'),
    inputBindingPlaque: document.getElementById('input-binding-plaque'),
    btnSaveBinding: document.getElementById('btn-save-binding'),
    btnResetBinding: document.getElementById('btn-reset-binding'),
    btnDeleteCustom: document.getElementById('btn-delete-custom'),
    customModal: document.getElementById('custom-deity-modal'),
    customModalBackdrop: document.getElementById('custom-modal-backdrop'),
    btnCloseCustomModal: document.getElementById('btn-close-custom-modal'),
    btnCancelCustom: document.getElementById('btn-cancel-custom'),
    btnConfirmCustom: document.getElementById('btn-confirm-custom'),
    btnRepickCustom: document.getElementById('btn-repick-custom'),
    customPreviewImg: document.getElementById('custom-preview-img'),
    inputCustomName: document.getElementById('input-custom-name'),
    inputCustomPlaque: document.getElementById('input-custom-plaque'),
    customAuraSwatches: document.getElementById('custom-aura-swatches'),
    updateGroup: document.getElementById('update-group'),
    appVersionBadge: document.getElementById('app-version-badge'),
    updateStatusText: document.getElementById('update-status-text'),
    updateNotesBox: document.getElementById('update-notes-box'),
    btnCheckUpdate: document.getElementById('btn-check-update'),
    applyUpdateWrap: document.getElementById('apply-update-wrap'),
    btnApplyUpdate: document.getElementById('btn-apply-update'),
    btnOpenGithub: document.getElementById('btn-open-github')
  };

  let pendingCustomPick = null;
  let pendingCustomAura = { primary: '#FFD15C', secondary: '#FF7043' };
  let isCheckingUpdate = false;
  let isApplyingUpdate = false;
  let latestReleaseUrl = 'https://github.com/kid1419/cyber-shrine';

  // --- Initialize Jiaobei (掷筊) side prop & 3D arena ---
  const jiaobeiLib = window.ShrineJiaobei;
  if (jiaobeiLib && el.jiaobeiPropCanvas) {
    jiaobeiLib.renderJiaobeiIcon(el.jiaobeiPropCanvas);
  }
  const jiaobeiArena = jiaobeiLib && el.jiaobeiCanvas
    ? new jiaobeiLib.JiaobeiArena(el.jiaobeiCanvas, {
        onBounce: (intensity, pitch) => audio.playJiaobeiBounce(intensity, pitch),
        onLanded: (result, st) => handleJiaobeiLanded(result, st)
      })
    : null;

  function renderJiaobeiTracker(st) {
    if (!st) return;
    el.jiaobeiStats.textContent = `圣 ${st.counts.sheng} · 笑 ${st.counts.xiao} · 阴 ${st.counts.yin}`;
    const hot = st.shengStreak >= 3;
    el.jiaobeiStreak.textContent = hot
      ? `连获 ${st.shengStreak} 圣杯！`
      : `连续圣杯 ${st.shengStreak} 次`;
    el.jiaobeiStreak.classList.toggle('hot', hot);
    el.jiaobeiHistory.innerHTML = '';
    for (const h of st.history) {
      const chip = document.createElement('span');
      chip.className = `jb-chip ${h.tone}`;
      chip.title = h.title;
      chip.textContent = h.short;
      el.jiaobeiHistory.appendChild(chip);
    }
  }

  function handleJiaobeiLanded(result, st) {
    audio.playJiaobeiOutcome(result.type);
    el.jiaobeiResultBadge.dataset.tone = result.tone;
    el.jiaobeiResultTitle.textContent = result.title;
    el.jiaobeiResultDesc.textContent = `${result.subtitle} — ${result.desc}`;
    renderJiaobeiTracker(st);

    if (result.type === 'sheng') {
      vfx.burstSparks(0.5, 0.54, st.shengStreak >= 3 ? 88 : 48, 0.38);
      if (st.shengStreak >= 3) {
        vfx.triggerShockwave(0.5, 0.52, 0.72, 0.95);
        showBlessing(`连获 ${st.shengStreak} 圣杯 · 神明大允！`);
      }
    }
  }

  function openJiaobeiModal() {
    closeDrawers();
    closeCustomDeityModal();
    const deity = getDeityById(appState?.selectedDeity, appState?.customDeities, appState?.plaqueOverrides);
    el.jiaobeiTitle.textContent = `向${deity.name}诚心掷筊`;
    el.jiaobeiModal.classList.add('open');
    el.jiaobeiModal.setAttribute('aria-hidden', 'false');
    if (jiaobeiArena) {
      requestAnimationFrame(() => jiaobeiArena.resize());
    }
  }

  function closeJiaobeiModal() {
    el.jiaobeiModal.classList.remove('open');
    el.jiaobeiModal.setAttribute('aria-hidden', 'true');
  }

  function triggerJiaobeiToss(forcedFaces = null) {
    if (!jiaobeiArena || jiaobeiArena.tossing) return;
    el.jiaobeiResultBadge.dataset.tone = '';
    el.jiaobeiResultTitle.textContent = '木筊飞旋中…';
    el.jiaobeiResultDesc.textContent = '心诚则灵，静候落地';
    audio.playJiaobeiToss();
    jiaobeiArena.toss(forcedFaces);
  }

  const SVG_SOUND_ON = '<svg class="u001-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  const SVG_SOUND_OFF = '<svg class="u001-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M23 9l-6 6M17 9l6 6"/></svg>';

  // --- Initialize official Lucian UX/UI interactive controls ---
  const lucian = window.ShrineLucianUI;
  lucian.initGlassButtons();
  lucian.initRollingButtons();

  const switchCtrls = lucian.initStretchySwitches(async (key, val) => {
    if (!appState) return;
    appState = await window.shrineAPI.updateState({ [key]: val });
    syncSettingsUI();
    if (key === 'highVfx' && appState.highVfx !== false) {
      vfx.setGodRayTarget(0.5);
    }
  });

  const volumeCtrl = lucian.initTiltingSlider(el.volumeSlider, {
    onInput: (vol) => {
      audio.configure(appState?.soundEnabled, vol);
    },
    onChange: async (vol) => {
      if (!appState) return;
      appState = await window.shrineAPI.updateState({ soundVolume: vol });
      syncSettingsUI();
    }
  });

  const durationTabsCtrl = lucian.initSlidingTabs(el.durationPresets, async (mins) => {
    if (!appState) return;
    appState = await window.shrineAPI.updateState({ burnDurationMinutes: mins });
    syncSettingsUI();
  });

  let appState = null;
  let timelineTimers = [];
  let blessingTimer = null;
  let isSwitchingDeity = false;
  let isExiting = false;
  let lastStatusText = '';

  // Camera scale, zoom kick, shake & 5-layer 3D parallax state
  let shrineHeightPx = 700;
  let stageBaseScale = 1.0;
  let camZoom = 1.0;
  let targetCamZoom = 1.0;
  let shakeAmp = 0;
  let targetMx = 0;
  let targetMy = 0;
  let curMx = 0;
  let curMy = 0;

  const currentAura = () => {
    const d = getDeityById(appState?.selectedDeity, appState?.customDeities, appState?.plaqueOverrides);
    return { primary: d.auraPrimary || '#ffd24c', secondary: d.auraSecondary || '#ff6f3c' };
  };

  const incense = new IncenseRenderer(document.getElementById('incense-canvas'), {
    onAudioLight: () => audio.playLightIncense(),
    onAudioInsert: () => {
      audio.playInsertIncense();
      const deity = getDeityById(appState?.selectedDeity, appState?.customDeities, appState?.plaqueOverrides);
      showBlessing(pickBlessing(deity));
    },
    onCeremonyComplete: () => updateIncenseHint(),
    onFlameUpdate: (nx, ny, intensity, scale) => vfx.setFlame(nx, ny, intensity, scale),
    onFlameClear: () => vfx.clearFlame(),
    onSparkBurst: (nx, ny, count, speed) => vfx.burstSparks(nx, ny, count, speed),
    onInsertBurst: (nx, ny) => {
      const aura = currentAura();
      vfx.triggerShockwave(nx, ny, 0.34, 0.72);
      vfx.burstSparks(nx, ny, 56, 0.42);
      fluid.splat(nx, ny, 0, -340, 0.75, 0.56, 0.25, 0.0045);
      shakeAmp = 4.5;
      void aura;
    },
    onEmberSmoke: (nx, ny) => {
      const aura = currentAura();
      fluid.splatIncense(nx, ny, aura.primary);
    }
  });

  function clearTimelineTimers() {
    while (timelineTimers.length) {
      clearTimeout(timelineTimers.pop());
    }
  }

  // True 1:1 native pixel sizing via --shrine-h (ZERO GPU transform upscale blur on 2K/3440x1440/4K!)
  function fitStageScale() {
    shrineHeightPx = Math.round(
      Math.max(460, Math.min(window.innerHeight * 0.88, (window.innerWidth * 0.90) / 1.20))
    );
    document.documentElement.style.setProperty('--shrine-h', `${shrineHeightPx}px`);
    stageBaseScale = 1.0;
    incense.resize();
    applySceneTransform();
  }

  function applySceneTransform() {
    const pScale = shrineHeightPx / 700;
    const sx = (Math.random() - 0.5) * shakeAmp * 2;
    const sy = (Math.random() - 0.5) * shakeAmp * 2;
    const finalScale = stageBaseScale * camZoom;
    // True 6-plane diorama camera pan (virtually zero flat card skew on shrine_frame!)
    el.scene.style.transform =
      `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) ` +
      `scale(${finalScale.toFixed(4)}) ` +
      `rotateY(${(curMx * 0.6).toFixed(2)}deg) ` +
      `rotateX(${(-curMy * 0.4).toFixed(2)}deg)`;

    // 1. Deep medallion behind shrine
    el.backdrop.style.transform =
      `translate3d(${(-curMx * 28 * pScale).toFixed(1)}px, ${(-curMy * 16 * pScale).toFixed(1)}px, ${(-78 * pScale).toFixed(1)}px) ` +
      `scale(${el.backdrop.classList.contains('visible') ? 1 : 0.84})`;
    // 2. Hollow interior deity recessed INSIDE alcove (alcove frame stays locked flush to shrine!)
    el.deityWrap.style.transform =
      `translate3d(${(-curMx * 11 * pScale).toFixed(1)}px, ${(-curMy * 5 * pScale).toFixed(1)}px, 0)`;
    // 3. Doors plane slightly ahead of shrine + gentle perspective swing exposing 6-sided wood thickness
    el.doorsStage.style.transform =
      `translate3d(${(curMx * 6 * pScale).toFixed(1)}px, ${(curMy * 3 * pScale).toFixed(1)}px, ${(28 * pScale).toFixed(1)}px)`;
    el.doorsStage.style.setProperty('--door-pan', `${(curMx * 3.5).toFixed(2)}deg`);
    // 4. Distant right-side incense + moon blocks station
    if (el.incenseStation.classList.contains('visible')) {
      el.incenseStation.style.transform =
        `translate3d(${(curMx * 22 * pScale).toFixed(1)}px, ${(curMy * 10 * pScale).toFixed(1)}px, 0)`;
    }
    // 5. Giant screen-hugging foreground censer shifts strongest
    const fgTx = (curMx * 38 * pScale).toFixed(1);
    const fgTy = (curMy * 14 * pScale).toFixed(1);
    el.censerBack.style.transform = `translateX(-50%) translate3d(${fgTx}px, ${fgTy}px, 0)`;
    el.censerFront.style.transform = `translateX(-50%) translate3d(${fgTx}px, ${fgTy}px, 0)`;
  }

  function syncBindingPanel(deity) {
    if (!deity) return;
    el.bindingDeityLabel.textContent = deity.name;
    el.inputBindingPlaque.value = deity.plaque || '';
    el.inputBindingPlaque.placeholder = `默认：${deity.defaultPlaque || '心诚则灵'}`;
    if (deity.isCustom) {
      el.bindingNameRow.hidden = false;
      el.inputBindingName.value = deity.name || '';
      el.btnDeleteCustom.hidden = false;
      el.btnResetBinding.hidden = true;
    } else {
      el.bindingNameRow.hidden = true;
      el.inputBindingName.value = '';
      el.btnDeleteCustom.hidden = true;
      el.btnResetBinding.hidden = !deity.hasPlaqueOverride;
    }
  }

  function applyPlaqueText(text) {
    const clean = String(text || '心诚则灵').trim() || '心诚则灵';
    el.plaqueText.textContent = clean;
    const len = Array.from(clean).length;
    el.plaque.classList.toggle('len-56', len >= 5 && len <= 6);
    el.plaque.classList.toggle('len-78', len >= 7);
  }

  function applyDeity(deity) {
    if (!deity) return;
    document.documentElement.style.setProperty('--aura-1', deity.auraPrimary || '#ffd24c');
    document.documentElement.style.setProperty('--aura-2', deity.auraSecondary || '#ff6f3c');
    vfx.setAuraColors(deity.auraPrimary || '#ffd24c', deity.auraSecondary || '#ff6f3c');
    applyPlaqueText(deity.plaque || '心诚则灵');
    el.deityImg.src = deity.assetPath;
    el.deityImg.alt = deity.name;
    syncBindingPanel(deity);
    renderDeityGrid();
  }

  function renderDeityGrid() {
    if (!appState) return;
    const all = getAllDeities(appState.customDeities, appState.plaqueOverrides);
    const byDeity = appState.incenseByDeity || {};
    const now = Date.now();
    el.deityGrid.innerHTML = '';
    for (const d of all) {
      const card = document.createElement('button');
      card.className = 'deity-card' + (d.id === appState.selectedDeity ? ' active' : '');
      const calc = computeIncenseProgress(byDeity[d.id], now);
      let dotHtml = '';
      if (calc.hasIncense && !calc.isBurnedOut) {
        dotHtml = `<span class="deity-lit-dot" title="香火燃烧中 · 剩余 ${formatRemainingTime(calc.remainingMs)}"></span>`;
      } else if (calc.hasIncense && calc.isBurnedOut) {
        dotHtml = '<span class="deity-lit-dot out" title="香火已燃尽"></span>';
      }
      card.innerHTML = `
        ${dotHtml}
        <img src="${d.assetPath}" alt="${d.name}" draggable="false" />
        <span class="name">${d.name}</span>
        <span class="tag">${d.plaque || '心诚则灵'}</span>
      `;
      card.addEventListener('click', () => switchDeity(d.id));
      el.deityGrid.appendChild(card);
    }
  }

  function setCustomAura(primary, secondary) {
    pendingCustomAura = { primary, secondary };
    el.customAuraSwatches.querySelectorAll('.aura-swatch').forEach((btn) => {
      const active = btn.dataset.primary === primary;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  function openCustomDeityModal(pick) {
    pendingCustomPick = pick;
    closeDrawers();
    closeJiaobeiModal();
    el.customPreviewImg.src = pick.previewUrl;
    el.inputCustomName.value = pick.suggestedName || '';
    el.inputCustomPlaque.value = '心诚则灵';
    setCustomAura('#FFD15C', '#FF7043');
    el.customModal.classList.add('open');
    el.customModal.setAttribute('aria-hidden', 'false');
    setTimeout(() => {
      el.inputCustomName.focus();
      el.inputCustomName.select();
    }, 80);
  }

  function closeCustomDeityModal() {
    el.customModal.classList.remove('open');
    el.customModal.setAttribute('aria-hidden', 'true');
  }

  function syncSettingsUI() {
    if (!appState) return;
    const highVfx = appState.highVfx !== false;
    fluid.setEnabled(highVfx);
    vfx.setEnabled(highVfx);

    audio.configure(appState.soundEnabled, appState.soundVolume);
    const soundOn = Boolean(appState.soundEnabled);
    el.btnSoundIcon.innerHTML = soundOn ? SVG_SOUND_ON : SVG_SOUND_OFF;
    el.btnSound.classList.toggle('is-muted', !soundOn);

    switchCtrls.setSwitch('highVfx', highVfx);
    switchCtrls.setSwitch('soundEnabled', soundOn);
    switchCtrls.setSwitch('hideIcons', Boolean(appState.hideIcons));
    switchCtrls.setSwitch('hideTaskbar', Boolean(appState.hideTaskbar));
    switchCtrls.setSwitch('hideWindows', Boolean(appState.hideWindows));

    volumeCtrl.setValue(appState.soundVolume ?? 0.7);
    el.inputBurnMin.value = String(appState.burnDurationMinutes ?? 60);
    durationTabsCtrl.setActiveValue(appState.burnDurationMinutes ?? 60);
    if (el.appVersionBadge && appState.appVersion) {
      el.appVersionBadge.textContent = `v${appState.appVersion}`;
    }
    if (appState.repoUrl) {
      latestReleaseUrl = appState.repoUrl;
    }
  }

  function showBlessing(text) {
    el.blessingText.textContent = text;
    el.blessingBanner.classList.add('show');
    if (blessingTimer) clearTimeout(blessingTimer);
    blessingTimer = setTimeout(() => {
      el.blessingBanner.classList.remove('show');
    }, 3600);
  }

  function closeDrawers() {
    el.drawerDeities.classList.remove('open');
    el.drawerSettings.classList.remove('open');
    el.drawerDeities.setAttribute('aria-hidden', 'true');
    el.drawerSettings.setAttribute('aria-hidden', 'true');
  }

  function toggleDrawer(target) {
    const isOpen = target.classList.contains('open');
    closeDrawers();
    if (!isOpen) {
      target.classList.add('open');
      target.setAttribute('aria-hidden', 'false');
      if (target === el.drawerDeities) {
        renderDeityGrid();
      } else if (target === el.drawerSettings) {
        requestAnimationFrame(() => durationTabsCtrl.refresh());
      }
    }
  }

  function updateIncenseHint(calc) {
    const c = calc || computeIncenseProgress(appState?.incense, Date.now());
    const deity = getDeityById(appState?.selectedDeity, appState?.customDeities, appState?.plaqueOverrides);
    const dName = deity ? deity.name : '神像';
    let text = `点击右侧香筒为${dName}请香（一炷三支）`;
    let shouldPulse = true;

    if (incense.isAnimating()) {
      text = `正在为${dName}点香…`;
      shouldPulse = false;
    } else if (c.hasIncense && !c.isBurnedOut) {
      const pct = Math.round(c.remainingRatio * 100);
      text = `${dName}香火燃烧中 · 剩余 ${formatRemainingTime(c.remainingMs)}（约 ${pct}%）`;
      shouldPulse = false;
    } else if (c.hasIncense && c.isBurnedOut) {
      text = `${dName}香火已燃尽 · 点击香筒可清灰续新香`;
      shouldPulse = true;
    }

    if (text !== lastStatusText) {
      lastStatusText = text;
      el.incenseStatus.textContent = text;
    }
    el.incensePack.classList.toggle('pulse-hint', shouldPulse);
  }

  // --- Choreographed Cinema Entrance Sequence ---
  function runEnterCeremony(statePayload, openSettingsAfter = false) {
    clearTimelineTimers();
    isExiting = false;
    closeDrawers();
    closeJiaobeiModal();
    closeCustomDeityModal();
    appState = statePayload;

    syncSettingsUI();
    const deity = getDeityById(appState.selectedDeity, appState.customDeities, appState.plaqueOverrides);
    applyDeity(deity);
    incense.setState(appState.incense);
    updateIncenseHint();

    // Reset visuals
    el.vignette.classList.remove('visible');
    el.backdrop.classList.remove('visible');
    el.shrineBody.classList.remove('visible');
    el.foregroundAltar.classList.remove('visible');
    el.incenseStation.classList.remove('visible');
    el.doorsStage.classList.remove('open');
    el.doorSeamGlow.classList.remove('flare');
    el.hudTop.classList.remove('visible');
    el.hudBottom.classList.remove('visible');
    camZoom = 0.88;
    targetCamZoom = 1.0;
    shakeAmp = 0;

    // t = 0ms: WebGL2 Navier-Stokes fluid smoke billows fiercely inward + backdrop medallion fades in
    timelineTimers.push(setTimeout(() => {
      el.vignette.classList.add('visible');
      el.backdrop.classList.add('visible');
      fluid.triggerEntranceBillow(deity.auraPrimary);
      vfx.setGodRayTarget(0.28);
      audio.playMistAppear();
    }, 30));

    // t = 620ms: 88%-height Shrine rises through smoke & giant foreground censer emerges at bottom edge!
    timelineTimers.push(setTimeout(() => {
      el.shrineBody.classList.add('visible');
      el.foregroundAltar.classList.add('visible');
      fluid.triggerRadialPart(deity.auraPrimary);
      vfx.triggerShockwave(0.5, 0.54, 0.72, 1.0);
    }, 620));

    // t = 820ms: Distant right-side incense station settles in cleanly
    timelineTimers.push(setTimeout(() => {
      el.incenseStation.classList.add('visible');
    }, 820));

    // t = 1480ms: Center door seam flares with blinding sacred gold light!
    timelineTimers.push(setTimeout(() => {
      el.doorSeamGlow.classList.add('flare');
      vfx.spikeGodRays(0.9, 0.6);
    }, 1480));

    // t = 1660ms: Doors burst open + Volumetric God Rays spike + Fluid Door Plumes + Sparks + Camera Kick!
    timelineTimers.push(setTimeout(() => {
      el.doorsStage.classList.add('open');
      el.doorSeamGlow.classList.remove('flare');
      fluid.triggerDoorBurst(deity.auraPrimary);
      vfx.spikeGodRays(1.55, 0.52);
      vfx.triggerShockwave(0.5, 0.52, 0.88, 1.15);
      vfx.burstSparks(0.5, 0.52, 85, 0.46);
      targetCamZoom = 1.045;
      shakeAmp = 5.5;
      audio.playDoorOpen();
    }, 1660));

    // t = 2120ms: Smooth camera settle back to grand 1.0
    timelineTimers.push(setTimeout(() => {
      targetCamZoom = 1.0;
    }, 2120));

    // t = 2480ms: Floating HUD pills appear cleanly
    timelineTimers.push(setTimeout(() => {
      el.hudTop.classList.add('visible');
      el.hudBottom.classList.add('visible');
      if (openSettingsAfter) {
        toggleDrawer(el.drawerSettings);
      }
    }, 2480));
  }

  function runExitCeremony() {
    if (isExiting) return;
    isExiting = true;
    clearTimelineTimers();
    closeDrawers();
    closeJiaobeiModal();
    closeCustomDeityModal();

    el.hudTop.classList.remove('visible');
    el.hudBottom.classList.remove('visible');
    el.blessingBanner.classList.remove('show');
    el.doorsStage.classList.remove('open');
    el.doorSeamGlow.classList.remove('flare');
    vfx.setGodRayTarget(0);
    vfx.clearFlame();
    fluid.setFadeOut(true);
    audio.playDoorClose();
    targetCamZoom = 0.9;

    timelineTimers.push(setTimeout(() => {
      el.shrineBody.classList.remove('visible');
      el.foregroundAltar.classList.remove('visible');
      el.incenseStation.classList.remove('visible');
      el.backdrop.classList.remove('visible');
      el.vignette.classList.remove('visible');
    }, 170));

    timelineTimers.push(setTimeout(() => {
      fluid.clearAll();
      window.shrineAPI.notifyExitDone();
    }, 460));
  }

  async function switchDeity(deityId) {
    if (!appState || isSwitchingDeity || deityId === appState.selectedDeity) return;
    isSwitchingDeity = true;
    closeDrawers();
    el.blessingBanner.classList.remove('show');

    el.doorsStage.classList.remove('open');
    vfx.setGodRayTarget(0.18);
    audio.playDoorClose();

    await new Promise((r) => setTimeout(r, 560));

    appState = await window.shrineAPI.updateState({ selectedDeity: deityId });
    const nextDeity = getDeityById(appState.selectedDeity, appState.customDeities, appState.plaqueOverrides);
    applyDeity(nextDeity);
    incense.setState(appState.incense);
    updateIncenseHint();

    el.doorSeamGlow.classList.add('flare');
    await new Promise((r) => setTimeout(r, 200));
    el.doorSeamGlow.classList.remove('flare');

    el.doorsStage.classList.add('open');
    fluid.triggerDoorBurst(nextDeity.auraPrimary);
    vfx.spikeGodRays(1.38, 0.50);
    vfx.triggerShockwave(0.5, 0.52, 0.78, 0.95);
    vfx.burstSparks(0.5, 0.52, 68, 0.42);
    shakeAmp = 3.8;
    audio.playSwitchDeity();
    audio.playDoorOpen();

    setTimeout(() => {
      isSwitchingDeity = false;
    }, 850);
  }

  // --- Event Listeners ---
  el.incensePack.addEventListener('click', async () => {
    if (incense.isAnimating() || isExiting) return;
    el.incensePack.style.transform = 'scale(0.94)';
    setTimeout(() => { el.incensePack.style.transform = ''; }, 160);

    appState = await window.shrineAPI.lightIncense();
    incense.startLightingCeremony(appState.incense);
    updateIncenseHint();
    renderDeityGrid();
  });

  el.plaque.addEventListener('click', () => toggleDrawer(el.drawerDeities));
  el.btnDeities.addEventListener('click', () => toggleDrawer(el.drawerDeities));
  el.btnSettings.addEventListener('click', () => toggleDrawer(el.drawerSettings));

  document.querySelectorAll('[data-close-drawer]').forEach((btn) => {
    btn.addEventListener('click', () => closeDrawers());
  });

  el.btnSound.addEventListener('click', async () => {
    if (!appState) return;
    appState = await window.shrineAPI.updateState({ soundEnabled: !appState.soundEnabled });
    syncSettingsUI();
  });

  el.btnClose.addEventListener('click', () => {
    window.shrineAPI.requestClose(false);
  });

  async function saveCurrentBinding() {
    if (!appState) return;
    const deity = getDeityById(appState.selectedDeity, appState.customDeities, appState.plaqueOverrides);
    const nextPlaque = el.inputBindingPlaque.value.trim();
    const payload = { deityId: deity.id, plaque: nextPlaque };
    if (deity.isCustom) {
      payload.name = el.inputBindingName.value.trim() || deity.name;
    }
    const res = await window.shrineAPI.updateDeityMeta(payload);
    if (res && res.ok && res.state) {
      appState = res.state;
      const updated = getDeityById(appState.selectedDeity, appState.customDeities, appState.plaqueOverrides);
      applyDeity(updated);
      audio.playSwitchDeity();
      showBlessing(`${updated.name}牌匾已绑定为「${updated.plaque}」`);
    }
  }

  el.btnSaveBinding.addEventListener('click', () => saveCurrentBinding());
  el.inputBindingPlaque.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveCurrentBinding();
    }
  });
  el.inputBindingName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveCurrentBinding();
    }
  });

  el.btnResetBinding.addEventListener('click', async () => {
    if (!appState) return;
    const deity = getDeityById(appState.selectedDeity, appState.customDeities, appState.plaqueOverrides);
    const res = await window.shrineAPI.updateDeityMeta({ deityId: deity.id, plaque: '' });
    if (res && res.ok && res.state) {
      appState = res.state;
      const updated = getDeityById(appState.selectedDeity, appState.customDeities, appState.plaqueOverrides);
      applyDeity(updated);
      showBlessing(`已恢复默认牌匾「${updated.plaque}」`);
    }
  });

  el.btnDeleteCustom.addEventListener('click', async () => {
    if (!appState) return;
    const deity = getDeityById(appState.selectedDeity, appState.customDeities, appState.plaqueOverrides);
    if (!deity.isCustom) return;
    const res = await window.shrineAPI.deleteCustomDeity(deity.id);
    if (res && res.ok && res.state) {
      appState = res.state;
      const nextDeity = getDeityById(appState.selectedDeity, appState.customDeities, appState.plaqueOverrides);
      applyDeity(nextDeity);
      incense.setState(appState.incense);
      updateIncenseHint();
      showBlessing(`已移出自定义神像：${deity.name}`);
    }
  });

  async function pickAndOpenCustomModal() {
    const pick = await window.shrineAPI.pickCustomDeityImage();
    if (pick && !pick.canceled && pick.srcPath) {
      openCustomDeityModal(pick);
    }
  }

  async function confirmCustomDeityCreate() {
    if (!pendingCustomPick) return;
    const name = el.inputCustomName.value.trim() || pendingCustomPick.suggestedName || '自定义神像';
    const plaque = el.inputCustomPlaque.value.trim() || '心诚则灵';
    const res = await window.shrineAPI.createCustomDeity({
      srcPath: pendingCustomPick.srcPath,
      name,
      plaque,
      auraPrimary: pendingCustomAura.primary,
      auraSecondary: pendingCustomAura.secondary
    });
    if (res && res.ok && res.state) {
      appState = res.state;
      pendingCustomPick = null;
      closeCustomDeityModal();
      closeDrawers();
      const created = getDeityById(appState.selectedDeity, appState.customDeities, appState.plaqueOverrides);
      applyDeity(created);
      incense.setState(appState.incense);
      updateIncenseHint();
      vfx.spikeGodRays(1.3, 0.5);
      vfx.burstSparks(0.5, 0.52, 60, 0.4);
      audio.playSwitchDeity();
      showBlessing(`已请入【${created.name}】· 牌匾「${created.plaque}」`);
    }
  }

  el.btnImportCustom.addEventListener('click', () => pickAndOpenCustomModal());
  el.btnRepickCustom.addEventListener('click', () => pickAndOpenCustomModal());
  el.btnCloseCustomModal.addEventListener('click', () => closeCustomDeityModal());
  el.btnCancelCustom.addEventListener('click', () => closeCustomDeityModal());
  el.customModalBackdrop.addEventListener('click', () => closeCustomDeityModal());
  el.btnConfirmCustom.addEventListener('click', () => confirmCustomDeityCreate());
  el.inputCustomName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      el.inputCustomPlaque.focus();
      el.inputCustomPlaque.select();
    }
  });
  el.inputCustomPlaque.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      confirmCustomDeityCreate();
    }
  });
  el.customAuraSwatches.querySelectorAll('.aura-swatch').forEach((btn) => {
    btn.addEventListener('click', () => setCustomAura(btn.dataset.primary, btn.dataset.secondary));
  });

  el.inputBurnMin.addEventListener('change', async () => {
    const mins = Math.max(0.5, Math.min(10080, Number(el.inputBurnMin.value) || 60));
    appState = await window.shrineAPI.updateState({ burnDurationMinutes: mins });
    syncSettingsUI();
  });

  el.btnFastForward.addEventListener('click', async () => {
    appState = await window.shrineAPI.fastForwardIncense(0.2);
    incense.setState(appState.incense);
    updateIncenseHint();
    renderDeityGrid();
    audio.playSwitchDeity();
  });

  el.btnClearIncense.addEventListener('click', async () => {
    appState = await window.shrineAPI.clearIncense();
    incense.setState(null);
    updateIncenseHint();
    renderDeityGrid();
  });

  el.btnEmergencyRestore.addEventListener('click', () => {
    window.shrineAPI.forceRestore();
  });

  // --- Jiaobei (掷筊) Event Listeners ---
  el.jiaobeiProp.addEventListener('click', () => openJiaobeiModal());
  el.btnCloseJiaobei.addEventListener('click', () => closeJiaobeiModal());
  el.jiaobeiBackdrop.addEventListener('click', () => closeJiaobeiModal());
  el.btnTossJiaobei.addEventListener('click', () => triggerJiaobeiToss());
  el.jiaobeiStage.addEventListener('click', () => triggerJiaobeiToss());
  el.btnResetJiaobei.addEventListener('click', () => {
    if (!jiaobeiArena) return;
    const st = jiaobeiArena.reset();
    el.jiaobeiResultBadge.dataset.tone = '';
    el.jiaobeiResultTitle.textContent = '请诚心问事';
    el.jiaobeiResultDesc.textContent = '默念心愿后点击「诚心掷筊」或轻点木筊盘';
    renderJiaobeiTracker(st);
  });

  window.addEventListener('mousemove', (e) => {
    const nx = e.clientX / Math.max(1, window.innerWidth);
    const ny = e.clientY / Math.max(1, window.innerHeight);
    targetMx = (nx - 0.5) * 2;
    targetMy = (ny - 0.5) * 2;
    fluid.splatMouse(nx, ny);
  });

  window.addEventListener('mouseleave', () => {
    targetMx = 0;
    targetMy = 0;
  });

  window.addEventListener('keydown', (e) => {
    const customOpen = el.customModal.classList.contains('open');
    const jiaobeiOpen = el.jiaobeiModal.classList.contains('open');
    if (e.key === 'Escape') {
      if (customOpen) {
        closeCustomDeityModal();
      } else if (jiaobeiOpen) {
        closeJiaobeiModal();
      } else if (el.drawerDeities.classList.contains('open') || el.drawerSettings.classList.contains('open')) {
        closeDrawers();
      } else {
        window.shrineAPI.requestClose(false);
      }
    } else if (jiaobeiOpen && !customOpen && (e.key === ' ' || e.key === 'Enter')) {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
        e.preventDefault();
        triggerJiaobeiToss();
      }
    }
  });

  window.addEventListener('resize', () => {
    fitStageScale();
    fluid.resize();
    vfx.resize();
    incense.resize();
    if (jiaobeiArena) jiaobeiArena.resize();
  });

  // --- IPC Wiring ---
  window.shrineAPI.onEnter((payload) => {
    fitStageScale();
    fluid.resize();
    vfx.resize();
    incense.resize();
    runEnterCeremony(payload.state, payload.openSettings);
  });

  window.shrineAPI.onExit(() => {
    runExitCeremony();
  });

  async function runCheckUpdate() {
    if (isCheckingUpdate || isApplyingUpdate) return;
    isCheckingUpdate = true;
    el.updateStatusText.className = 'update-status';
    el.updateStatusText.textContent = '正在连接 GitHub 检查更新…';
    el.applyUpdateWrap.hidden = true;
    el.updateNotesBox.hidden = true;
    try {
      const res = await window.shrineAPI.checkForUpdates();
      if (!res || !res.ok) {
        el.updateStatusText.className = 'update-status err';
        el.updateStatusText.textContent = (res && res.error) ? res.error : '检查更新失败，请稍后重试。';
        return;
      }
      if (res.releaseUrl) latestReleaseUrl = res.releaseUrl;
      if (res.hasUpdate) {
        el.updateStatusText.className = 'update-status available';
        el.updateStatusText.textContent = `发现新版本 v${res.latestVersion}（当前 v${res.currentVersion}）`;
        el.applyUpdateWrap.hidden = false;
        if (res.releaseNotes) {
          el.updateNotesBox.textContent = res.releaseNotes;
          el.updateNotesBox.hidden = false;
        }
      } else {
        el.updateStatusText.className = 'update-status ok';
        el.updateStatusText.textContent = `已是最新版本 v${res.currentVersion}`;
      }
    } catch (err) {
      el.updateStatusText.className = 'update-status err';
      el.updateStatusText.textContent = `检查更新异常：${err.message}`;
    } finally {
      isCheckingUpdate = false;
    }
  }

  async function runApplyUpdate() {
    if (isApplyingUpdate) return;
    isApplyingUpdate = true;
    el.updateStatusText.className = 'update-status available';
    el.updateStatusText.textContent = '正在拉取线上更新，完成后将自动重启…';
    el.btnApplyUpdate.disabled = true;
    try {
      const res = await window.shrineAPI.applyOnlineUpdate();
      if (res && res.ok) {
        el.updateStatusText.className = 'update-status ok';
        el.updateStatusText.textContent = res.message || '更新完成！';
        if (res.updated) {
          showBlessing('更新完成，正在自动重启神龛…');
        } else {
          el.applyUpdateWrap.hidden = true;
        }
      } else {
        el.updateStatusText.className = 'update-status err';
        el.updateStatusText.textContent = (res && res.error) ? res.error : '更新失败，可前往 GitHub 手动下载。';
        if (res && res.releaseUrl) latestReleaseUrl = res.releaseUrl;
      }
    } catch (err) {
      el.updateStatusText.className = 'update-status err';
      el.updateStatusText.textContent = `更新异常：${err.message}`;
    } finally {
      el.btnApplyUpdate.disabled = false;
      isApplyingUpdate = false;
    }
  }

  el.btnCheckUpdate.addEventListener('click', () => runCheckUpdate());
  el.btnApplyUpdate.addEventListener('click', () => runApplyUpdate());
  el.btnOpenGithub.addEventListener('click', () => window.shrineAPI.openExternal(latestReleaseUrl));

  window.shrineAPI.onOpenSettings(() => {
    toggleDrawer(el.drawerSettings);
  });

  window.shrineAPI.onCheckUpdate(() => {
    if (!el.drawerSettings.classList.contains('open')) {
      toggleDrawer(el.drawerSettings);
    }
    setTimeout(() => {
      if (el.updateGroup) el.updateGroup.scrollIntoView({ behavior: 'smooth', block: 'end' });
      runCheckUpdate();
    }, 220);
  });

  // --- Main Render Loop ---
  let lastTs = performance.now();
  let lastHintUpdate = 0;

  function tick(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    // Smooth camera zoom, micro-shake decay & 3D parallax lerp
    camZoom += (targetCamZoom - camZoom) * Math.min(1, dt * 6.5);
    shakeAmp *= Math.pow(0.015, dt);
    if (shakeAmp < 0.08) shakeAmp = 0;
    curMx += (targetMx - curMx) * Math.min(1, dt * 5.2);
    curMy += (targetMy - curMy) * Math.min(1, dt * 5.2);
    applySceneTransform();

    const useHighVfx = !appState || appState.highVfx !== false;
    const calc = incense.updateAndDraw(dt, Date.now(), useHighVfx && fluid.ready);
    fluid.stepAndRender(dt);
    vfx.stepAndRender(dt);

    if (ts - lastHintUpdate > 250) {
      lastHintUpdate = ts;
      updateIncenseHint(calc);
    }

    requestAnimationFrame(tick);
  }

  fitStageScale();
  requestAnimationFrame(tick);
})();
