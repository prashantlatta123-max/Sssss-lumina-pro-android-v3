/* Lumina Pro Studio — Audited Image Processing, Hair-Precision Guided Filter & 3D Depth Bokeh Engine */
(function (global) {
  'use strict';

  const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  /* ---------- Monotonic Cubic Spline (Fritsch-Carlson) for Tone Curves ---------- */
  function buildCurveLUT(points) {
    const pts = [...points].sort((a, b) => a.x - b.x);
    const n = pts.length;
    const lut = new Uint8ClampedArray(256);
    if (n < 2) {
      for (let i = 0; i < 256; i++) lut[i] = i;
      return lut;
    }

    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const dx = new Array(n - 1);
    const dy = new Array(n - 1);
    const m = new Array(n - 1);

    for (let i = 0; i < n - 1; i++) {
      dx[i] = Math.max(1e-5, xs[i + 1] - xs[i]);
      dy[i] = ys[i + 1] - ys[i];
      m[i] = dy[i] / dx[i];
    }

    const tangents = new Array(n);
    tangents[0] = m[0];
    tangents[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] <= 0) {
        tangents[i] = 0;
      } else {
        const w1 = 2 * dx[i] + dx[i - 1];
        const w2 = dx[i] + 2 * dx[i - 1];
        tangents[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
      }
    }

    let seg = 0;
    for (let i = 0; i < 256; i++) {
      const x = i / 255;
      if (x <= xs[0]) {
        lut[i] = clamp255(Math.round(ys[0] * 255));
        continue;
      }
      if (x >= xs[n - 1]) {
        lut[i] = clamp255(Math.round(ys[n - 1] * 255));
        continue;
      }
      while (seg < n - 2 && x > xs[seg + 1]) seg++;
      const h = dx[seg];
      const t = (x - xs[seg]) / h;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      const y = h00 * ys[seg] + h10 * h * tangents[seg] + h01 * ys[seg + 1] + h11 * h * tangents[seg + 1];
      lut[i] = clamp255(Math.round(y * 255));
    }
    return lut;
  }

  /* ---------- Fast Box Filter (O(N) Integral/Sliding Window) ---------- */
  function boxFilter(src, w, h, r) {
    const tmp = new Float32Array(w * h);
    const dst = new Float32Array(w * h);
    const radius = Math.max(1, Math.round(r));
    const win = radius * 2 + 1;

    // Horizontal
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let x = -radius; x <= radius; x++) {
        const cx = x < 0 ? 0 : x >= w ? w - 1 : x;
        sum += src[row + cx];
      }
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / win;
        const removeIdx = x - radius < 0 ? 0 : x - radius;
        const addIdx = x + radius + 1 >= w ? w - 1 : x + radius + 1;
        sum += src[row + addIdx] - src[row + removeIdx];
      }
    }

    // Vertical
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -radius; y <= radius; y++) {
        const cy = y < 0 ? 0 : y >= h ? h - 1 : y;
        sum += tmp[cy * w + x];
      }
      for (let y = 0; y < h; y++) {
        dst[y * w + x] = sum / win;
        const removeY = y - radius < 0 ? 0 : y - radius;
        const addY = y + radius + 1 >= h ? h - 1 : y + radius + 1;
        sum += tmp[addY * w + x] - tmp[removeY * w + x];
      }
    }
    return dst;
  }

  /* ---------- Fast Guided Filter for Hair-Level Edge Matting ---------- */
  function guidedFilterMatte(guideLuma, rawMask, w, h, radius, eps) {
    const N = w * h;
    const meanI = boxFilter(guideLuma, w, h, radius);
    const meanP = boxFilter(rawMask, w, h, radius);

    const corrII = new Float32Array(N);
    const corrIP = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      corrII[i] = guideLuma[i] * guideLuma[i];
      corrIP[i] = guideLuma[i] * rawMask[i];
    }

    const meanII = boxFilter(corrII, w, h, radius);
    const meanIP = boxFilter(corrIP, w, h, radius);

    const a = new Float32Array(N);
    const b = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const varI = meanII[i] - meanI[i] * meanI[i];
      const covIP = meanIP[i] - meanI[i] * meanP[i];
      a[i] = covIP / (varI + eps);
      b[i] = meanP[i] - a[i] * meanI[i];
    }

    const meanA = boxFilter(a, w, h, radius);
    const meanB = boxFilter(b, w, h, radius);
    const out = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      out[i] = clamp01(meanA[i] * guideLuma[i] + meanB[i]);
    }
    return out;
  }

  /* ---------- Edge-Aware Fallback Subject Mask (if MediaPipe CDN unavailable) ---------- */
  function computeFallbackPortraitMask(rgba, w, h) {
    const N = w * h;
    const luma = new Float32Array(N);
    let bgR = 0, bgG = 0, bgB = 0, bgCount = 0;
    const border = Math.max(4, Math.floor(Math.min(w, h) * 0.06));

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const p = i * 4;
        const r = rgba[p] / 255;
        const g = rgba[p + 1] / 255;
        const b = rgba[p + 2] / 255;
        luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
        if (x < border || x >= w - border || y < border) {
          bgR += r; bgG += g; bgB += b; bgCount++;
        }
      }
    }
    bgR /= Math.max(1, bgCount);
    bgG /= Math.max(1, bgCount);
    bgB /= Math.max(1, bgCount);

    const raw = new Float32Array(N);
    for (let y = 0; y < h; y++) {
      const ny = (y / h - 0.56) / 0.44;
      for (let x = 0; x < w; x++) {
        const nx = (x / w - 0.5) / 0.34;
        const i = y * w + x;
        const p = i * 4;
        const r = rgba[p] / 255, g = rgba[p + 1] / 255, b = rgba[p + 2] / 255;
        const colorDist = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);
        const spatial = Math.exp(-(nx * nx * 0.85 + ny * ny * 0.65));
        const score = spatial * 0.72 + clamp01(colorDist * 1.45) * 0.58;
        raw[i] = clamp01((score - 0.48) * 3.6);
      }
    }
    return guidedFilterMatte(luma, raw, w, h, Math.max(4, Math.round(w * 0.015)), 0.002);
  }

  /* ---------- Refine Subject Matte (Tight Hair-Level Guided Filter + Edge Shift + Manual Strokes) ---------- */
  function refineMatte(rgba, baseMask, strokeMask, w, h, opts) {
    const N = w * h;
    const luma = new Float32Array(N);
    const merged = new Float32Array(N);

    for (let i = 0; i < N; i++) {
      const p = i * 4;
      luma[i] = (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) / 255;
      let m = baseMask ? baseMask[i] : 0;
      if (strokeMask) {
        const s = strokeMask[i];
        if (s > 0.01) m = Math.max(m, s);
        else if (s < -0.01) m = Math.min(m, 1 + s);
      }
      merged[i] = clamp01(m);
    }

    // Tight Guided Filter snaps neural mask onto real hair, cap & clothing edges without smearing
    const precision = clamp01((opts.edgePrecision ?? 78) / 100);
    const hairDetail = clamp01((opts.hairDetail ?? 68) / 100);
    const radius = Math.max(2, Math.round((2 + precision * 5) * (w / 720)));
    const eps = 0.008 * (1 - hairDetail * 0.94) + 0.00015;

    let refined = guidedFilterMatte(luma, merged, w, h, radius, eps);

    // Keep core subject 100% solid and core background 0% clean; only apply guided refinement along boundary band
    const shift = (opts.edgeShift || 0) / 100;
    const feather = clamp01((opts.feather ?? 18) / 100);
    const slope = 2.4 + (1 - feather) * 6.0;

    for (let i = 0; i < N; i++) {
      const orig = merged[i];
      // Blend guided matte strongest near edges (0.08..0.92), keep interior pure
      const edgeWeight = Math.min(1, Math.min(orig, 1 - orig) * 4.5);
      const blended = orig * (1 - edgeWeight) + refined[i] * edgeWeight;
      const v = (blended - 0.5 + shift * 0.30) * slope + 0.5;
      refined[i] = clamp01(v);
    }
    return refined;
  }

  /* ---------- True 3D Background Depth Map (Clean Subject Plane vs Progressive Background) ---------- */
  function buildDepthMap(subjectMatte, w, h, opts) {
    const N = w * h;
    const depth = new Float32Array(N);
    const horizon = clamp01((opts.horizonTilt ?? 55) / 100);
    const range = 0.45 + clamp01((opts.depthRange ?? 72) / 100) * 0.55;

    // Wide halo gives natural distance falloff as background moves further from subject silhouette
    const halo = boxFilter(subjectMatte, w, h, Math.max(10, Math.round(w * 0.055)));

    for (let y = 0; y < h; y++) {
      const ny = y / h;
      // Ground near bottom (0.0) -> sky/distant horizon at top (1.0)
      const perspective = clamp01((1 - ny) * (0.45 + horizon * 0.70));
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const subj = subjectMatte[i];
        const nearSubj = halo[i];
        // Subject sits cleanly on focal plane 0.14; background starts at 0.58 and deepens to 1.0
        const bgDepth = clamp01(0.58 + perspective * 0.30 * range + (1 - nearSubj) * 0.14 * range);
        depth[i] = subj * 0.14 + (1 - subj) * bgDepth;
      }
    }
    return depth;
  }

  /* ---------- Progressive 5-Style DSLR Bokeh Renderer (36-Sample Vogel Spiral + Anti-Halo Cutout) ---------- */
  function applyDSLRBokeh(rgba, subjectMatte, depthMap, w, h, opts) {
    const aperture = opts.aperture ?? 2.0; // f/1.2 to f/16
    if (aperture >= 14) return new Uint8ClampedArray(rgba);

    const maxBlur = clamp01((16 - aperture) / 14.8) * Math.max(8, Math.min(30, w * 0.032));
    if (maxBlur < 0.8) return new Uint8ClampedArray(rgba);

    const style = opts.bokehStyle || 'circular';
    const highlightBoost = clamp01((opts.bokehHighlights ?? 45) / 100) * 1.5;
    const falloffPow = 0.55 + ((opts.depthFalloff ?? 50) / 100) * 1.45;
    const dehalo = clamp01((opts.antiHalo ?? 65) / 100);

    // Focus plane depth sampled at Tap-to-Focus point
    const fx = Math.min(w - 1, Math.max(0, Math.round((opts.focusX ?? 0.5) * (w - 1))));
    const fy = Math.min(h - 1, Math.max(0, Math.round((opts.focusY ?? 0.42) * (h - 1))));
    const focusDepth = depthMap[fy * w + fx];
    const focusingSubject = focusDepth < 0.36;

    // 36-Sample Golden-Angle Vogel Spiral for creamy, ring-free optical bokeh
    const samples = [];
    const N_SAMPLES = 36;
    const GOLDEN_ANGLE = 2.399963229728653;
    for (let k = 0; k < N_SAMPLES; k++) {
      const rad = Math.sqrt((k + 0.5) / N_SAMPLES);
      const angle = k * GOLDEN_ANGLE;
      let ox = Math.cos(angle) * rad;
      let oy = Math.sin(angle) * rad;

      if (style === 'hexagonal') {
        const sector = ((angle % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3);
        const hex = Math.cos(Math.PI / 6) / Math.cos(sector - Math.PI / 6);
        ox *= hex * 0.92;
        oy *= hex * 0.92;
      } else if (style === 'motion') {
        oy *= 0.22;
      }
      samples.push({ ox, oy, rad });
    }

    const out = new Uint8ClampedArray(rgba.length);
    const cx = w * 0.5, cy = h * 0.5;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const p = i * 4;
        const matte = subjectMatte[i];

        // Fast path: interior of sharp subject when subject is in focus
        if (focusingSubject && matte > 0.98) {
          out[p] = rgba[p];
          out[p + 1] = rgba[p + 1];
          out[p + 2] = rgba[p + 2];
          out[p + 3] = 255;
          continue;
        }

        const effectiveDepth = focusingSubject ? Math.max(0.55, depthMap[i]) : depthMap[i];
        const dDiff = Math.abs(effectiveDepth - focusDepth);
        const coc = Math.pow(clamp01(dDiff * 1.45), falloffPow) * maxBlur;

        if (coc < 0.7) {
          out[p] = rgba[p];
          out[p + 1] = rgba[p + 1];
          out[p + 2] = rgba[p + 2];
          out[p + 3] = 255;
          continue;
        }

        let swirlAng = 0;
        let swirlStretch = 1;
        if (style === 'helios') {
          const dxC = (x - cx) / w;
          const dyC = (y - cy) / h;
          const distC = Math.sqrt(dxC * dxC + dyC * dyC);
          swirlAng = Math.atan2(dyC, dxC) + Math.PI * 0.5;
          swirlStretch = 1 + distC * 0.9;
        }

        let sumR = 0, sumG = 0, sumB = 0, sumW = 0;
        for (let s = 0; s < N_SAMPLES; s++) {
          let sxOff = samples[s].ox * coc;
          let syOff = samples[s].oy * coc;

          if (style === 'helios') {
            const cosA = Math.cos(swirlAng), sinA = Math.sin(swirlAng);
            const rx = sxOff * cosA - syOff * sinA;
            const ry = (sxOff * sinA + syOff * cosA) / swirlStretch;
            sxOff = rx * cosA + ry * sinA;
            syOff = -rx * sinA + ry * cosA;
          }

          const sx = Math.min(w - 1, Math.max(0, Math.round(x + sxOff)));
          const sy = Math.min(h - 1, Math.max(0, Math.round(y + syOff)));
          const si = sy * w + sx;
          const sp = si * 4;

          // Strong Anti-Halo Decontamination: exclude sharp subject pixels from background bokeh disk
          let weight = 1.0;
          if (focusingSubject && dehalo > 0 && subjectMatte[si] > 0.35) {
            weight *= Math.max(0.02, 1 - subjectMatte[si] * dehalo * 0.98);
          }

          const r = rgba[sp], g = rgba[sp + 1], b = rgba[sp + 2];
          const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          if (highlightBoost > 0 && luma > 0.70) {
            weight *= 1 + (luma - 0.70) * 3.8 * highlightBoost;
          }
          if (style === 'zeiss' && samples[s].rad > 0.78) {
            weight *= 1.24;
          }

          sumR += r * weight;
          sumG += g * weight;
          sumB += b * weight;
          sumW += weight;
        }

        const inv = 1 / Math.max(1e-5, sumW);
        const br = sumR * inv, bg = sumG * inv, bb = sumB * inv;

        if (focusingSubject) {
          // Razor-sharp edge-to-edge DSLR subject cutout over creamy blurred background
          out[p] = clamp255(br * (1 - matte) + rgba[p] * matte);
          out[p + 1] = clamp255(bg * (1 - matte) + rgba[p + 1] * matte);
          out[p + 2] = clamp255(bb * (1 - matte) + rgba[p + 2] * matte);
        } else {
          out[p] = clamp255(br);
          out[p + 1] = clamp255(bg);
          out[p + 2] = clamp255(bb);
        }
        out[p + 3] = 255;
      }
    }
    return out;
  }

  /* ---------- RGB <-> HSL Helpers ---------- */
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) * 0.5;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h *= 60;
    }
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    if (s <= 0) {
      const v = clamp255(l * 255);
      return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hk = h / 360;
    const hue2rgb = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [
      clamp255(hue2rgb(hk + 1 / 3) * 255),
      clamp255(hue2rgb(hk) * 255),
      clamp255(hue2rgb(hk - 1 / 3) * 255)
    ];
  }

  const HSL_CENTERS = [0, 30, 60, 120, 180, 225, 275, 320]; // R, O, Y, G, A, B, P, M

  /* ---------- Compute Selective Mask Weight Map (0..1) ---------- */
  function buildSelectiveMask(w, h, maskState, subjectMatte, customBrush) {
    if (!maskState || maskState.type === 'none') return null;
    const N = w * h;
    const out = new Float32Array(N);
    const inv = !!maskState.invert;

    if (maskState.type === 'subject' && subjectMatte) {
      for (let i = 0; i < N; i++) out[i] = inv ? 1 - subjectMatte[i] : subjectMatte[i];
      return out;
    }
    if (maskState.type === 'background' && subjectMatte) {
      for (let i = 0; i < N; i++) out[i] = inv ? subjectMatte[i] : 1 - subjectMatte[i];
      return out;
    }
    if (maskState.type === 'radial') {
      const cx = (maskState.cx ?? 0.5) * w;
      const cy = (maskState.cy ?? 0.5) * h;
      const rx = Math.max(10, (maskState.radius ?? 0.35) * w);
      const ry = Math.max(10, (maskState.radius ?? 0.35) * h);
      const feather = Math.max(0.05, (maskState.feather ?? 50) / 100);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const d = Math.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2);
          let v = 1 - clamp01((d - (1 - feather)) / feather);
          if (inv) v = 1 - v;
          out[y * w + x] = v;
        }
      }
      return out;
    }
    if (maskState.type === 'linear') {
      const split = clamp01(maskState.position ?? 0.5);
      const feather = Math.max(0.05, (maskState.feather ?? 45) / 100);
      for (let y = 0; y < h; y++) {
        const ny = y / h;
        let v = 1 - clamp01((ny - (split - feather * 0.5)) / feather);
        if (inv) v = 1 - v;
        for (let x = 0; x < w; x++) out[y * w + x] = v;
      }
      return out;
    }
    if (maskState.type === 'brush' && customBrush) {
      for (let i = 0; i < N; i++) {
        const v = clamp01(customBrush[i]);
        out[i] = inv ? 1 - v : v;
      }
      return out;
    }
    return null;
  }

  /* ---------- Full Pixel Pipeline (Light, Color, HSL, Curves, Portrait, Masks, Optics) ---------- */
  function processImage(srcData, w, h, state, aux) {
    let data = new Uint8ClampedArray(srcData);

    // 1. Portrait 3D Depth Bokeh (runs before film grain/vignette for authentic lens look)
    let refinedMatte = aux.refinedMatte || null;
    let depthMap = aux.depthMap || null;
    if (state.portrait.enabled && refinedMatte && depthMap) {
      if (state.portrait.inspector === 'heatmap') {
        return renderDepthHeatmap(depthMap, w, h);
      }
      if (state.portrait.inspector === 'depth') {
        return renderDepthGray(depthMap, w, h);
      }
      if (state.portrait.inspector === 'matte') {
        return renderEdgeMatte(refinedMatte, w, h);
      }
      data = applyDSLRBokeh(data, refinedMatte, depthMap, w, h, state.portrait);
    }

    // Precompute Curve LUTs
    const lutRGB = buildCurveLUT(state.curves.rgb);
    const lutR = buildCurveLUT(state.curves.r);
    const lutG = buildCurveLUT(state.curves.g);
    const lutB = buildCurveLUT(state.curves.b);

    // Light & Color constants
    const expMul = Math.pow(2, state.light.exposure / 50);
    const contrastF = (state.light.contrast + 100) / 100;
    const highlights = state.light.highlights / 100;
    const shadows = state.light.shadows / 100;
    const fade = (state.light.fade / 100) * 42;

    const temp = state.color.temp * 0.65;
    const tint = state.color.tint * 0.55;
    const sat = 1 + state.color.saturation / 100;
    const vib = state.color.vibrance / 100;
    const globalHue = state.color.hue || 0;

    // Check if HSL has any active edits
    const hslActive = state.hsl.some((b) => b.h !== 0 || b.s !== 0 || b.l !== 0);

    // Selective mask map
    const selMask = buildSelectiveMask(w, h, state.mask, refinedMatte, aux.maskBrush);
    const mExp = selMask ? Math.pow(2, state.mask.exposure / 50) : 1;
    const mCon = selMask ? (state.mask.contrast + 100) / 100 : 1;
    const mTemp = selMask ? state.mask.temp * 0.65 : 0;
    const mSat = selMask ? 1 + state.mask.saturation / 100 : 1;
    const showMaskRed = selMask && state.mask.showOverlay && aux.isPreview;

    // Optics
    const grainAmt = state.optics.grain * 0.55;
    const vigAmt = state.optics.vignette / 100;
    const cx = w * 0.5, cy = h * 0.5;
    const maxDist = Math.sqrt(cx * cx + cy * cy);

    let seed = 1337;
    const fastRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647) - 0.5;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const p = idx * 4;
        let r = data[p], g = data[p + 1], b = data[p + 2];

        // Exposure
        r *= expMul; g *= expMul; b *= expMul;

        // Shadows & Highlights
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (shadows !== 0) {
          const shW = Math.pow(1 - clamp01(lum), 2);
          const shDelta = shadows * shW * 68;
          r += shDelta; g += shDelta; b += shDelta;
        }
        if (highlights !== 0) {
          const hiW = Math.pow(clamp01(lum), 2);
          const hiDelta = highlights * hiW * 68;
          r += hiDelta; g += hiDelta; b += hiDelta;
        }

        // Contrast & Fade
        r = (r - 128) * contrastF + 128 + fade;
        g = (g - 128) * contrastF + 128 + fade;
        b = (b - 128) * contrastF + 128 + fade;

        // Temp & Tint
        r += temp + tint * 0.35;
        g -= tint * 0.65;
        b -= temp - tint * 0.35;

        // Vibrance & Saturation
        const avg = 0.299 * r + 0.587 * g + 0.114 * b;
        const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
        const curSat = maxC > 0 ? (maxC - minC) / maxC : 0;
        const effSat = sat + vib * (1 - curSat);
        r = avg + (r - avg) * effSat;
        g = avg + (g - avg) * effSat;
        b = avg + (b - avg) * effSat;

        // Global Hue + 8-Band HSL Color Mixer
        if (hslActive || globalHue !== 0) {
          let [hVal, sVal, lVal] = rgbToHsl(clamp255(r), clamp255(g), clamp255(b));
          hVal += globalHue;
          if (hslActive && sVal > 0.03) {
            let dH = 0, dS = 0, dL = 0;
            for (let bi = 0; bi < 8; bi++) {
              const band = state.hsl[bi];
              if (band.h === 0 && band.s === 0 && band.l === 0) continue;
              let diff = Math.abs(hVal - HSL_CENTERS[bi]);
              if (diff > 180) diff = 360 - diff;
              const width = 42;
              if (diff < width) {
                const wCos = 0.5 * (1 + Math.cos((diff / width) * Math.PI));
                dH += band.h * 0.45 * wCos;
                dS += (band.s / 100) * wCos;
                dL += (band.l / 100) * 0.35 * wCos;
              }
            }
            hVal += dH;
            sVal = clamp01(sVal * (1 + dS));
            lVal = clamp01(lVal + dL);
          }
          const rgb = hslToRgb(hVal, sVal, lVal);
          r = rgb[0]; g = rgb[1]; b = rgb[2];
        }

        // Tone Curves (Master RGB + Individual R/G/B)
        r = lutR[lutRGB[clamp255(Math.round(r))]];
        g = lutG[lutRGB[clamp255(Math.round(g))]];
        b = lutB[lutRGB[clamp255(Math.round(b))]];

        // Selective Mask Local Adjustments
        if (selMask) {
          const mw = selMask[idx];
          if (mw > 0.004) {
            let mr = r * mExp + mTemp;
            let mg = g * mExp;
            let mb = b * mExp - mTemp;
            mr = (mr - 128) * mCon + 128;
            mg = (mg - 128) * mCon + 128;
            mb = (mb - 128) * mCon + 128;
            const mAvg = 0.299 * mr + 0.587 * mg + 0.114 * mb;
            mr = mAvg + (mr - mAvg) * mSat;
            mg = mAvg + (mg - mAvg) * mSat;
            mb = mAvg + (mb - mAvg) * mSat;

            r = r * (1 - mw) + mr * mw;
            g = g * (1 - mw) + mg * mw;
            b = b * (1 - mw) + mb * mw;

            if (showMaskRed) {
              const alpha = mw * 0.38;
              r = r * (1 - alpha) + 255 * alpha;
              g = g * (1 - alpha) + 35 * alpha;
              b = b * (1 - alpha) + 60 * alpha;
            }
          }
        }

        // Vignette
        if (vigAmt > 0) {
          const dx = x - cx, dy = y - cy;
          const dist = Math.sqrt(dx * dx + dy * dy) / maxDist;
          const vFactor = 1 - clamp01((dist - 0.35) / 0.72) ** 2 * vigAmt * 0.85;
          r *= vFactor; g *= vFactor; b *= vFactor;
        }

        // 35mm Film Grain
        if (grainAmt > 0) {
          const n = fastRand() * grainAmt;
          r += n; g += n; b += n;
        }

        data[p] = clamp255(r);
        data[p + 1] = clamp255(g);
        data[p + 2] = clamp255(b);
        data[p + 3] = 255;
      }
    }

    // Unsharp Mask (Sharpness)
    if (state.optics.sharpness > 0) {
      data = applySharpen(data, w, h, state.optics.sharpness / 100);
    }

    return data;
  }

  function applySharpen(src, w, h, amt) {
    const out = new Uint8ClampedArray(src);
    const k = amt * 1.1;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const center = src[p + c];
          const avg = (
            src[p - 4 + c] + src[p + 4 + c] +
            src[p - w * 4 + c] + src[p + w * 4 + c]
          ) * 0.25;
          out[p + c] = clamp255(center + (center - avg) * k);
        }
      }
    }
    return out;
  }

  /* ---------- Inspector Visualizers ---------- */
  function renderDepthHeatmap(depthMap, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const d = clamp01(depthMap[i]); // 0 near (warm yellow/red) -> 1 far (deep blue/purple)
      const p = i * 4;
      out[p] = clamp255((1 - d) * 255);
      out[p + 1] = clamp255(Math.sin(d * Math.PI) * 210);
      out[p + 2] = clamp255(d * 255);
      out[p + 3] = 255;
    }
    return out;
  }

  function renderDepthGray(depthMap, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const v = clamp255((1 - depthMap[i]) * 255);
      const p = i * 4;
      out[p] = v; out[p + 1] = v; out[p + 2] = v; out[p + 3] = 255;
    }
    return out;
  }

  function renderEdgeMatte(matte, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const v = clamp255(matte[i] * 255);
      const p = i * 4;
      out[p] = v; out[p + 1] = v; out[p + 2] = v; out[p + 3] = 255;
    }
    return out;
  }

  /* ---------- Bilinear Float32 Mask Rescaler (for Full-Resolution Export) ---------- */
  function rescaleFloatMask(src, sw, sh, dw, dh) {
    if (!src) return null;
    if (sw === dw && sh === dh) return src;
    const out = new Float32Array(dw * dh);
    for (let y = 0; y < dh; y++) {
      const sy = (y / dh) * (sh - 1);
      const y0 = Math.floor(sy), y1 = Math.min(sh - 1, y0 + 1);
      const fy = sy - y0;
      for (let x = 0; x < dw; x++) {
        const sx = (x / dw) * (sw - 1);
        const x0 = Math.floor(sx), x1 = Math.min(sw - 1, x0 + 1);
        const fx = sx - x0;
        const v00 = src[y0 * sw + x0];
        const v10 = src[y0 * sw + x1];
        const v01 = src[y1 * sw + x0];
        const v11 = src[y1 * sw + x1];
        out[y * dw + x] = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
      }
    }
    return out;
  }


  /* ---------- Adobe DNG 1.4 (Uncompressed 24-bit RGB TIFF/DNG) Header Builder ---------- */
  function buildDngHeader(w, h) {
    const enc = (str) => {
      const a = new Uint8Array(str.length + 1);
      for (let i = 0; i < str.length; i++) a[i] = str.charCodeAt(i) & 0x7f;
      a[str.length] = 0;
      return a;
    };
    const makeBytes = enc('Lumina Pro');
    const modelBytes = enc('Lumina Pro Studio');
    const softBytes = enc('Lumina Pro Studio v2');
    const ucmBytes = enc('Lumina Pro Studio');

    const numEntries = 17;
    const ifdOffset = 8;
    const ifdSize = 2 + numEntries * 12 + 4;
    const extraStart = ifdOffset + ifdSize;

    const bpsOff = extraStart;
    const makeOff = bpsOff + 6;
    const modelOff = makeOff + makeBytes.length;
    const softOff = modelOff + modelBytes.length;
    const ucmOff = softOff + softBytes.length;
    let pixelOff = ucmOff + ucmBytes.length;
    const pad = (4 - (pixelOff % 4)) % 4;
    pixelOff += pad;

    const buf = new ArrayBuffer(pixelOff);
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    let pos = 0;

    // TIFF Little-Endian Header ("II", 42, IFD offset)
    u8[0] = 0x49; u8[1] = 0x49;
    dv.setUint16(2, 42, true);
    dv.setUint32(4, ifdOffset, true);
    pos = 8;

    dv.setUint16(pos, numEntries, true);
    pos += 2;

    const addEntry = (tag, typ, count, valOrOff) => {
      dv.setUint16(pos, tag, true);
      dv.setUint16(pos + 2, typ, true);
      dv.setUint32(pos + 4, count, true);
      dv.setUint32(pos + 8, valOrOff >>> 0, true);
      pos += 12;
    };

    const stripBytes = w * h * 3;
    // Strictly ascending TIFF/DNG tag IDs
    addEntry(256, 4, 1, w);
    addEntry(257, 4, 1, h);
    addEntry(258, 3, 3, bpsOff);
    addEntry(259, 3, 1, 1);
    addEntry(262, 3, 1, 2);
    addEntry(271, 2, makeBytes.length, makeOff);
    addEntry(272, 2, modelBytes.length, modelOff);
    addEntry(273, 4, 1, pixelOff);
    addEntry(274, 3, 1, 1);
    addEntry(277, 3, 1, 3);
    addEntry(278, 4, 1, h);
    addEntry(279, 4, 1, stripBytes);
    addEntry(284, 3, 1, 1);
    addEntry(305, 2, softBytes.length, softOff);
    addEntry(50706, 1, 4, 0x00000401); // DNGVersion 1.4.0.0
    addEntry(50707, 1, 4, 0x00000101); // DNGBackwardVersion 1.1.0.0
    addEntry(50708, 2, ucmBytes.length, ucmOff);

    dv.setUint32(pos, 0, true); // Next IFD = 0
    pos += 4;

    // BitsPerSample [8, 8, 8]
    dv.setUint16(bpsOff, 8, true);
    dv.setUint16(bpsOff + 2, 8, true);
    dv.setUint16(bpsOff + 4, 8, true);

    u8.set(makeBytes, makeOff);
    u8.set(modelBytes, modelOff);
    u8.set(softBytes, softOff);
    u8.set(ucmBytes, ucmOff);

    return u8;
  }

  global.LuminaEngine = {
    buildCurveLUT,
    computeFallbackPortraitMask,
    refineMatte,
    buildDepthMap,
    processImage,
    rescaleFloatMask,
    buildDngHeader
  };
})(window);
