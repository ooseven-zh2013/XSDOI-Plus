// Material 主题调色板（Monet 动态取色）
// 依赖 content/lib/material-color-utilities.js（Google 官方库，Apache-2.0）。
//
// 官方 HCT 色调板 + 可调「取色强度」：
//   soft     表面彩度 6 / outline 10（官方 Tonal Spot 观感，接近灰）
//   standard 表面彩度 14 / outline 14（默认；卡片能看到明显色相）
//   strong   表面彩度 24 / outline 18（强色调，接近 Android 的鲜艳模式）
// 文字用低彩度中性板（chroma 4），避免整页文字被染成荧光色。
//
// 取不到主色（跨域图 / 灰阶 / 无背景）时回退官方基线紫 #6750A4。
// 对外：XSDOI_MONET.BASELINE / paletteFromSeed / paletteFromBackground(cb, {strength})
(function (global) {
  'use strict';
  var M = global.XSDOI_MCU;
  var CHROMA_MIN = 8;
  var SAMPLE_TIMEOUT = 5000;
  var TOTAL_TIMEOUT = 7000;

  // 三档强度（用户 2026-12-11 反馈后调整）：
  //   soft     = 原 standard（surf 14，有明显色相）
  //   standard = 原 strong（surf 24，更明显）
  //   strong   = 直接把卡片表面提亮成主色调（更高 chroma + 表面 tone 上移）
  var TONES_STD = {
    dark:  { page: 6,  surf: 12, high: 17, highest: 22 },
    light: { page: 98, surf: 94, high: 92, highest: 90 }
  };
  var STRENGTHS = {
    soft:     { surf: 14, nv: 14, dark: TONES_STD.dark, light: TONES_STD.light },
    standard: { surf: 24, nv: 18, dark: TONES_STD.dark, light: TONES_STD.light },
    strong:   { surf: 40, nv: 20,
                dark:  { page: 6,  surf: 22, high: 26, highest: 30 },
                light: { page: 98, surf: 88, high: 85, highest: 82 } },
    baseline: { surf: 4,  nv: 8,  dark: TONES_STD.dark, light: TONES_STD.light }
  };
  function strengthOf(s) { return STRENGTHS[s] || STRENGTHS.standard; }

  var FALLBACK = {
    light: {
      page: '#FDF8FD', surface: '#F2ECF1', surfaceHigh: '#ECE7EB', surfaceHighest: '#E6E1E6',
      outline: '#CAC4CF', outlineStrong: '#79747E',
      primary: '#6750A4', primaryFill: '#6750A4', onPrimary: '#FFFFFF',
      primaryContainer: '#E9DDFF', onPrimaryContainer: '#22005D',
      secondaryContainer: '#E8DEF8', onSecondaryContainer: '#1D192B',
      onSurface: '#1C1B1E', onSurfaceVariant: '#49454E'
    },
    dark: {
      page: '#141316', surface: '#201F22', surfaceHigh: '#2B292D', surfaceHighest: '#363438',
      outline: '#49454E', outlineStrong: '#938F99',
      primary: '#CFBCFF', primaryFill: '#735CB1', onPrimary: '#381E72',
      primaryContainer: '#4F378A', onPrimaryContainer: '#E9DDFF',
      secondaryContainer: '#4A4458', onSecondaryContainer: '#E8DEF8',
      onSurface: '#E6E1E6', onSurfaceVariant: '#CAC4CF'
    },
    source: '#6750A4'
  };

  function hexOf(p, t) { return M.hexFromArgb(p.tone(t)); }

  function roles(core, dark, s) {
    var nS = core.nS, nT = core.nT, nv = core.nv, a1 = core.a1, a2 = core.a2;
    if (dark) return {
      page: hexOf(nS, s.dark.page), surface: hexOf(nS, s.dark.surf),
      surfaceHigh: hexOf(nS, s.dark.high), surfaceHighest: hexOf(nS, s.dark.highest),
      outline: hexOf(nv, 30), outlineStrong: hexOf(nv, 60),
      primary: hexOf(a1, 80), primaryFill: hexOf(a1, 45), onPrimary: hexOf(a1, 20),
      primaryContainer: hexOf(a1, 30), onPrimaryContainer: hexOf(a1, 90),
      secondaryContainer: hexOf(a2, 30), onSecondaryContainer: hexOf(a2, 90),
      onSurface: hexOf(nT, 90), onSurfaceVariant: hexOf(nv, 80)
    };
    return {
      page: hexOf(nS, s.light.page), surface: hexOf(nS, s.light.surf),
      surfaceHigh: hexOf(nS, s.light.high), surfaceHighest: hexOf(nS, s.light.highest),
      outline: hexOf(nv, 80), outlineStrong: hexOf(nv, 50),
      primary: hexOf(a1, 40), primaryFill: hexOf(a1, 40), onPrimary: hexOf(a1, 100),
      primaryContainer: hexOf(a1, 90), onPrimaryContainer: hexOf(a1, 10),
      secondaryContainer: hexOf(a2, 90), onSecondaryContainer: hexOf(a2, 10),
      onSurface: hexOf(nT, 10), onSurfaceVariant: hexOf(nv, 30)
    };
  }

  /* 生成调色板。surf 是表面彩度；nT 固定 chroma 4 留给文字，
     nv 是 outline / onSurfaceVariant 的中性变体。 */
  function makePalette(argb, strength) {
    if (!M || typeof argb !== 'number') return null;
    var hct;
    try { hct = M.Hct.fromInt(argb); } catch (e) { return null; }
    if (!hct || hct.chroma < CHROMA_MIN) return null;
    var s = strengthOf(strength);
    var core;
    try {
      core = {
        a1: M.TonalPalette.fromHueAndChroma(hct.hue, Math.max(48, hct.chroma)),
        a2: M.TonalPalette.fromHueAndChroma(hct.hue, 16),
        nS: M.TonalPalette.fromHueAndChroma(hct.hue, s.surf),
        nT: M.TonalPalette.fromHueAndChroma(hct.hue, 4),
        nv: M.TonalPalette.fromHueAndChroma(hct.hue, s.nv)
      };
    } catch (e) { return null; }
    return {
      light: roles(core, false, s),
      dark: roles(core, true, s),
      source: M.hexFromArgb(argb),
      strength: STRENGTHS[strength] ? strength : 'standard'
    };
  }

  var BASELINE = (M && makePalette(M.argbFromHex('#6750A4'), 'baseline')) || FALLBACK;

  function parseColor(str) {
    if (typeof str !== 'string') return null;
    var m = str.match(/^#([0-9a-f]{3,8})$/i);
    if (m) {
      var h = m[1];
      if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
      if (h.length >= 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    var m2 = str.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/);
    return m2 ? [+m2[1], +m2[2], +m2[3]] : null;
  }
  function argbFromRgb(rgb) { return M ? M.argbFromRgb(rgb[0], rgb[1], rgb[2]) : null; }

  function paletteFromColorString(str, strength) {
    var rgb = parseColor(str);
    return rgb ? makePalette(argbFromRgb(rgb), strength) : null;
  }
  /* 渐变：不是只取第一个色标，而是在两个色标之间插值采样 8 个像素，
     交给官方 Celebi 量化 + Score 选主色。这样「黑→紫」会取到中间更鲜艳的紫，
     不会因为黑色占一半就被平均成低彩度暗紫。 */
  function paletteFromGradient(c1, c2, strength) {
    if (!M) return null;
    var a = parseColor(c1), b = parseColor(c2);
    if (!a && !b) return null;
    if (!a) a = b;
    if (!b) b = a;
    var n = 8;
    var data = new Uint8ClampedArray(n * 4);
    for (var i = 0; i < n; i++) {
      var t = n === 1 ? 0 : i / (n - 1);
      data[i * 4] = Math.round(a[0] + (b[0] - a[0]) * t);
      data[i * 4 + 1] = Math.round(a[1] + (b[1] - a[1]) * t);
      data[i * 4 + 2] = Math.round(a[2] + (b[2] - a[2]) * t);
      data[i * 4 + 3] = 255;
    }
    var argb;
    try { argb = M.sourceColorFromImageBytes(data); } catch (e) { return null; }
    return makePalette(argb, strength);
  }

  function paletteFromPixels(data, strength) {
    if (!M) return null;
    var argb;
    try { argb = M.sourceColorFromImageBytes(data); } catch (e) { return null; }
    return makePalette(argb, strength);
  }
  function drawPixels(source) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    var ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no-2d');
    ctx.drawImage(source, 0, 0, 64, 64);
    return ctx.getImageData(0, 0, 64, 64).data;
  }

  function sampleImage(src, cb, strength) {
    var settled = false;
    function done(pal, meta) { if (!settled) { settled = true; cb(pal, meta); } }
    function tryDraw(source) {
      var pal;
      try { pal = paletteFromPixels(drawPixels(source), strength); }
      catch (e) { return done(null, { status: 'fallback', reason: 'canvas' }); }
      done(pal, pal ? { status: 'ok' } : { status: 'neutral' });
    }
    // 优先复用背景层已解码的 <img>；repeat 模式是 CSS background，走下面的 Image
    var layer = document.getElementById('xsdoi-bg-layer');
    var existing = layer && layer.querySelector('img');
    if (existing && existing.complete && existing.naturalWidth) return tryDraw(existing);
    if (typeof src !== 'string' || !src) return done(null, { status: 'none' });

    var img = new Image();
    var timer = setTimeout(function () { done(null, { status: 'timeout' }); }, SAMPLE_TIMEOUT);
    img.crossOrigin = 'anonymous';
    img.onload = function () { clearTimeout(timer); tryDraw(img); };
    img.onerror = function () {
      clearTimeout(timer);
      // 不支持 CORS 的图源：再试一次不带 crossOrigin；canvas taint 由 tryDraw 兜住
      var img2 = new Image();
      img2.onload = function () { tryDraw(img2); };
      img2.onerror = function () { done(null, { status: 'fallback', reason: 'load' }); };
      img2.src = src;
    };
    img.src = src;
  }

  /* 视频：直接取第一帧。readyState >= 2 表示当前帧已可读，
     这时 drawImage 拿到的就是第一帧；采样一次就结束，不追后续画面。 */
  function sampleVideo(cb, strength) {
    var start = Date.now(), settled = false, timer = 0;
    function done(pal, meta) { if (!settled) { settled = true; clearInterval(timer); cb(pal, meta); } }
    timer = setInterval(function () {
      var layer = document.getElementById('xsdoi-bg-layer');
      var v = layer && layer.querySelector('video');
      if (v && v.readyState >= 2 && v.videoWidth) {
        var pal;
        try { pal = paletteFromPixels(drawPixels(v), strength); }
        catch (e) { return done(null, { status: 'fallback', reason: 'canvas' }); }
        return done(pal, pal ? { status: 'ok' } : { status: 'neutral' });
      }
      if (Date.now() - start > SAMPLE_TIMEOUT) done(null, { status: 'timeout' });
    }, 100);
  }

  function paletteFromBackground(cb, opts) {
    var strength = (opts && opts.strength) || 'standard';
    var settled = false;
    var timer = setTimeout(function () { finish(null, { status: 'timeout' }); }, TOTAL_TIMEOUT);
    function finish(pal, meta) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      meta = meta || {};
      meta.strength = strength;
      if (pal) { meta.status = 'ok'; meta.source = pal.source || ''; }
      else { meta.status = meta.status || 'fallback'; meta.source = ''; }
      cb(pal || null, meta);
    }
    try {
      chrome.storage.local.get(['bgType', 'bgSrc', 'bgColor', 'bgColor2'], function (d) {
        if (chrome.runtime.lastError || !d) return finish(null, { status: 'error' });
        var type = d.bgType;
        if (!type || type === 'none') return finish(null, { status: 'none' });
        if (type === 'color') {
          var p1 = paletteFromColorString(d.bgColor, strength);
          return finish(p1, p1 ? undefined : { status: 'neutral' });
        }
        if (type === 'gradient') {
          var p2 = paletteFromGradient(d.bgColor, d.bgColor2, strength);
          return finish(p2, p2 ? undefined : { status: 'neutral' });
        }
        if (type === 'image') {
          if (typeof d.bgSrc !== 'string') return finish(null, { status: 'fallback', reason: 'src' });
          return sampleImage(d.bgSrc, finish, strength);
        }
        if (type === 'video') return sampleVideo(finish, strength);
        finish(null, { status: 'none' });
      });
    } catch (e) { finish(null, { status: 'error' }); }
  }

  function paletteFromSeed(r, g, b, strength) {
    return M ? makePalette(M.argbFromRgb(r, g, b), strength) : null;
  }

  global.XSDOI_MONET = {
    BASELINE: BASELINE,
    paletteFromSeed: paletteFromSeed,
    paletteFromBackground: paletteFromBackground
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
