
const data = window.SITE_DATA || {};

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}


// الأخبار من ملف التحديث التلقائي
async function loadNews() {
  const featured = document.getElementById('featuredNews');
  const newsGrid = document.getElementById('newsGrid');

  try {
    const response = await fetch('news.json?v=' + Date.now());
    if (!response.ok) throw new Error('تعذر تحميل الأخبار');

    const news = await response.json();
    if (!Array.isArray(news) || !news.length) {
      throw new Error('لا توجد أخبار');
    }

    function newsCard(item, featured = false) {
      const title = item.titleAr || item.title;
      const summary = item.summaryAr || item.summary || '';
      return `
        <article class="${featured ? 'featured-news' : 'news-card'}">
          <span class="${featured ? 'eyebrow' : 'tag'}">
            ${escapeHTML(item.category || 'أخبار سندرلاند')}
          </span>
          ${featured ? '<h2>' : '<h3>'}${escapeHTML(title)}${featured ? '</h2>' : '</h3>'}
          <p>${escapeHTML(summary)}</p>
          <small>${escapeHTML(item.date || '')}</small>
          <a href="${escapeHTML(item.url || '#')}" target="_blank" rel="noopener">
            اذهب للخبر الأصلي
          </a>
        </article>
      `;
    }

    if (featured) featured.innerHTML = newsCard(news[0], true);
    if (newsGrid) {
      newsGrid.innerHTML = news.slice(1).map(item => newsCard(item)).join('');
    }
  } catch (error) {
    console.error('News:', error);
    if (featured) featured.textContent = 'تعذر تحميل الأخبار حالياً';
  }
}

loadNews();

// المباراة
const match = data.match || {};
const matchCard = document.getElementById('matchCard');

if (matchCard) {
  matchCard.innerHTML = `
    <div class="match-info">
      <span>${escapeHTML(match.competition)}</span>
      <h3>${escapeHTML(match.home)} <b>VS</b> ${escapeHTML(match.away)}</h3>
      <p>${escapeHTML(match.status)}</p>
    </div>
  `;
}

// الفريق
const squadGrid = document.getElementById('squadGrid');

if (squadGrid) {
  squadGrid.innerHTML = (data.squad || []).map(player => `
    <div class="squad-card">
      <strong>${escapeHTML(player.number)}</strong>
      <h3>${escapeHTML(player.name)}</h3>
      <p>${escapeHTML(player.role)}</p>
    </div>
  `).join('');
}

// ترتيب الدوري التجريبي مؤقتاً
function renderTable(rows) {
  const body = document.getElementById('tableBody');
  if (!body) return;

  body.innerHTML = rows.map(team => `
    <tr class="${team.sunderland ? 'sunderland-row' : ''}">
      <td>${escapeHTML(team.pos)}</td>
      <td class="team-cell">
        <img class="club-crest"
          src="${escapeHTML(team.crest || '')}"
          alt=""
          loading="lazy"
          onerror="this.style.display='none'">
        <span>${escapeHTML(team.team)}</span>
      </td>
      <td>${escapeHTML(team.played)}</td>
      <td>${escapeHTML(team.gd)}</td>
      <td>${escapeHTML(team.pts)}</td>
    </tr>
  `).join('');
}

renderTable(data.table || []);

// جلب الترتيب المباشر
async function loadLiveTable() {
  try {
    const response = await fetch('live-data.json?v=' + Date.now());

    if (!response.ok) throw new Error('تعذر تحميل البيانات');

    const liveData = await response.json();

    if (!liveData.table || !liveData.table.length) {
      throw new Error('جدول الترتيب فارغ');
    }

    renderTable(liveData.table);

    const tableSection = document.getElementById('table');

    if (tableSection) {
      const tag = tableSection.querySelector('.small-tag');
      if (tag) tag.textContent = 'ترتيب محدث تلقائيًا';

      const note = tableSection.querySelector('.match-note');
      if (note) {
        note.textContent = 'آخر تحديث: ' +
          new Date(liveData.updatedAt).toLocaleString('ar-SA');
      }
    }

  } catch (error) {
    console.error('Live standings:', error);
  }
}

// جلب الأخبار تلقائياً
async function loadLiveNews() {
  try {
    const response = await fetch('news.json?v=' + Date.now());

    if (!response.ok) throw new Error('تعذر تحميل الأخبار');

    const news = await response.json();

    const featured = document.getElementById('featuredNews');
    const newsGrid = document.getElementById('newsGrid');

    if (!news.length) return;

    const first = news[0];

    if (featured) {
      featured.innerHTML = `
        <span class="eyebrow">${escapeHTML(first.source || 'أخبار سندرلاند')}</span>
        <h2>${escapeHTML(first.title)}</h2>
        <p>${escapeHTML(first.summary)}</p>
        <small>${escapeHTML(first.publishedAt || '')}</small>
        <a href="${escapeHTML(first.url)}" target="_blank" rel="noopener">اقرأ الخبر الأصلي</a>
      `;
    }

    if (newsGrid) {
      newsGrid.innerHTML = news.slice(1).map(item => `
        <article class="news-card">
          <span class="tag">${escapeHTML(item.source || 'أخبار سندرلاند')}</span>
          <h3>${escapeHTML(item.title)}</h3>
          <p>${escapeHTML(item.summary)}</p>
          <small>${escapeHTML(item.publishedAt || '')}</small>
          <a href="${escapeHTML(item.url)}" target="_blank" rel="noopener">اقرأ الخبر الأصلي</a>
        </article>
      `).join('');
    }

  } catch (error) {
    console.error('خطأ في تحميل الأخبار:', error);
  }
}

loadLiveNews();
loadLiveTable();

// قائمة الجوال
const menuToggle = document.getElementById('menuToggle');
const mainNav = document.getElementById('mainNav');

if (menuToggle && mainNav) {
  menuToggle.addEventListener('click', () => {
    const opened = mainNav.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', opened);
  });
}

// السنة الحالية
const year = document.getElementById('year');
if (year) year.textContent = new Date().getFullYear();
