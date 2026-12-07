/* Lumina Pro Studio — UI Controller, History Stack, AI Segmentation & Full-Res Export */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const HSL_META = [
    { name: 'Red', color: '#ff4b4b' },
    { name: 'Orange', color: '#ff9642' },
    { name: 'Yellow', color: '#f5d742' },
    { name: 'Green', color: '#4cd964' },
    { name: 'Aqua', color: '#38d9d9' },
    { name: 'Blue', color: '#448aff' },
    { name: 'Purple', color: '#a864ff' },
    { name: 'Magenta', color: '#ff4fa3' }
  ];

  const PRESETS = [
    { name: 'Original', swatch: 'linear-gradient(135deg,#333,#555)', patch: {} },
    { name: 'Natural HDR', swatch: 'linear-gradient(135deg,#5a7a6a,#d4a63f)', patch: { light: { contrast: 12, highlights: -24, shadows: 28 }, color: { vibrance: 18 }, optics: { sharpness: 24 } } },
    { name: 'Deep Fusion', swatch: 'linear-gradient(135deg,#2c3e50,#b07d4f)', patch: { light: { exposure: 4, contrast: 18, highlights: -16, shadows: 14 }, color: { temp: 6, vibrance: 14 }, optics: { sharpness: 34 } } },
    { name: '35mm Film', swatch: 'linear-gradient(135deg,#4f5b48,#c7a56b)', patch: { light: { contrast: 10, fade: 26, highlights: -12 }, color: { temp: 14, tint: -6, saturation: -10 }, optics: { grain: 38, vignette: 24 } } },
    { name: 'Window Tint', swatch: 'linear-gradient(135deg,#20484c,#6fa8a2)', patch: { light: { contrast: 8, fade: 18 }, color: { temp: -16, tint: -18, saturation: -8 }, optics: { grain: 18, vignette: 20 } } },
    { name: 'Golden Hour', swatch: 'linear-gradient(135deg,#803220,#f0b849)', patch: { light: { exposure: 6, highlights: -15, shadows: 18 }, color: { temp: 28, tint: 8, vibrance: 22 }, optics: { vignette: 18 } } },
    { name: 'Moody Dark', swatch: 'linear-gradient(135deg,#121318,#5a1a28)', patch: { light: { exposure: -12, contrast: 28, shadows: -22, fade: 10 }, color: { saturation: -24, temp: -8 }, optics: { vignette: 48 } } },
    { name: 'Classic B&W', swatch: 'linear-gradient(135deg,#111,#ddd)', patch: { light: { contrast: 32, highlights: 10, shadows: -12 }, color: { saturation: -100 }, optics: { grain: 28, vignette: 22 } } }
  ];

  const BOKEH_STYLES = [
    { id: 'circular', label: 'Circular f/1.4' },
    { id: 'zeiss', label: 'ZEISS Planar' },
    { id: 'helios', label: 'Swirly Helios' },
    { id: 'hexagonal', label: 'Hexagonal' },
    { id: 'motion', label: 'Motion Zoom' }
  ];

  const MASK_TYPES = [
    { id: 'none', label: 'Off' },
    { id: 'subject', label: 'AI Subject' },
    { id: 'background', label: 'AI Background' },
    { id: 'radial', label: 'Radial' },
    { id: 'linear', label: 'Linear' },
    { id: 'brush', label: 'Brush' }
  ];

  const CROP_RATIOS = [
    { id: 'free', label: 'Original' },
    { id: '1:1', label: '1:1' },
    { id: '4:5', label: '4:5' },
    { id: '16:9', label: '16:9' },
    { id: '3:4', label: '3:4' }
  ];

  function createDefaultState() {
    return {
      preset: 'Original',
      light: { exposure: 0, contrast: 0, highlights: 0, shadows: 0, fade: 0 },
      color: { temp: 0, tint: 0, vibrance: 0, saturation: 0, hue: 0 },
      hsl: Array.from({ length: 8 }, () => ({ h: 0, s: 0, l: 0 })),
      curves: {
        rgb: [{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }],
        r: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
        g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
        b: [{ x: 0, y: 0 }, { x: 1, y: 1 }]
      },
      portrait: {
        enabled: false,
        inspector: 'normal',
        bokehStyle: 'circular',
        aperture: 2.0,
        bokehHighlights: 45,
        edgePrecision: 78,
        hairDetail: 68,
        edgeShift: 0,
        feather: 18,
        antiHalo: 65,
        horizonTilt: 55,
        depthRange: 72,
        depthFalloff: 50,
        focusX: 0.5,
        focusY: 0.42,
        brushSize: 28
      },
      mask: {
        type: 'none',
        invert: false,
        showOverlay: true,
        exposure: 0,
        contrast: 0,
        temp: 0,
        saturation: 0,
        radius: 0.38,
        feather: 50,
        position: 0.5,
        cx: 0.5,
        cy: 0.5,
        brushSize: 32
      },
      optics: { sharpness: 0, grain: 0, vignette: 0 },
      transform: { rotate: 0, flipH: false, flipV: false, straighten: 0, crop: 'free' }
    };
  }

  const app = {
    state: createDefaultState(),
    history: [],
    historyIdx: -1,
    origImage: null,
    workCanvas: document.createElement('canvas'),
    workWidth: 0,
    workHeight: 0,
    workSrcData: null,
    lastRenderedData: null,
    baseSubjectMask: null,
    refineStrokeMask: null,
    refinedMatte: null,
    depthMap: null,
    maskBrushMap: null,
    activeTab: 'Presets',
    activeHslBand: 0,
    activeCurveCh: 'rgb',
    activePortraitSub: 'bokeh',
    refineMode: 1, // +1 keep, -1 erase
    splitMode: false,
    splitPos: 0.5,
    holdCompare: false,
    showHistogram: false,
    exportFormat: 'image/jpeg',
    exportQuality: 0.92,
    exportMaxDim: 0,
    isExporting: false,
    rafPending: false,
    matteDirty: true,
    isPainting: false,
    draggingSplit: false,
    draggingCurveIdx: -1
  };

  /* ---------- Toast & Status ---------- */
  let toastTimer = null;
  function showToast(msg, duration = 1800) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    if (duration > 0) {
      toastTimer = setTimeout(() => el.classList.add('hidden'), duration);
    }
  }

  /* ---------- History Stack (Capped at 20 for Mobile RAM Safety) ---------- */
  function pushHistory() {
    const snap = JSON.stringify(app.state);
    if (app.historyIdx >= 0 && app.history[app.historyIdx] === snap) return;
    app.history = app.history.slice(0, app.historyIdx + 1);
    app.history.push(snap);
    if (app.history.length > 20) app.history.shift();
    app.historyIdx = app.history.length - 1;
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    $('btnUndo').disabled = app.historyIdx <= 0;
    $('btnRedo').disabled = app.historyIdx >= app.history.length - 1;
  }

  function restoreHistory(idx) {
    if (idx < 0 || idx >= app.history.length) return;
    app.historyIdx = idx;
    app.state = JSON.parse(app.history[idx]);
    app.matteDirty = true;
    syncAllControls();
    rebuildWorkSource();
    scheduleRender();
    updateHistoryButtons();
  }

  /* ---------- Image Loading & Working Canvas Preparation ---------- */
  function loadImageElement(img) {
    app.origImage = img;
    app.state = createDefaultState();
    app.baseSubjectMask = null;
    app.refineStrokeMask = null;
    app.refinedMatte = null;
    app.depthMap = null;
    app.maskBrushMap = null;
    app.matteDirty = true;
    app.history = [];
    app.historyIdx = -1;

    $('emptyState').classList.add('hidden');
    $('stageWrap').classList.remove('hidden');
    $('statusBadge').textContent = `${img.naturalWidth} × ${img.naturalHeight}`;

    rebuildWorkSource();
    syncAllControls();
    pushHistory();
    scheduleRender();
  }

  function computeTransformedCanvas(img, maxDim) {
    const tf = app.state.transform;
    const rad = ((tf.rotate + tf.straighten) * Math.PI) / 180;
    const swapped = Math.abs(tf.rotate % 180) === 90;
    let baseW = swapped ? img.naturalHeight : img.naturalWidth;
    let baseH = swapped ? img.naturalWidth : img.naturalHeight;

    // Aspect ratio crop
    let cropW = baseW, cropH = baseH;
    if (tf.crop !== 'free') {
      const [rw, rh] = tf.crop.split(':').map(Number);
      const targetRatio = rw / rh;
      if (baseW / baseH > targetRatio) {
        cropW = Math.round(baseH * targetRatio);
      } else {
        cropH = Math.round(baseW / targetRatio);
      }
    }

    const scale = maxDim ? Math.min(1, maxDim / Math.max(cropW, cropH)) : 1;
    const outW = Math.max(16, Math.round(cropW * scale));
    const outH = Math.max(16, Math.round(cropH * scale));

    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.translate(outW / 2, outH / 2);
    ctx.scale(tf.flipH ? -1 : 1, tf.flipV ? -1 : 1);
    ctx.rotate(rad);
    // Slight auto-zoom when straightening so corners stay clean
    const zoom = 1 + Math.abs(tf.straighten) * 0.018;
    ctx.scale(scale * zoom, scale * zoom);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    return c;
  }

  function rebuildWorkSource() {
    if (!app.origImage) return;
    const c = computeTransformedCanvas(app.origImage, 860);
    const prevW = app.workWidth, prevH = app.workHeight;
    app.workWidth = c.width;
    app.workHeight = c.height;
    app.workCanvas.width = c.width;
    app.workCanvas.height = c.height;
    const wctx = app.workCanvas.getContext('2d', { willReadFrequently: true });
    wctx.drawImage(c, 0, 0);
    app.workSrcData = wctx.getImageData(0, 0, c.width, c.height).data;

    const mainC = $('mainCanvas');
    mainC.width = c.width;
    mainC.height = c.height;
    const overC = $('overlayCanvas');
    overC.width = c.width;
    overC.height = c.height;

    if (prevW !== c.width || prevH !== c.height) {
      app.baseSubjectMask = null;
      app.refineStrokeMask = new Float32Array(c.width * c.height);
      app.maskBrushMap = new Float32Array(c.width * c.height);
      app.refinedMatte = null;
      app.depthMap = null;
      app.matteDirty = true;
    }
  }

  /* ---------- 1-Tap AI Portrait Segmentation (Native Offline ML Kit -> MediaPipe -> Fallback) ---------- */
  function decodeMaskPngToFloat(base64Png, targetW, targetH) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const tmp = document.createElement('canvas');
        tmp.width = targetW;
        tmp.height = targetH;
        const tctx = tmp.getContext('2d', { willReadFrequently: true });
        tctx.drawImage(img, 0, 0, targetW, targetH);
        const md = tctx.getImageData(0, 0, targetW, targetH).data;
        const f = new Float32Array(targetW * targetH);
        for (let i = 0; i < targetW * targetH; i++) f[i] = md[i * 4] / 255;
        resolve(f);
      };
      img.onerror = () => reject(new Error('Mask PNG decode failed'));
      img.src = `data:image/png;base64,${base64Png}`;
    });
  }

  async function runAIPortraitSegmentation() {
    if (!app.origImage) return;
    showToast('AI Neural Cutout & 3D Depth...', 0);
    await new Promise((r) => setTimeout(r, 40));

    const w = app.workWidth, h = app.workHeight;
    let mask = null;
    let usedEngine = 'Fallback';

    // 1. Native Android Google ML Kit Selfie/Person Segmentation (100% Offline, Ultra-Accurate)
    if (window.AndroidBridge && typeof window.AndroidBridge.segmentPortrait === 'function') {
      try {
        const jpgData = app.workCanvas.toDataURL('image/jpeg', 0.90);
        const res = window.AndroidBridge.segmentPortrait(jpgData);
        if (res && res.startsWith('OK:')) {
          mask = await decodeMaskPngToFloat(res.slice(3), w, h);
          usedEngine = 'MLKit';
        }
      } catch (err) {
        mask = null;
      }
    }

    // 2. Web MediaPipe fallback (when running in desktop/mobile browser)
    if (!mask && typeof window.SelfieSegmentation === 'function') {
      try {
        mask = await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('timeout')), 6500);
          const seg = new window.SelfieSegmentation({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/${file}`
          });
          seg.setOptions({ modelSelection: 1 });
          seg.onResults((res) => {
            clearTimeout(timeout);
            const tmp = document.createElement('canvas');
            tmp.width = w;
            tmp.height = h;
            const tctx = tmp.getContext('2d');
            tctx.drawImage(res.segmentationMask, 0, 0, w, h);
            const md = tctx.getImageData(0, 0, w, h).data;
            const f = new Float32Array(w * h);
            for (let i = 0; i < w * h; i++) f[i] = md[i * 4] / 255;
            seg.close();
            resolve(f);
          });
          seg.send({ image: app.workCanvas }).catch(reject);
        });
        usedEngine = 'MediaPipe';
      } catch (err) {
        mask = null;
      }
    }

    // 3. Last-resort offline heuristic
    if (!mask) {
      mask = window.LuminaEngine.computeFallbackPortraitMask(app.workSrcData, w, h);
    }

    app.baseSubjectMask = mask;
    app.state.portrait.enabled = true;
    app.matteDirty = true;
    pushHistory();
    scheduleRender();

    if (usedEngine === 'MLKit') {
      showToast('Native AI DSLR Portrait Active', 1800);
    } else if (usedEngine === 'MediaPipe') {
      showToast('AI Hair-Precision Portrait Ready', 1800);
    } else {
      showToast('Basic Portrait Active (Use Refine Brush)', 2200);
    }
  }

  /* ---------- Render Pipeline ---------- */
  function scheduleRender() {
    if (!app.workSrcData || app.rafPending) return;
    app.rafPending = true;
    requestAnimationFrame(() => {
      app.rafPending = false;
      renderNow();
    });
  }

  function renderNow() {
    const w = app.workWidth, h = app.workHeight;
    const ctx = $('mainCanvas').getContext('2d');

    if (app.holdCompare) {
      ctx.putImageData(new ImageData(new Uint8ClampedArray(app.workSrcData), w, h), 0, 0);
      return;
    }

    if ((app.state.portrait.enabled || app.state.mask.type === 'subject' || app.state.mask.type === 'background') && !app.baseSubjectMask) {
      if (!app._autoSegRunning) {
        app._autoSegRunning = true;
        runAIPortraitSegmentation().finally(() => { app._autoSegRunning = false; });
      }
      ctx.putImageData(new ImageData(new Uint8ClampedArray(app.workSrcData), w, h), 0, 0);
      return;
    }

    if (app.matteDirty && app.baseSubjectMask) {
      app.refinedMatte = window.LuminaEngine.refineMatte(
        app.workSrcData, app.baseSubjectMask, app.refineStrokeMask, w, h, app.state.portrait
      );
      app.depthMap = window.LuminaEngine.buildDepthMap(app.refinedMatte, w, h, app.state.portrait);
      app.matteDirty = false;
    }

    const processed = window.LuminaEngine.processImage(app.workSrcData, w, h, app.state, {
      refinedMatte: app.refinedMatte,
      depthMap: app.depthMap,
      maskBrush: app.maskBrushMap,
      isPreview: true
    });
    app.lastRenderedData = processed;

    if (app.splitMode) {
      const splitX = Math.round(w * app.splitPos);
      const merged = new Uint8ClampedArray(processed.length);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const p = (y * w + x) * 4;
          const src = x < splitX ? app.workSrcData : processed;
          merged[p] = src[p];
          merged[p + 1] = src[p + 1];
          merged[p + 2] = src[p + 2];
          merged[p + 3] = 255;
        }
      }
      ctx.putImageData(new ImageData(merged, w, h), 0, 0);
      $('splitLine').style.left = `${app.splitPos * 100}%`;
    } else {
      ctx.putImageData(new ImageData(processed, w, h), 0, 0);
    }

    if (app.showHistogram) drawHistogram(processed);
    if (app.activeTab === 'Curves') drawCurveCanvas();
    updateFocusReticle();
  }

  function updateFocusReticle() {
    const ret = $('focusReticle');
    const show = app.activeTab === 'Portrait' && app.state.portrait.enabled && app.activePortraitSub === 'depth';
    ret.classList.toggle('hidden', !show);
    if (show) {
      ret.style.left = `${app.state.portrait.focusX * 100}%`;
      ret.style.top = `${app.state.portrait.focusY * 100}%`;
    }
  }

  /* ---------- Live RGB Histogram ---------- */
  function drawHistogram(rgba) {
    const c = $('histCanvas');
    const ctx = c.getContext('2d');
    const w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);

    const rB = new Uint32Array(64), gB = new Uint32Array(64), bB = new Uint32Array(64);
    for (let i = 0; i < rgba.length; i += 16) {
      rB[rgba[i] >> 2]++;
      gB[rgba[i + 1] >> 2]++;
      bB[rgba[i + 2] >> 2]++;
    }
    let maxV = 1;
    for (let i = 0; i < 64; i++) maxV = Math.max(maxV, rB[i], gB[i], bB[i]);

    const drawCh = (bins, color) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < 64; i++) {
        const x = (i / 63) * w;
        const y = h - (bins[i] / maxV) * (h - 4);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };
    ctx.globalCompositeOperation = 'screen';
    drawCh(rB, 'rgba(255,75,75,0.65)');
    drawCh(gB, 'rgba(76,217,100,0.65)');
    drawCh(bB, 'rgba(68,138,255,0.65)');
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------- Interactive Tone Curves ---------- */
  function drawCurveCanvas() {
    const c = $('curveCanvas');
    const ctx = c.getContext('2d');
    const w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo((w * i) / 4, 0); ctx.lineTo((w * i) / 4, h);
      ctx.moveTo(0, (h * i) / 4); ctx.lineTo(w, (h * i) / 4);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(w, 0); ctx.stroke();

    // Curve Path
    const pts = app.state.curves[app.activeCurveCh];
    const lut = window.LuminaEngine.buildCurveLUT(pts);
    const colMap = { rgb: '#e5b84b', r: '#ff5252', g: '#4cd964', b: '#448aff' };
    ctx.strokeStyle = colMap[app.activeCurveCh];
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * w;
      const y = h - (lut[i] / 255) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Control Points
    pts.forEach((pt) => {
      ctx.beginPath();
      ctx.arc(pt.x * w, (1 - pt.y) * h, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#0e1015';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = colMap[app.activeCurveCh];
      ctx.stroke();
    });
  }

  function setupCurveInteraction() {
    const c = $('curveCanvas');
    const getPos = (e) => {
      const rect = c.getBoundingClientRect();
      return {
        x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
        y: Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / rect.height))
      };
    };

    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      const pos = getPos(e);
      const pts = app.state.curves[app.activeCurveCh];
      let hit = -1;
      for (let i = 0; i < pts.length; i++) {
        if (Math.hypot(pts[i].x - pos.x, pts[i].y - pos.y) < 0.08) {
          hit = i; break;
        }
      }
      if (hit === -1 && pts.length < 7) {
        pts.push(pos);
        pts.sort((a, b) => a.x - b.x);
        hit = pts.indexOf(pos);
      }
      app.draggingCurveIdx = hit;
      drawCurveCanvas();
      scheduleRender();
    });

    c.addEventListener('pointermove', (e) => {
      if (app.draggingCurveIdx < 0) return;
      const pos = getPos(e);
      const pts = app.state.curves[app.activeCurveCh];
      const idx = app.draggingCurveIdx;
      if (idx === 0) pos.x = 0;
      else if (idx === pts.length - 1) pos.x = 1;
      else {
        pos.x = Math.max(pts[idx - 1].x + 0.03, Math.min(pts[idx + 1].x - 0.03, pos.x));
      }
      pts[idx] = pos;
      drawCurveCanvas();
      scheduleRender();
    });

    const endDrag = () => {
      if (app.draggingCurveIdx >= 0) {
        app.draggingCurveIdx = -1;
        pushHistory();
      }
    };
    c.addEventListener('pointerup', endDrag);
    c.addEventListener('pointercancel', endDrag);
  }

  /* ---------- Canvas Pointer Interaction (Tap-to-Focus + Refine/Mask Brush) ---------- */
  function setupCanvasInteraction() {
    const canvas = $('mainCanvas');
    const getCanvasCoords = (e) => {
      const rect = canvas.getBoundingClientRect();
      const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
      return { nx, ny, px: Math.round(nx * (app.workWidth - 1)), py: Math.round(ny * (app.workHeight - 1)) };
    };

    const paintAt = (px, py) => {
      const w = app.workWidth, h = app.workHeight;
      const isRefine = app.activeTab === 'Portrait' && app.activePortraitSub === 'refine';
      const isMaskBrush = app.activeTab === 'Mask' && app.state.mask.type === 'brush';
      if (!isRefine && !isMaskBrush) return;

      const radius = isRefine ? app.state.portrait.brushSize : app.state.mask.brushSize;
      const target = isRefine ? app.refineStrokeMask : app.maskBrushMap;
      const val = isRefine ? app.refineMode : 1;

      const r2 = radius * radius;
      const x0 = Math.max(0, px - radius), x1 = Math.min(w - 1, px + radius);
      const y0 = Math.max(0, py - radius), y1 = Math.min(h - 1, py + radius);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const d2 = (x - px) ** 2 + (y - py) ** 2;
          if (d2 <= r2) {
            const falloff = 1 - Math.sqrt(d2) / radius;
            const i = y * w + x;
            if (isRefine) {
              target[i] = val > 0 ? Math.max(target[i], falloff) : Math.min(target[i], -falloff);
            } else {
              target[i] = Math.min(1, target[i] + falloff * 0.65);
            }
          }
        }
      }
      if (isRefine) app.matteDirty = true;
      scheduleRender();
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!app.origImage) return;
      const pt = getCanvasCoords(e);

      // Tap-to-Focus Rack Focus in Portrait Mode
      if (app.activeTab === 'Portrait' && app.state.portrait.enabled && app.activePortraitSub !== 'refine') {
        app.state.portrait.focusX = pt.nx;
        app.state.portrait.focusY = pt.ny;
        pushHistory();
        scheduleRender();
        return;
      }

      // Radial Mask Center Drag
      if (app.activeTab === 'Mask' && app.state.mask.type === 'radial') {
        app.state.mask.cx = pt.nx;
        app.state.mask.cy = pt.ny;
        scheduleRender();
        return;
      }

      // Brush Painting
      const canPaint = (app.activeTab === 'Portrait' && app.activePortraitSub === 'refine') ||
                       (app.activeTab === 'Mask' && app.state.mask.type === 'brush');
      if (canPaint) {
        canvas.setPointerCapture(e.pointerId);
        app.isPainting = true;
        paintAt(pt.px, pt.py);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!app.isPainting) return;
      const pt = getCanvasCoords(e);
      paintAt(pt.px, pt.py);
    });

    const stopPaint = () => {
      if (app.isPainting) {
        app.isPainting = false;
        pushHistory();
      }
    };
    canvas.addEventListener('pointerup', stopPaint);
    canvas.addEventListener('pointercancel', stopPaint);

    // Split Divider Drag
    const splitLine = $('splitLine');
    splitLine.addEventListener('pointerdown', (e) => {
      splitLine.setPointerCapture(e.pointerId);
      app.draggingSplit = true;
    });
    splitLine.addEventListener('pointermove', (e) => {
      if (!app.draggingSplit) return;
      const rect = $('mainCanvas').getBoundingClientRect();
      app.splitPos = Math.min(0.96, Math.max(0.04, (e.clientX - rect.left) / rect.width));
      scheduleRender();
    });
    splitLine.addEventListener('pointerup', () => { app.draggingSplit = false; });
  }

  /* ---------- Dynamic Control Builders ---------- */
  function buildSliderList(containerId, specs, onChange) {
    const el = $(containerId);
    el.innerHTML = '';
    specs.forEach((s) => {
      const wrap = document.createElement('div');
      wrap.className = 'slider-item';
      wrap.innerHTML = `
        <div class="slider-head">
          <span>${s.label}</span>
          <span class="val" id="val_${s.id}">${s.format ? s.format(s.get()) : s.get()}</span>
        </div>
        <input type="range" id="rng_${s.id}" min="${s.min}" max="${s.max}" step="${s.step || 1}" value="${s.get()}" />
      `;
      const input = wrap.querySelector('input');
      const valEl = wrap.querySelector('.val');
      input.addEventListener('input', () => {
        const v = Number(input.value);
        s.set(v);
        valEl.textContent = s.format ? s.format(v) : v;
        if (s.dirtyMatte) app.matteDirty = true;
        if (s.rebuildTransform) rebuildWorkSource();
        if (onChange) onChange(v);
        scheduleRender();
      });
      input.addEventListener('change', () => pushHistory());
      el.appendChild(wrap);
    });
  }

  function syncAllControls() {
    // Presets
    const ps = $('presetStrip');
    ps.innerHTML = '';
    PRESETS.forEach((p) => {
      const card = document.createElement('div');
      card.className = `preset-card ${app.state.preset === p.name ? 'active' : ''}`;
      card.innerHTML = `<div class="preset-swatch" style="background:${p.swatch}"></div><div class="preset-name">${p.name}</div>`;
      card.addEventListener('click', () => {
        const fresh = createDefaultState();
        fresh.preset = p.name;
        fresh.portrait = app.state.portrait;
        fresh.transform = app.state.transform;
        if (p.patch.light) Object.assign(fresh.light, p.patch.light);
        if (p.patch.color) Object.assign(fresh.color, p.patch.color);
        if (p.patch.optics) Object.assign(fresh.optics, p.patch.optics);
        app.state = fresh;
        syncAllControls();
        pushHistory();
        scheduleRender();
      });
      ps.appendChild(card);
    });

    // Light
    buildSliderList('lightSliders', [
      { id: 'exp', label: 'Exposure', min: -100, max: 100, get: () => app.state.light.exposure, set: (v) => app.state.light.exposure = v },
      { id: 'con', label: 'Contrast', min: -60, max: 80, get: () => app.state.light.contrast, set: (v) => app.state.light.contrast = v },
      { id: 'hi', label: 'Highlights', min: -100, max: 100, get: () => app.state.light.highlights, set: (v) => app.state.light.highlights = v },
      { id: 'sh', label: 'Shadows', min: -100, max: 100, get: () => app.state.light.shadows, set: (v) => app.state.light.shadows = v },
      { id: 'fade', label: 'Fade', min: 0, max: 100, get: () => app.state.light.fade, set: (v) => app.state.light.fade = v }
    ]);

    // Color
    buildSliderList('colorSliders', [
      { id: 'temp', label: 'Temperature', min: -100, max: 100, get: () => app.state.color.temp, set: (v) => app.state.color.temp = v },
      { id: 'tint', label: 'Tint', min: -100, max: 100, get: () => app.state.color.tint, set: (v) => app.state.color.tint = v },
      { id: 'vib', label: 'Vibrance', min: -100, max: 100, get: () => app.state.color.vibrance, set: (v) => app.state.color.vibrance = v },
      { id: 'sat', label: 'Saturation', min: -100, max: 100, get: () => app.state.color.saturation, set: (v) => app.state.color.saturation = v },
      { id: 'hue', label: 'Global Hue', min: -180, max: 180, get: () => app.state.color.hue, set: (v) => app.state.color.hue = v }
    ]);

    // HSL Bands
    const hb = $('hslBands');
    hb.innerHTML = '';
    HSL_META.forEach((m, idx) => {
      const btn = document.createElement('button');
      btn.className = `hsl-dot ${app.activeHslBand === idx ? 'active' : ''}`;
      btn.style.setProperty('--band-color', m.color);
      btn.innerHTML = `<i></i>${m.name}`;
      btn.addEventListener('click', () => {
        app.activeHslBand = idx;
        syncAllControls();
      });
      hb.appendChild(btn);
    });
    const band = app.state.hsl[app.activeHslBand];
    buildSliderList('hslSliders', [
      { id: 'hslH', label: `${HSL_META[app.activeHslBand].name} Hue`, min: -100, max: 100, get: () => band.h, set: (v) => band.h = v },
      { id: 'hslS', label: 'Saturation', min: -100, max: 100, get: () => band.s, set: (v) => band.s = v },
      { id: 'hslL', label: 'Luminance', min: -100, max: 100, get: () => band.l, set: (v) => band.l = v }
    ]);

    // Portrait Bokeh Styles & Sliders
    const bc = $('bokehStyleChips');
    bc.innerHTML = '';
    BOKEH_STYLES.forEach((st) => {
      const b = document.createElement('button');
      b.className = `mini-pill ${app.state.portrait.bokehStyle === st.id ? 'active' : ''}`;
      b.textContent = st.label;
      b.addEventListener('click', () => {
        app.state.portrait.bokehStyle = st.id;
        app.state.portrait.enabled = true;
        syncAllControls();
        pushHistory();
        scheduleRender();
      });
      bc.appendChild(b);
    });

    buildSliderList('bokehSliders', [
      { id: 'ap', label: 'Aperture', min: 1.2, max: 16, step: 0.2, format: (v) => `f/${Number(v).toFixed(1)}`, get: () => app.state.portrait.aperture, set: (v) => { app.state.portrait.aperture = v; app.state.portrait.enabled = true; } },
      { id: 'bh', label: 'Bokeh Highlights', min: 0, max: 100, get: () => app.state.portrait.bokehHighlights, set: (v) => app.state.portrait.bokehHighlights = v }
    ]);

    buildSliderList('edgeSliders', [
      { id: 'ep', label: 'Edge Precision', min: 10, max: 100, dirtyMatte: true, get: () => app.state.portrait.edgePrecision, set: (v) => app.state.portrait.edgePrecision = v },
      { id: 'hd', label: 'Hair Sensitivity', min: 10, max: 100, dirtyMatte: true, get: () => app.state.portrait.hairDetail, set: (v) => app.state.portrait.hairDetail = v },
      { id: 'es', label: 'Edge Shift', min: -50, max: 50, dirtyMatte: true, get: () => app.state.portrait.edgeShift, set: (v) => app.state.portrait.edgeShift = v },
      { id: 'ef', label: 'Edge Feather', min: 0, max: 100, dirtyMatte: true, get: () => app.state.portrait.feather, set: (v) => app.state.portrait.feather = v },
      { id: 'ah', label: 'Anti-Halo', min: 0, max: 100, get: () => app.state.portrait.antiHalo, set: (v) => app.state.portrait.antiHalo = v }
    ]);

    buildSliderList('depthSliders', [
      { id: 'ht', label: 'Horizon Tilt', min: 0, max: 100, dirtyMatte: true, get: () => app.state.portrait.horizonTilt, set: (v) => app.state.portrait.horizonTilt = v },
      { id: 'dr', label: 'Depth Range', min: 10, max: 100, dirtyMatte: true, get: () => app.state.portrait.depthRange, set: (v) => app.state.portrait.depthRange = v },
      { id: 'df', label: 'Falloff Curve', min: 0, max: 100, get: () => app.state.portrait.depthFalloff, set: (v) => app.state.portrait.depthFalloff = v }
    ]);

    buildSliderList('refineSliders', [
      { id: 'rbs', label: 'Brush Size', min: 8, max: 80, get: () => app.state.portrait.brushSize, set: (v) => app.state.portrait.brushSize = v }
    ]);

    // Selective Masking
    const mc = $('maskTypeChips');
    mc.innerHTML = '';
    MASK_TYPES.forEach((mt) => {
      const b = document.createElement('button');
      b.className = `mini-pill ${app.state.mask.type === mt.id ? 'active' : ''}`;
      b.textContent = mt.label;
      b.addEventListener('click', () => {
        app.state.mask.type = mt.id;
        syncAllControls();
        pushHistory();
        scheduleRender();
      });
      mc.appendChild(b);
    });
    $('btnMaskOverlay').classList.toggle('active', app.state.mask.showOverlay);
    $('btnMaskInvert').classList.toggle('active', app.state.mask.invert);

    buildSliderList('maskSliders', [
      { id: 'mExp', label: 'Local Exposure', min: -100, max: 100, get: () => app.state.mask.exposure, set: (v) => app.state.mask.exposure = v },
      { id: 'mCon', label: 'Local Contrast', min: -60, max: 80, get: () => app.state.mask.contrast, set: (v) => app.state.mask.contrast = v },
      { id: 'mTmp', label: 'Local Temp', min: -100, max: 100, get: () => app.state.mask.temp, set: (v) => app.state.mask.temp = v },
      { id: 'mSat', label: 'Local Saturation', min: -100, max: 100, get: () => app.state.mask.saturation, set: (v) => app.state.mask.saturation = v },
      { id: 'mFea', label: 'Mask Feather', min: 5, max: 100, get: () => app.state.mask.feather, set: (v) => app.state.mask.feather = v }
    ]);

    // Optics
    buildSliderList('opticsSliders', [
      { id: 'shp', label: 'Sharpness', min: 0, max: 100, get: () => app.state.optics.sharpness, set: (v) => app.state.optics.sharpness = v },
      { id: 'grn', label: '35mm Grain', min: 0, max: 100, get: () => app.state.optics.grain, set: (v) => app.state.optics.grain = v },
      { id: 'vig', label: 'Vignette', min: 0, max: 100, get: () => app.state.optics.vignette, set: (v) => app.state.optics.vignette = v }
    ]);

    // Transform & Crop
    const cc = $('cropChips');
    cc.innerHTML = '';
    CROP_RATIOS.forEach((cr) => {
      const b = document.createElement('button');
      b.className = `mini-pill ${app.state.transform.crop === cr.id ? 'active' : ''}`;
      b.textContent = cr.label;
      b.addEventListener('click', () => {
        app.state.transform.crop = cr.id;
        rebuildWorkSource();
        syncAllControls();
        pushHistory();
        scheduleRender();
      });
      cc.appendChild(b);
    });
    buildSliderList('transformSliders', [
      { id: 'str', label: 'Straighten', min: -15, max: 15, step: 0.5, format: (v) => `${v}°`, rebuildTransform: true, get: () => app.state.transform.straighten, set: (v) => app.state.transform.straighten = v }
    ]);
  }

  /* ---------- Zero-Error Chunked Full-Resolution Export (JPG, PNG, DNG, WebP) ---------- */
  function uint8ToBase64(bytes) {
    let bin = '';
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin);
  }

  function setExportProgress(pct, label) {
    $('exportProgressWrap').classList.remove('hidden');
    $('exportProgressFill').style.width = `${Math.min(100, Math.max(0, pct))}%`;
    $('exportProgressText').textContent = label;
  }

  function updateExportMeta() {
    if (!app.origImage) return;
    const tf = app.state.transform;
    const swapped = Math.abs(tf.rotate % 180) === 90;
    let baseW = swapped ? app.origImage.naturalHeight : app.origImage.naturalWidth;
    let baseH = swapped ? app.origImage.naturalWidth : app.origImage.naturalHeight;
    if (tf.crop !== 'free') {
      const [rw, rh] = tf.crop.split(':').map(Number);
      const targetRatio = rw / rh;
      if (baseW / baseH > targetRatio) baseW = Math.round(baseH * targetRatio);
      else baseH = Math.round(baseW / targetRatio);
    }
    const maxDim = app.exportMaxDim;
    const scale = maxDim > 0 ? Math.min(1, maxDim / Math.max(baseW, baseH)) : 1;
    const outW = Math.max(16, Math.round(baseW * scale));
    const outH = Math.max(16, Math.round(baseH * scale));

    const fmtLabel = app.exportFormat === 'image/x-adobe-dng'
      ? 'DNG (RAW 24-bit)'
      : app.exportFormat === 'image/png'
        ? 'PNG (Lossless)'
        : app.exportFormat === 'image/webp'
          ? `WebP (${Math.round(app.exportQuality * 100)}%)`
          : `JPG (${Math.round(app.exportQuality * 100)}%)`;

    const isLossless = app.exportFormat === 'image/png' || app.exportFormat === 'image/x-adobe-dng';
    $('qualityRow').classList.toggle('hidden', isLossless);
    $('losslessBadge').classList.toggle('hidden', !isLossless);
    if (app.exportFormat === 'image/x-adobe-dng') {
      $('losslessBadge').textContent = 'Adobe DNG 1.4 Uncompressed RGB — Opens in Lightroom & Gallery';
    } else if (app.exportFormat === 'image/png') {
      $('losslessBadge').textContent = 'Lossless PNG — Zero Compression Artifacts';
    }

    const estMB = app.exportFormat === 'image/x-adobe-dng'
      ? ((outW * outH * 3) / (1024 * 1024)).toFixed(1)
      : app.exportFormat === 'image/png'
        ? ((outW * outH * 1.45) / (1024 * 1024)).toFixed(1)
        : ((outW * outH * (0.12 + app.exportQuality * 0.45)) / (1024 * 1024)).toFixed(1);

    $('exportMeta').textContent = `${outW} × ${outH} px  •  ${fmtLabel}  •  ~${estMB} MB`;
  }

  async function streamBytesToAndroid(bytes, fileName, mimeType) {
    const bridge = window.AndroidBridge;
    const startRes = bridge.beginSave(fileName, mimeType);
    if (startRes !== 'OK') throw new Error(startRes);

    // 384 KB chunks keep Android WebView IPC and RAM completely safe
    const CHUNK = 384 * 1024;
    for (let offset = 0; offset < bytes.length; offset += CHUNK) {
      const slice = bytes.subarray(offset, Math.min(bytes.length, offset + CHUNK));
      const chunkRes = bridge.appendSaveChunk(uint8ToBase64(slice));
      if (chunkRes !== 'OK') {
        bridge.cancelSave();
        throw new Error(chunkRes);
      }
      const pct = 55 + Math.round(((offset + slice.length) / bytes.length) * 40);
      setExportProgress(pct, `Saving ${pct}%...`);
      await new Promise((r) => setTimeout(r, 0));
    }

    const finRes = bridge.finishSave();
    if (finRes !== 'OK') throw new Error(finRes);
  }

  async function streamDngToTarget(outData, fw, fh, fileName, hasNativeBridge) {
    const header = window.LuminaEngine.buildDngHeader(fw, fh);
    if (hasNativeBridge) {
      const bridge = window.AndroidBridge;
      const startRes = bridge.beginSave(fileName, 'image/x-adobe-dng');
      if (startRes !== 'OK') throw new Error(startRes);

      let res = bridge.appendSaveChunk(uint8ToBase64(header));
      if (res !== 'OK') { bridge.cancelSave(); throw new Error(res); }

      const rowsPerChunk = Math.max(8, Math.floor((360 * 1024) / Math.max(1, fw * 3)));
      for (let y = 0; y < fh; y += rowsPerChunk) {
        const yEnd = Math.min(fh, y + rowsPerChunk);
        const rowCount = yEnd - y;
        const rgbChunk = new Uint8Array(rowCount * fw * 3);
        let dst = 0;
        let src = y * fw * 4;
        const srcEnd = yEnd * fw * 4;
        while (src < srcEnd) {
          rgbChunk[dst++] = outData[src];
          rgbChunk[dst++] = outData[src + 1];
          rgbChunk[dst++] = outData[src + 2];
          src += 4;
        }
        res = bridge.appendSaveChunk(uint8ToBase64(rgbChunk));
        if (res !== 'OK') { bridge.cancelSave(); throw new Error(res); }
        const pct = 45 + Math.round((yEnd / fh) * 50);
        setExportProgress(pct, `Writing DNG ${pct}%...`);
        await new Promise((r) => setTimeout(r, 0));
      }

      const finRes = bridge.finishSave();
      if (finRes !== 'OK') throw new Error(finRes);
    } else {
      const parts = [header];
      const rowsPerChunk = 128;
      for (let y = 0; y < fh; y += rowsPerChunk) {
        const yEnd = Math.min(fh, y + rowsPerChunk);
        const rgbChunk = new Uint8Array((yEnd - y) * fw * 3);
        let dst = 0;
        let src = y * fw * 4;
        const srcEnd = yEnd * fw * 4;
        while (src < srcEnd) {
          rgbChunk[dst++] = outData[src];
          rgbChunk[dst++] = outData[src + 1];
          rgbChunk[dst++] = outData[src + 2];
          src += 4;
        }
        parts.push(rgbChunk);
      }
      const blob = new Blob(parts, { type: 'image/x-adobe-dng' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
  }

  async function performFullResExport() {
    if (!app.origImage || app.isExporting) return;
    app.isExporting = true;
    $('btnConfirmExport').disabled = true;
    $('btnCancelExport').disabled = true;
    setExportProgress(10, 'Preparing full-resolution canvas...');

    let fullCanvas = null;
    try {
      await new Promise((r) => setTimeout(r, 40));
      const maxDim = app.exportMaxDim > 0 ? app.exportMaxDim : null;
      fullCanvas = computeTransformedCanvas(app.origImage, maxDim);
      const fw = fullCanvas.width, fh = fullCanvas.height;
      const fctx = fullCanvas.getContext('2d', { willReadFrequently: true });
      const srcData = fctx.getImageData(0, 0, fw, fh).data;

      setExportProgress(25, 'Applying edits, curves & depth bokeh...');
      await new Promise((r) => setTimeout(r, 20));

      const fullMatte = window.LuminaEngine.rescaleFloatMask(app.refinedMatte, app.workWidth, app.workHeight, fw, fh);
      const fullDepth = window.LuminaEngine.rescaleFloatMask(app.depthMap, app.workWidth, app.workHeight, fw, fh);
      const fullBrush = window.LuminaEngine.rescaleFloatMask(app.maskBrushMap, app.workWidth, app.workHeight, fw, fh);

      const outData = window.LuminaEngine.processImage(srcData, fw, fh, app.state, {
        refinedMatte: fullMatte,
        depthMap: fullDepth,
        maskBrush: fullBrush,
        isPreview: false
      });

      const hasNativeChunkBridge = Boolean(
        window.AndroidBridge &&
        typeof window.AndroidBridge.beginSave === 'function' &&
        typeof window.AndroidBridge.appendSaveChunk === 'function' &&
        typeof window.AndroidBridge.finishSave === 'function'
      );

      if (app.exportFormat === 'image/x-adobe-dng') {
        const fileName = `LuminaPro_${Date.now()}.dng`;
        setExportProgress(45, 'Encoding Adobe DNG 1.4...');
        await streamDngToTarget(outData, fw, fh, fileName, hasNativeChunkBridge);
        setExportProgress(100, 'Saved!');
        $('exportModal').classList.add('hidden');
        showToast(`Saved DNG (${fw}×${fh})`, 2600);
      } else {
        fctx.putImageData(new ImageData(outData, fw, fh), 0, 0);
        setExportProgress(48, 'Encoding image...');
        await new Promise((r) => setTimeout(r, 20));

        const ext = app.exportFormat === 'image/jpeg' ? 'jpg' : app.exportFormat.split('/')[1];
        const fileName = `LuminaPro_${Date.now()}.${ext}`;

        const blob = await new Promise((resolve) =>
          fullCanvas.toBlob(resolve, app.exportFormat, app.exportQuality)
        );
        if (!blob) throw new Error('Image encoding failed (try 4K/2K resolution)');

        if (hasNativeChunkBridge) {
          const arrBuf = await blob.arrayBuffer();
          await streamBytesToAndroid(new Uint8Array(arrBuf), fileName, app.exportFormat);
        } else {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
        }
        setExportProgress(100, 'Saved!');
        $('exportModal').classList.add('hidden');
        showToast(`Saved ${ext.toUpperCase()} (${fw}×${fh})`, 2600);
      }
    } catch (err) {
      showToast(`Save failed: ${err && err.message ? err.message : 'Unknown error'}`, 3500);
    } finally {
      if (fullCanvas) {
        fullCanvas.width = 0;
        fullCanvas.height = 0;
      }
      app.isExporting = false;
      $('btnConfirmExport').disabled = false;
      $('btnCancelExport').disabled = false;
      $('exportProgressWrap').classList.add('hidden');
    }
  }

  /* ---------- Built-in Sample Portrait Generator (Works 100% Offline) ---------- */
  function loadSamplePortrait() {
    const c = document.createElement('canvas');
    c.width = 720; c.height = 900;
    const ctx = c.getContext('2d');

    // Warm sunset background with distant bokeh lights
    const bg = ctx.createLinearGradient(0, 0, 0, 900);
    bg.addColorStop(0, '#1e2b45');
    bg.addColorStop(0.55, '#6b3b4e');
    bg.addColorStop(1, '#261c1a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 720, 900);

    // City lights in background
    const lights = [[120, 220, 24, '#ffd27d'], [590, 180, 30, '#ff8e72'], [180, 420, 18, '#7ad7f0'], [560, 460, 22, '#f9d423'], [80, 560, 28, '#ff6b6b'], [640, 310, 16, '#ffffff']];
    lights.forEach(([x, y, r, col]) => {
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.72;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Stylized Portrait Silhouette + Warm Skin Lighting
    ctx.fillStyle = '#1b1d24';
    ctx.beginPath();
    ctx.ellipse(360, 810, 210, 230, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Neck & Face
    const skin = ctx.createRadialGradient(340, 390, 20, 360, 420, 145);
    skin.addColorStop(0, '#f2c19d');
    skin.addColorStop(1, '#b57b58');
    ctx.fillStyle = skin;
    ctx.fillRect(322, 495, 76, 90);
    ctx.beginPath();
    ctx.ellipse(360, 400, 108, 138, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hair
    ctx.fillStyle = '#141318';
    ctx.beginPath();
    ctx.arc(360, 345, 118, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();

    const img = new Image();
    img.onload = () => loadImageElement(img);
    img.src = c.toDataURL('image/png');
  }

  /* ---------- Event Wiring ---------- */
  function initEvents() {
    const openFile = () => $('fileInput').click();
    $('btnOpen').addEventListener('click', openFile);
    $('btnHeroUpload').addEventListener('click', openFile);
    $('btnLoadSample').addEventListener('click', loadSamplePortrait);

    $('fileInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => loadImageElement(img);
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    });

    // Top Actions
    $('btnUndo').addEventListener('click', () => restoreHistory(app.historyIdx - 1));
    $('btnRedo').addEventListener('click', () => restoreHistory(app.historyIdx + 1));

    $('btnHistogram').addEventListener('click', () => {
      app.showHistogram = !app.showHistogram;
      $('btnHistogram').classList.toggle('active', app.showHistogram);
      $('histogramBox').classList.toggle('hidden', !app.showHistogram);
      if (app.showHistogram && app.lastRenderedData) drawHistogram(app.lastRenderedData);
    });

    $('btnSplit').addEventListener('click', () => {
      app.splitMode = !app.splitMode;
      $('btnSplit').classList.toggle('active', app.splitMode);
      $('splitLine').classList.toggle('hidden', !app.splitMode);
      scheduleRender();
    });

    const cmpBtn = $('btnCompareHold');
    cmpBtn.addEventListener('pointerdown', () => { app.holdCompare = true; scheduleRender(); });
    const endCmp = () => { if (app.holdCompare) { app.holdCompare = false; scheduleRender(); } };
    cmpBtn.addEventListener('pointerup', endCmp);
    cmpBtn.addEventListener('pointerleave', endCmp);
    cmpBtn.addEventListener('pointercancel', endCmp);

    // Bottom Dock Tabs
    $('bottomDock').querySelectorAll('.dock-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.activeTab = btn.dataset.tab;
        $('bottomDock').querySelectorAll('.dock-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.panel-view').forEach((p) => p.classList.toggle('active', p.id === `panel${app.activeTab}`));
        if (app.activeTab === 'Curves') drawCurveCanvas();
        updateFocusReticle();
      });
    });

    // Curve Channels & Presets
    $('curveChannels').querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.activeCurveCh = btn.dataset.ch;
        $('curveChannels').querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        drawCurveCanvas();
      });
    });

    document.querySelectorAll('[data-cpreset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.cpreset;
        const ch = app.activeCurveCh;
        if (p === 'linear') app.state.curves[ch] = [{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }];
        if (p === 'scurve') app.state.curves[ch] = [{ x: 0, y: 0 }, { x: 0.25, y: 0.19 }, { x: 0.75, y: 0.82 }, { x: 1, y: 1 }];
        if (p === 'matte') app.state.curves[ch] = [{ x: 0, y: 0.09 }, { x: 0.3, y: 0.28 }, { x: 0.75, y: 0.78 }, { x: 1, y: 0.95 }];
        if (p === 'punch') app.state.curves[ch] = [{ x: 0, y: 0 }, { x: 0.22, y: 0.14 }, { x: 0.78, y: 0.88 }, { x: 1, y: 1 }];
        drawCurveCanvas();
        pushHistory();
        scheduleRender();
      });
    });

    // Portrait Controls
    $('btnAutoPortrait').addEventListener('click', runAIPortraitSegmentation);
    $('inspectorModes').querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.state.portrait.inspector = btn.dataset.insp;
        $('inspectorModes').querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        scheduleRender();
      });
    });

    $('portraitSubTabs').querySelectorAll('.sub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.activePortraitSub = btn.dataset.psub;
        $('portraitSubTabs').querySelectorAll('.sub-tab').forEach((b) => b.classList.toggle('active', b === btn));
        const map = { bokeh: 'psubBokeh', edge: 'psubEdge', depth: 'psubDepth', refine: 'psubRefine' };
        document.querySelectorAll('.psub-view').forEach((v) => v.classList.toggle('active', v.id === map[app.activePortraitSub]));
        updateFocusReticle();
      });
    });

    $('btnRefineKeep').addEventListener('click', () => {
      app.refineMode = 1;
      $('btnRefineKeep').classList.add('active');
      $('btnRefineBg').classList.remove('active');
    });
    $('btnRefineBg').addEventListener('click', () => {
      app.refineMode = -1;
      $('btnRefineBg').classList.add('active');
      $('btnRefineKeep').classList.remove('active');
    });
    $('btnRefineClear').addEventListener('click', () => {
      if (app.refineStrokeMask) app.refineStrokeMask.fill(0);
      app.matteDirty = true;
      pushHistory();
      scheduleRender();
    });

    // Mask Controls
    $('btnMaskOverlay').addEventListener('click', () => {
      app.state.mask.showOverlay = !app.state.mask.showOverlay;
      $('btnMaskOverlay').classList.toggle('active', app.state.mask.showOverlay);
      scheduleRender();
    });
    $('btnMaskInvert').addEventListener('click', () => {
      app.state.mask.invert = !app.state.mask.invert;
      $('btnMaskInvert').classList.toggle('active', app.state.mask.invert);
      pushHistory();
      scheduleRender();
    });
    $('btnMaskClear').addEventListener('click', () => {
      if (app.maskBrushMap) app.maskBrushMap.fill(0);
      app.state.mask.type = 'none';
      syncAllControls();
      pushHistory();
      scheduleRender();
    });

    // Transform Controls
    $('btnRotLeft').addEventListener('click', () => { app.state.transform.rotate = (app.state.transform.rotate - 90 + 360) % 360; rebuildWorkSource(); pushHistory(); scheduleRender(); });
    $('btnRotRight').addEventListener('click', () => { app.state.transform.rotate = (app.state.transform.rotate + 90) % 360; rebuildWorkSource(); pushHistory(); scheduleRender(); });
    $('btnFlipH').addEventListener('click', () => { app.state.transform.flipH = !app.state.transform.flipH; rebuildWorkSource(); pushHistory(); scheduleRender(); });
    $('btnFlipV').addEventListener('click', () => { app.state.transform.flipV = !app.state.transform.flipV; rebuildWorkSource(); pushHistory(); scheduleRender(); });
    $('btnResetAll').addEventListener('click', () => {
      if (!app.origImage) return;
      app.state = createDefaultState();
      if (app.refineStrokeMask) app.refineStrokeMask.fill(0);
      if (app.maskBrushMap) app.maskBrushMap.fill(0);
      app.matteDirty = true;
      rebuildWorkSource();
      syncAllControls();
      pushHistory();
      scheduleRender();
      showToast('All edits reset');
    });

    // Export Modal
    $('btnExport').addEventListener('click', () => {
      if (!app.origImage) { showToast('Open a photo first'); return; }
      $('exportProgressWrap').classList.add('hidden');
      updateExportMeta();
      $('exportModal').classList.remove('hidden');
    });
    const closeExport = () => {
      if (!app.isExporting) $('exportModal').classList.add('hidden');
    };
    $('btnCloseExport').addEventListener('click', closeExport);
    $('btnCancelExport').addEventListener('click', closeExport);

    $('exportFormatGroup').querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.exportFormat = btn.dataset.fmt;
        $('exportFormatGroup').querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        updateExportMeta();
      });
    });

    $('exportResGroup').querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.exportMaxDim = Number(btn.dataset.res);
        $('exportResGroup').querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        updateExportMeta();
      });
    });

    $('qualityPresetRow').querySelectorAll('.mini-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = Number(btn.dataset.q);
        app.exportQuality = q / 100;
        $('exportQuality').value = q;
        $('exportQualityVal').textContent = `${q}%`;
        $('qualityPresetRow').querySelectorAll('.mini-pill').forEach((b) => b.classList.toggle('active', b === btn));
        updateExportMeta();
      });
    });

    $('exportQuality').addEventListener('input', (e) => {
      const q = Number(e.target.value);
      app.exportQuality = q / 100;
      $('exportQualityVal').textContent = `${q}%`;
      $('qualityPresetRow').querySelectorAll('.mini-pill').forEach((b) => b.classList.toggle('active', Number(b.dataset.q) === q));
      updateExportMeta();
    });
    $('btnConfirmExport').addEventListener('click', performFullResExport);

    setupCurveInteraction();
    setupCanvasInteraction();
  }

  window.__luminaHandleBack = function () {
    const modal = $('exportModal');
    if (modal && !modal.classList.contains('hidden')) {
      modal.classList.add('hidden');
      return true;
    }
    return false;
  };

  initEvents();
  syncAllControls();
})();
