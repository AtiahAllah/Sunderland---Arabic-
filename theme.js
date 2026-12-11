(function () {
  const root = document.documentElement;

  // Sunderland Arabic now uses a permanent dark theme: no light/dark switch.
  root.classList.add('dark-theme');

  const style = document.createElement('style');
  style.textContent = `
    :root {
      color-scheme: dark;
      --paper: #000;
      --soft: #101010;
      --text: #f1f1f1;
      --muted: #a5a5a5;
      --line: #292929;
      --black: #fff;
    }
    html, body {
      background: #000 !important;
      color: #f1f1f1 !important;
      color-scheme: dark;
    }
    body, main, main.container, .container, .all-news-page {
      background-color: #000 !important;
      color: #f1f1f1 !important;
    }
    header, .site-top, .site-header, .history-header, .top-inner,
    .history-header-inner, nav, .main-nav, footer, .site-footer {
      background-color: #090909 !important;
      color: #f1f1f1 !important;
      border-color: #292929 !important;
    }
    section, article, .news-card, .fact, .honour, .name, .ground,
    .news-tools, .player-hero, .detail-card, .stat-card, .table-wrap,
    .match-card, .fixture-card, .result-card, .standings-panel,
    .availability-summary, .about, #about, .feature-hub,
    #featuredNews > *, .featured-news, .news-featured,
    #squadGrid > *, #matchCard > *, #recentResults > *,
    #upcomingFixtures > *, .card, .panel, .content-card {
      background-color: #111 !important;
      color: #f1f1f1 !important;
      border-color: #292929 !important;
    }
    .hero, .hero-section, .identity-strip {
      background-color: #0b0b0b !important;
      color: #f1f1f1 !important;
      border-color: #292929 !important;
    }
    h1, h2, h3, h4, p, li, label, span, strong, td, th, small {
      color: inherit;
    }
    a { color: #ff8295; }
    .brand, .brand span, .logo, .site-logo { color: #f1f1f1; }
    .brand span:last-child, .logo span, .site-logo span { color: #c8102e; }
    input, select, textarea {
      background: #080808 !important;
      color: #f1f1f1 !important;
      border-color: #393939 !important;
    }
    button:not(.back-to-top) {
      color: inherit;
    }
    #menuToggle, .menu-button, .standings-tab, .availability-filter {
      background: #111 !important;
      color: #f1f1f1 !important;
      border-color: #393939 !important;
    }
    #standings .table-wrap { background: #111 !important; border-color: #292929 !important; }
    #standings tbody tr:nth-child(even) { background: #171717 !important; }
    #standings tbody tr:hover { background: #202020 !important; }
    #standings tbody td { color: #dedede !important; border-color: #292929 !important; }
    #standings tbody tr.sunderland-row { background: #2a0b12 !important; }
    #standings tbody tr.sunderland-row td { color: #ffb5c1 !important; border-color: #4a1823 !important; }
    #squadGrid img { background: #090909 !important; }
    #newsGrid > .news-card { background: transparent !important; border-color: #292929 !important; }
    #newsGrid .news-card h3, #featuredNews .featured-news h2 { color: #f1f1f1 !important; }
    #newsGrid .news-card p, #featuredNews .featured-news p { color: #aaa !important; }
    .back-to-top {
      position: fixed; right: 18px; bottom: 18px; z-index: 100; width: 44px; height: 44px;
      display: grid; place-items: center; border: 1px solid #555; border-radius: 50%;
      background: #c8102e; color: #fff; font-size: 21px; font-weight: 800; cursor: pointer;
      box-shadow: 0 6px 20px rgba(0,0,0,.45); opacity: 0; visibility: hidden;
      transform: translateY(8px); transition: opacity .2s ease, transform .2s ease, visibility .2s;
    }
    .back-to-top.visible { opacity: 1; visibility: visible; transform: translateY(0); }
    .back-to-top:hover { background: #970b22; }
    .back-to-top:focus-visible { outline: 3px solid rgba(200,16,46,.4); outline-offset: 3px; }
    @media(max-width:600px) {
      .back-to-top { right: 12px; bottom: 12px; width: 42px; height: 42px; }
    }
  `;
  (document.head || root).appendChild(style);

  function init() {
    document.querySelectorAll('.theme-toggle').forEach(function (button) {
      button.remove();
    });

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = '#000000';

    let topButton = document.querySelector('.back-to-top');
    if (!topButton) {
      topButton = document.createElement('button');
      topButton.type = 'button';
      topButton.className = 'back-to-top';
      topButton.setAttribute('aria-label', 'العودة إلى أعلى الصفحة');
      topButton.setAttribute('title', 'العودة إلى أعلى الصفحة');
      topButton.textContent = '↑';
      topButton.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      document.body.appendChild(topButton);
    }

    const updateTopButton = function () {
      topButton.classList.toggle('visible', window.scrollY > 420);
    };
    window.addEventListener('scroll', updateTopButton, { passive: true });
    updateTopButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();