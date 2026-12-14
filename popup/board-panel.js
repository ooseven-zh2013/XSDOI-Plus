// 美化面板逻辑
// 玻璃（off / none / acrylic / liquid）+ Material 开关 + 莫奈开关/强度 + 圆角，
// 各选项独立保存、可叠加；玻璃关 + Material 关时仍可只调圆角。
// BA 风格（ba）是独占开关：开启后上面四项全部停用且不参与生成，关闭后恢复原设置。
(function () {
  'use strict';

  var DEFAULT_GLASS = 'off';
  var DEFAULT_ALPHA = 0.55;
  var DEFAULT_ROUND = 0.5;
  var DEFAULT_STRENGTH = 'standard';
  var GLASSES = ['off', 'none', 'acrylic', 'liquid'];
  var STRENGTHS = ['soft', 'standard', 'strong'];

  var GLASS_TIPS = {
    off: '关：不套玻璃，只保留圆角 / Material / 莫奈等其他选项。',
    none: '仅透明：卡片半透明透出背景，不做模糊。',
    acrylic: '亚克力：半透明 + 背景模糊，经典毛玻璃质感。',
    liquid: '液态玻璃：背景保持清晰、不模糊，边缘高光 + 真实折射。'
  };

  var saved = {
    glass: DEFAULT_GLASS, material: false, monet: false,
    monetStrength: DEFAULT_STRENGTH, alpha: DEFAULT_ALPHA, round: DEFAULT_ROUND, ba: false
  };
  var draft = {
    glass: DEFAULT_GLASS, material: false, monet: false,
    monetStrength: DEFAULT_STRENGTH, alpha: DEFAULT_ALPHA, round: DEFAULT_ROUND, ba: false
  };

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
  function sanitizeGlass(v) {
    if (v === 'material') return 'off';
    return GLASSES.indexOf(v) >= 0 ? v : DEFAULT_GLASS;
  }
  function sanitizeStrength(v) {
    return STRENGTHS.indexOf(v) >= 0 ? v : DEFAULT_STRENGTH;
  }

  var baEl = document.getElementById('board-ba');
  var glassGroup = document.getElementById('board-glass');
  var glassTip = document.getElementById('board-glass-tip');
  var materialEl = document.getElementById('board-material');
  var monetCard = document.getElementById('board-monet-card');
  var monetEl = document.getElementById('board-monet');
  var strengthRow = document.getElementById('board-monet-strength-row');
  var strengthGroup = document.getElementById('board-monet-strength');
  var monetPreview = document.getElementById('board-monet-preview');
  var monetStatusEl = document.getElementById('board-monet-status');
  var monetSwatches = document.getElementById('board-monet-swatches');
  var alphaCard = document.getElementById('board-alpha-card');
  var alpha = document.getElementById('board-alpha');
  var alphaValue = document.getElementById('board-alpha-value');
  var roundEl = document.getElementById('board-round');
  var roundValue = document.getElementById('board-round-value');
  var lockCards = ['board-glass-card', 'board-material-card', 'board-monet-card', 'board-alpha-card', 'board-round-card']
    .map(function (id) { return document.getElementById(id); })
    .filter(Boolean);
  var saveBtn = document.getElementById('board-save');

  /* 莫奈取色结果：content script 取完色写到 storage.local，popup 只负责展示 */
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
    var consumer = draft.material || draft.glass !== 'off';
    var show = draft.monet && consumer;
    if (monetCard) monetCard.hidden = !consumer;
    if (monetPreview) monetPreview.hidden = !show;
    if (strengthRow) strengthRow.hidden = !show;
    if (!show) return;
    if (monetStatusEl) monetStatusEl.textContent = monetStatusText();
    if (!monetSwatches) return;
    var p = monetData.preview;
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

  /* BA 风格独占：开启后其余美化卡片整体失效（视觉 + 鼠标 + 键盘焦点） */
  function syncExclusive() {
    var locked = draft.ba === true;
    for (var i = 0; i < lockCards.length; i++) {
      lockCards[i].classList.toggle('is-locked', locked);
      try { lockCards[i].inert = locked; } catch (e) { /* 忽略 */ }
    }
  }

  function syncUI() {
    if (baEl) {
      baEl.checked = draft.ba === true;
      baEl.setAttribute('aria-checked', draft.ba ? 'true' : 'false');
    }
    syncExclusive();
    if (glassGroup) {
      var btns = glassGroup.querySelectorAll('.bg-fit');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('active', btns[i].getAttribute('data-glass') === draft.glass);
      }
    }
    if (glassTip) glassTip.textContent = GLASS_TIPS[draft.glass] || '';
    if (materialEl) {
      materialEl.checked = draft.material;
      materialEl.setAttribute('aria-checked', draft.material ? 'true' : 'false');
    }
    if (monetEl) {
      monetEl.checked = draft.monet;
      monetEl.setAttribute('aria-checked', draft.monet ? 'true' : 'false');
    }
    if (strengthGroup) {
      var sBtns = strengthGroup.querySelectorAll('.bg-fit');
      for (var j = 0; j < sBtns.length; j++) {
        sBtns[j].classList.toggle('active', sBtns[j].getAttribute('data-strength') === draft.monetStrength);
      }
    }
    if (alphaCard) alphaCard.hidden = draft.glass === 'off';
    if (alpha) alpha.disabled = draft.glass === 'off';
    if (alphaValue) alphaValue.disabled = draft.glass === 'off';
    if (alpha) alpha.value = draft.alpha;
    if (alphaValue) alphaValue.value = draft.alpha.toFixed(2);
    if (roundEl) roundEl.value = draft.round;
    if (roundValue) roundValue.value = draft.round.toFixed(2);
    renderMonetPreview();
    if (typeof window.__xsdoiRefreshSliders === 'function') window.__xsdoiRefreshSliders();
  }

  function updateSaveState() {
    if (!saveBtn) return;
    var dirty = (draft.ba !== saved.ba) ||
                (draft.glass !== saved.glass) ||
                (draft.material !== saved.material) ||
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

  function load() {
    try {
      chrome.storage.sync.get(
        ['glass', 'material', 'monet', 'monetStrength', 'alpha', 'round', 'ba', 'mode', 'enabled'],
        function (data) {
          var glass = data.glass;
          var material = data.material === true;
          if (!glass) {
            // 旧配置迁移：mode / enabled → glass + material
            if (data.mode === 'material') { glass = 'off'; material = true; }
            else if (data.mode) glass = data.mode;
            else if (typeof data.enabled === 'boolean') glass = data.enabled ? 'acrylic' : 'off';
            else glass = DEFAULT_GLASS;
          }
          if (glass === 'material') { glass = 'off'; material = true; }
          saved.glass = sanitizeGlass(glass);
          saved.material = material;
          saved.monet = data.monet === true;
          saved.monetStrength = sanitizeStrength(data.monetStrength);
          saved.alpha = clamp(data.alpha);
          saved.round = clampRound(data.round);
          saved.ba = data.ba === true;
          draft.ba = saved.ba;
          draft.glass = saved.glass;
          draft.material = saved.material;
          draft.monet = saved.monet;
          draft.monetStrength = saved.monetStrength;
          draft.alpha = saved.alpha;
          draft.round = saved.round;
          syncUI();
          updateSaveState();
        }
      );
    } catch (e) {
      syncUI();
      updateSaveState();
    }
  }

  function save() {
    try {
      chrome.storage.sync.set({
        glass: draft.glass,
        material: draft.material,
        monet: draft.monet,
        monetStrength: draft.monetStrength,
        alpha: draft.alpha,
        round: draft.round,
        ba: draft.ba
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
        saved.glass = draft.glass;
        saved.material = draft.material;
        saved.monet = draft.monet;
        saved.monetStrength = draft.monetStrength;
        saved.alpha = draft.alpha;
        saved.round = draft.round;
        saved.ba = draft.ba;
        flashSaved();
      });
    } catch (e) { /* 忽略 */ }
  }

  // ===== BA 风格：独占开关，只改草稿 =====
  if (baEl) {
    baEl.addEventListener('change', function () {
      draft.ba = baEl.checked;
      syncUI();
      updateSaveState();
    });
  }

  // ===== 玻璃档位：只改草稿 =====
  if (glassGroup) {
    glassGroup.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.bg-fit') : null;
      if (!btn) return;
      draft.glass = sanitizeGlass(btn.getAttribute('data-glass'));
      syncUI();
      updateSaveState();
      if (draft.monet) loadMonetPreview();
    });
  }

  // ===== Material 开关：只改草稿 =====
  if (materialEl) {
    materialEl.addEventListener('change', function () {
      draft.material = materialEl.checked;
      materialEl.setAttribute('aria-checked', draft.material ? 'true' : 'false');
      syncUI();
      updateSaveState();
      if (draft.monet) loadMonetPreview();
    });
  }

  // ===== 莫奈开关：只改草稿 =====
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

  function round2(v) {
    return Math.round(clamp(v) * 100) / 100;
  }

  // ===== 玻璃透明度：只改草稿 =====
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

  // ===== 圆角：input 只改草稿，change 才规整回写 =====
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

  /* content 取完色会写 storage.local，popup 打开期间实时刷新预览 */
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
