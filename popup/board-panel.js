// ============================================================
// 板块美化面板逻辑
// 主题四选一（互斥）：acrylic 亚克力 / liquid 液态玻璃 / none 仅透明化 / material
// + 透明度滑块、圆角滑块（四模式共有；Material 下透明度不生效）
// 兼容迁移：旧版 enabled 布尔 → acrylic / none
// ============================================================
(function () {
  'use strict';

  var DEFAULT_MODE = 'none';
  var DEFAULT_ALPHA = 0.55;
  var DEFAULT_ROUND = 0.5;
  var DEFAULT_STRENGTH = 'standard';
  var MODES = ['none', 'acrylic', 'liquid', 'material'];
  var STRENGTHS = ['soft', 'standard', 'strong'];

  var MODE_TIPS = {
    none: '仅透明主题：卡片半透明透出背景，不做模糊。',
    acrylic: '亚克力主题：半透明 + 背景模糊，经典毛玻璃质感。',
    liquid: '液态玻璃主题：背景保持清晰、不模糊，边缘高光 + 真实折射营造玻璃质感。',
    material: 'Material 主题：MD3 不透明色调表面 + 层级阴影；可开莫奈取色，从背景生成整套调色板。'
  };

  // saved = 已持久化到 storage 的值；draft = 当前界面正在编辑的值
  var saved = { mode: DEFAULT_MODE, alpha: DEFAULT_ALPHA, round: DEFAULT_ROUND, monet: false, monetStrength: DEFAULT_STRENGTH };
  var draft = { mode: DEFAULT_MODE, alpha: DEFAULT_ALPHA, round: DEFAULT_ROUND, monet: false, monetStrength: DEFAULT_STRENGTH };

  function clamp(v) {
    v = parseFloat(v);
    if (isNaN(v)) return DEFAULT_ALPHA;
    return Math.min(1, Math.max(0, v));
  }

  function clampRound(v) {
    v = parseFloat(v);
    if (isNaN(v)) return DEFAULT_ROUND;
    return Math.min(1, Math.max(0, v));
  }

  function sanitizeMode(v) {
    return MODES.indexOf(v) >= 0 ? v : DEFAULT_MODE;
  }
  function sanitizeStrength(v) {
    return STRENGTHS.indexOf(v) >= 0 ? v : DEFAULT_STRENGTH;
  }

  var modeGroup = document.getElementById('board-mode');
  var modeTip = document.getElementById('board-mode-tip');
  var alpha = document.getElementById('board-alpha');
  var alphaValue = document.getElementById('board-alpha-value');
  var roundEl = document.getElementById('board-round');
  var roundValue = document.getElementById('board-round-value');
  var saveBtn = document.getElementById('board-save');
  var monetRow = document.getElementById('board-monet-row');
  var monetEl = document.getElementById('board-monet');
  var alphaNote = document.getElementById('board-alpha-note');
  var strengthRow = document.getElementById('board-monet-strength-row');
  var strengthGroup = document.getElementById('board-monet-strength');
  var monetPreview = document.getElementById('board-monet-preview');
  var monetStatusEl = document.getElementById('board-monet-status');
  var monetSwatches = document.getElementById('board-monet-swatches');

  /* 莫奈取色结果：content script 取完色写到 storage.local，
     popup 只负责展示（源色 + Material 3 的 primary / primaryContainer / surface）。 */
  var monetData = { status: '', source: '', theme: 'light', preview: null };

  function monetStatusText() {
    var s = monetData.status;
    if (s === 'sampling') return '正在从背景取色…';
    if (s === 'ok') return '已从背景取色：' + (monetData.source || '') + (monetData.theme === 'dark' ? '（暗色方案）' : '（亮色方案）');
    if (s === 'neutral') return '背景主色接近灰阶，使用官方基线紫';
    if (s === 'none') return '未设置页面背景，使用官方基线紫';
    if (s === 'timeout') return '取色超时，使用官方基线紫';
    if (s === 'error') return '取色失败，使用官方基线紫';
    if (s === 'fallback') return '背景不可取色（跨域图片等），使用官方基线紫';
    return '等待取色…';
  }

  function renderMonetPreview() {
    var show = draft.mode === 'material' && draft.monet;
    if (monetPreview) monetPreview.hidden = !show;
    if (!show) return;
    if (monetStatusEl) monetStatusEl.textContent = monetStatusText();
    if (!monetSwatches) return;
    var p = monetData.preview;
    // 预览跟随站点当前明暗主题（content script 取色时记录 monetTheme）
    var palette = p ? (p[monetData.theme] || p.light) : null;
    var els = monetSwatches.querySelectorAll('.swatch');
    for (var i = 0; i < els.length; i++) {
      var role = els[i].getAttribute('data-role');
      var color = '';
      if (role === 'source') color = (p && p.source) || monetData.source || '';
      else if (palette) color = palette[role] || '';
      if (color) {
        els[i].style.backgroundColor = color;
        els[i].title = role + ' ' + color;
      } else {
        els[i].style.backgroundColor = '';
      }
    }
  }

  function loadMonetPreview() {
    try {
      chrome.storage.local.get(['monetStatus', 'monetSource', 'monetTheme', 'monetPreview'], function (d) {
        monetData.status = d.monetStatus || '';
        monetData.source = d.monetSource || '';
        monetData.theme = d.monetTheme === 'dark' ? 'dark' : 'light';
        monetData.preview = d.monetPreview || null;
        renderMonetPreview();
      });
    } catch (e) { /* 忽略 */ }
  }

  // 把 draft 同步到界面控件
  function syncUI() {
    if (modeGroup) {
      var btns = modeGroup.querySelectorAll('.bg-fit');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('active', btns[i].getAttribute('data-mode') === draft.mode);
      }
    }
    if (modeTip) modeTip.textContent = MODE_TIPS[draft.mode] || '';

    /* Material 主题：只有它才显示「莫奈取色」开关；透明度是非材质属性，置灰 */
    var isMaterial = draft.mode === 'material';
    if (monetRow) monetRow.hidden = !isMaterial;
    if (strengthRow) strengthRow.hidden = !(isMaterial && draft.monet);
    if (strengthGroup) {
      var sBtns = strengthGroup.querySelectorAll('.bg-fit');
      for (var j = 0; j < sBtns.length; j++) {
        sBtns[j].classList.toggle('active', sBtns[j].getAttribute('data-strength') === draft.monetStrength);
      }
    }
    if (monetEl) {
      monetEl.checked = draft.monet;
      monetEl.setAttribute('aria-checked', draft.monet ? 'true' : 'false');
    }
    if (alpha) alpha.disabled = isMaterial;
    if (alphaValue) alphaValue.disabled = isMaterial;
    if (alphaNote) alphaNote.hidden = !isMaterial;

    if (alpha) alpha.value = draft.alpha;
    if (alphaValue) alphaValue.value = draft.alpha.toFixed(2);
    if (roundEl) roundEl.value = draft.round;
    if (roundValue) roundValue.value = draft.round.toFixed(2);

    renderMonetPreview();
    if (typeof window.__xsdoiRefreshSliders === 'function') window.__xsdoiRefreshSliders();
  }

  // 判断 draft 与 saved 是否有差异，据此高亮「保存」按钮
  function updateSaveState() {
    if (!saveBtn) return;
    var dirty = (draft.mode !== saved.mode) ||
                (draft.monet !== saved.monet) ||
                (draft.monetStrength !== saved.monetStrength) ||
                (Math.abs(draft.alpha - saved.alpha) > 0.0001) ||
                (Math.abs(draft.round - saved.round) > 0.0001);

    saveBtn.classList.toggle('dirty', dirty);
    saveBtn.classList.remove('saved');
  }

  function flashSaved() {
    if (!saveBtn) return;
    saveBtn.classList.remove('dirty');
    saveBtn.classList.add('saved');
    saveBtn.textContent = '已保存 ✓';
    setTimeout(function () {
      saveBtn.classList.remove('saved');
      saveBtn.textContent = '保存并应用';
    }, 1200);
  }

  // 读取已保存配置，填充草稿与界面（含旧版 enabled 迁移）
  function load() {
    try {
      chrome.storage.sync.get(
        ['mode', 'enabled', 'alpha', 'round', 'monet', 'monetStrength'], function (data) {
        var mode = data.mode;
        if (!mode) {
          mode = (typeof data.enabled === 'boolean')
            ? (data.enabled ? 'acrylic' : 'none')
            : DEFAULT_MODE;
        }
        saved.mode = sanitizeMode(mode);
        saved.alpha = clamp(data.alpha);
        saved.round = clampRound(data.round);
        saved.monet = data.monet === true;
        saved.monetStrength = sanitizeStrength(data.monetStrength);
        draft.mode = saved.mode;
        draft.alpha = saved.alpha;
        draft.round = saved.round;
        draft.monet = saved.monet;
        draft.monetStrength = saved.monetStrength;
        syncUI();
        updateSaveState();
      });
    } catch (e) {
      syncUI();
      updateSaveState();
    }
  }

  // 保存并应用：一次性写入 storage（content script 监听 onChanged 自动应用）
  function save() {
    try {
      chrome.storage.sync.set({
        mode: draft.mode,
        alpha: draft.alpha,
        round: draft.round,
        monet: draft.monet,
        monetStrength: draft.monetStrength
      }, function () {
        if (chrome.runtime.lastError) {
          if (saveBtn) {
            saveBtn.classList.remove('dirty');
            saveBtn.classList.add('save-error');
            saveBtn.textContent = '保存失败，请重试';
            setTimeout(function () {
              saveBtn.classList.remove('save-error');
              saveBtn.textContent = '保存并应用';
              updateSaveState();
            }, 1600);
          }
          return;
        }
        saved.mode = draft.mode;
        saved.alpha = draft.alpha;
        saved.round = draft.round;
        saved.monet = draft.monet;
        saved.monetStrength = draft.monetStrength;
        flashSaved();
      });
    } catch (e) { /* 忽略 */ }
  }

  // ===== 主题四选一：只改草稿，不写 storage =====
  if (modeGroup) {
    modeGroup.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.bg-fit') : null;
      if (!btn) return;
      draft.mode = sanitizeMode(btn.getAttribute('data-mode'));
      syncUI();
      updateSaveState();
      if (draft.mode === 'material' && draft.monet) loadMonetPreview();
    });
  }

  // ===== 取色强度：只改草稿 =====
  if (strengthGroup) {
    strengthGroup.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.bg-fit') : null;
      if (!btn) return;
      draft.monetStrength = sanitizeStrength(btn.getAttribute('data-strength'));
      syncUI();
      updateSaveState();
    });
  }

  // ===== 莫奈取色开关：只改草稿 =====
  if (monetEl) {
    monetEl.addEventListener('change', function () {
      draft.monet = monetEl.checked;
      monetEl.setAttribute('aria-checked', draft.monet ? 'true' : 'false');
      syncUI();
      updateSaveState();
      if (draft.monet) loadMonetPreview();
      else renderMonetPreview();
    });
  }

  function round2(v) {
    return Math.round(clamp(v) * 100) / 100;
  }

  // ===== 透明度滑块：只改草稿与数字，不写 storage =====
  if (alpha && alphaValue) {
    alpha.addEventListener('input', function () {
      draft.alpha = clamp(alpha.value);
      alphaValue.value = draft.alpha.toFixed(2);
      updateSaveState();
    });
    alphaValue.addEventListener('input', function () {
      var raw = parseFloat(alphaValue.value);
      if (isNaN(raw)) return;
      draft.alpha = clamp(raw);
      updateSaveState();
    });
    alphaValue.addEventListener('change', function () {
      var v = round2(alphaValue.value);
      draft.alpha = v;
      alpha.value = v;
      alphaValue.value = v.toFixed(2);
      updateSaveState();
    });
  }

  // ===== 圆角滑块：input 只改草稿，change 才规整回写 =====
  if (roundEl && roundValue) {
    roundEl.addEventListener('input', function () {
      draft.round = clampRound(roundEl.value);
      roundValue.value = draft.round.toFixed(2);
      updateSaveState();
    });
    roundValue.addEventListener('input', function () {
      var raw = parseFloat(roundValue.value);
      if (isNaN(raw)) return;
      draft.round = clampRound(raw);
      updateSaveState();
    });
    roundValue.addEventListener('change', function () {
      var v = Math.round(clampRound(roundValue.value) * 100) / 100;
      draft.round = v;
      roundEl.value = v;
      roundValue.value = v.toFixed(2);
      updateSaveState();
    });
  }

  if (saveBtn) saveBtn.addEventListener('click', save);

  /* content script 取完色会写 storage.local，popup 打开期间实时刷新预览 */
  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local') return;
      if (!changes.monetStatus && !changes.monetSource && !changes.monetTheme && !changes.monetPreview) return;
      if (changes.monetStatus) monetData.status = changes.monetStatus.newValue || '';
      if (changes.monetSource) monetData.source = changes.monetSource.newValue || '';
      if (changes.monetTheme) monetData.theme = changes.monetTheme.newValue === 'dark' ? 'dark' : 'light';
      if (changes.monetPreview) monetData.preview = changes.monetPreview.newValue || null;
      renderMonetPreview();
    });
  } catch (e) { /* 忽略 */ }

  load();
  loadMonetPreview();
})();
