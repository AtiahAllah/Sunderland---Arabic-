(function () {
  const key = 'sunderlandArabicTheme';
  let saved = 'light';
  try { saved = localStorage.getItem(key) || 'light'; } catch (_) {}
  const root = document.documentElement;
  const style = document.createElement('style');
  style.textContent = `
    html.dark-theme, html.dark-theme body { color-scheme:dark; background:#17191f!important; color:#eeeeef!important; }
    html.dark-theme body, html.dark-theme main, html.dark-theme .container,
    html.dark-theme .all-news-page { background-color:#17191f!important; color:#eeeeef!important; }
    html.dark-theme header, html.dark-theme .site-top, html.dark-theme .site-header,
    html.dark-theme .history-header, html.dark-theme .top-inner, html.dark-theme .history-header-inner,
    html.dark-theme nav, html.dark-theme .main-nav, html.dark-theme footer,
    html.dark-theme .site-footer { background-color:#1d2027!important; color:#eeeeef!important; border-color:#343943!important; }
    html.dark-theme section, html.dark-theme article, html.dark-theme .news-card,
    html.dark-theme .fact, html.dark-theme .honour, html.dark-theme .name,
    html.dark-theme .ground, html.dark-theme .news-tools, html.dark-theme .player-hero,
    html.dark-theme .detail-card, html.dark-theme .stat-card, html.dark-theme .table-wrap {
      background-color:#22252d!important; color:#eeeeef!important; border-color:#383c46!important;
    }
    html.dark-theme h1, html.dark-theme h2, html.dark-theme h3, html.dark-theme p,
    html.dark-theme li, html.dark-theme label, html.dark-theme span { color:inherit; }
    html.dark-theme a { color:#ff8295; }
    html.dark-theme input, html.dark-theme select, html.dark-theme textarea {
      background:#17191f!important; color:#eeeeef!important; border-color:#454a56!important;
    }
    .theme-toggle { position:relative; z-index:20; flex:0 0 auto; min-height:40px; padding:8px 13px;
      border:1px solid #dedee2; border-radius:8px; background:#fff; color:#242424;
      font:inherit; font-size:12px; font-weight:700; cursor:pointer; }
    html.dark-theme .theme-toggle { background:#292d36!important; color:#fff!important; border-color:#4a5060!important; }
    @media(max-width:600px){ .theme-toggle{font-size:11px;padding:7px 9px;min-height:36px} }
  `;
  (document.head || root).appendChild(style);
  function apply(theme) {
    const dark = theme === 'dark';
    root.classList.toggle('dark-theme', dark);
    const btn = document.querySelector('.theme-toggle');
    if (btn) {
      btn.textContent = dark ? '☀️ الوضع الفاتح' : '🌙 الوضع الليلي';
      btn.setAttribute('aria-pressed', String(dark));
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#17191f' : '#ffffff';
  }
  function init() {
    let button = document.querySelector('.theme-toggle');
    if (!button) {
      const header = document.querySelector('.top-inner, .site-header .container, .history-header-inner, .header, .brand');
      if (header) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'theme-toggle';
        button.addEventListener('click', function () {
          const next = root.classList.contains('dark-theme') ? 'light' : 'dark';
          try { localStorage.setItem(key, next); } catch (_) {}
          apply(next);
        });
        header.appendChild(button);
      }
    }
    apply(saved);
  }
  apply(saved);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once:true });
  else init();
})();