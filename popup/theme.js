// popup/theme.js —— 让设置界面跟随已保存的「主题」
// 仅 Material 主题换肤；液态玻璃 / 仅透明在 popup 里会看不清，保持原来的深色 UI。
// 调色板来自 content 写入 storage.local 的 monetPreview.dark（完整 Material 角色表）。
(function () {
  'use strict';

  /* 官方基线紫的暗色角色（content/lib 未运行 / 还没取到色时兜底） */
  var BASE = {
    page: '#141316', surface: '#201F22', surfaceHigh: '#2B292D', surfaceHighest: '#363438',
    outline: '#49454E', outlineStrong: '#938F99',
    primary: '#CFBCFF', primaryFill: '#735CB1', onPrimary: '#381E72',
    primaryContainer: '#4F378A', onPrimaryContainer: '#E9DDFF',
    secondaryContainer: '#4A4458', onSecondaryContainer: '#E8DEF8',
    onSurface: '#E6E1E6', onSurfaceVariant: '#CAC4CF'
  };

  var VARS = [
    '--bg', '--bg-nav', '--surface', '--surface-2', '--surface-sunken', '--surface-hover',
    '--border-1', '--border-2', '--border-3',
    '--text-1', '--text-2', '--text-3', '--text-seg',
    '--accent', '--accent-hover', '--accent-soft', '--accent-ring', '--on-accent',
    '--track', '--switch-thumb'
  ];

  function rgba(hex, a) {
    if (typeof hex !== 'string') return 'rgba(0, 0, 0, ' + a + ')';
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length < 6) return 'rgba(0, 0, 0, ' + a + ')';
    var n = parseInt(h.slice(0, 6), 16);
    return 'rgba(' + ((n >> 16) & 255) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ', ' + a + ')';
  }

  function apply(dark) {
    var pal = {};
    for (var k in BASE) {
      pal[k] = (dark && typeof dark[k] === 'string') ? dark[k] : BASE[k];
    }
    var s = document.documentElement.style;
    /* 层级：nav 最深（page）→ 页面/底栏（surface）→ 卡片（surfaceHigh）→ 控件（surfaceHighest） */
    s.setProperty('--bg', pal.surface);
    s.setProperty('--bg-nav', pal.page);
    s.setProperty('--surface', pal.surfaceHigh);
    s.setProperty('--surface-2', pal.surfaceHighest);
    s.setProperty('--surface-sunken', pal.page);
    s.setProperty('--surface-hover', pal.surfaceHighest);
    s.setProperty('--border-1', rgba(pal.outline, 0.55));
    s.setProperty('--border-2', rgba(pal.outline, 0.8));
    s.setProperty('--border-3', pal.outlineStrong);
    s.setProperty('--text-1', pal.onSurface);
    s.setProperty('--text-2', pal.onSurfaceVariant);
    s.setProperty('--text-3', pal.onSurfaceVariant);
    s.setProperty('--text-seg', pal.onSurfaceVariant);
    s.setProperty('--accent', pal.primary);
    s.setProperty('--accent-hover', pal.primary);
    s.setProperty('--accent-soft', rgba(pal.primary, 0.14));
    s.setProperty('--accent-ring', rgba(pal.primary, 0.18));
    s.setProperty('--on-accent', pal.onPrimary);
    s.setProperty('--track', pal.outlineStrong);
    s.setProperty('--switch-thumb', pal.onPrimary);
  }

  function reset() {
    var s = document.documentElement.style;
    for (var i = 0; i < VARS.length; i++) s.removeProperty(VARS[i]);
  }

  function refresh() {
    try {
      chrome.storage.sync.get(['material', 'monet', 'ba'], function (cfg) {
        /* BA 风格独占：popup 不跟随 Material 紫，保持本身的深色 UI */
        if (chrome.runtime.lastError || !cfg || cfg.ba === true ||
            (cfg.material !== true && cfg.monet !== true)) {
          reset();
          return;
        }
        chrome.storage.local.get(['monetPreview'], function (local) {
          var p = local && local.monetPreview;
          apply(p && p.dark ? p.dark : null);
        });
      });
    } catch (e) { reset(); }
  }

  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === 'sync' && (changes.material || changes.monet || changes.monetStrength || changes.ba)) {
        return refresh();
      }
      if (area === 'local' && changes.monetPreview) return refresh();
    });
  } catch (e) { /* 忽略 */ }

  refresh();
})();
