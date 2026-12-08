
const data = window.SITE_DATA || {};

// حماية النصوص
function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

// الأخبار العربية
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

    function newsCard(item, isFeatured = false) {
      const title = item.titleAr || item.title;
      const summary = item.summaryAr || item.summary || '';
      const date = item.publishedAt || item.date || '';

      return `
        <article class="${isFeatured ? 'featured-news' : 'news-card'}">
          <span class="${isFeatured ? 'eyebrow' : 'tag'}">
            ${escapeHTML(item.category || 'أخبار سندرلاند')}
          </span>

          ${isFeatured ? '<h2>' : '<h3>'}
            ${escapeHTML(title)}
          ${isFeatured ? '</h2>' : '</h3>'}

          <p>${escapeHTML(summary)}</p>

          <small>${escapeHTML(date)}</small>

          <a href="${escapeHTML(item.url || '#')}"
             target="_blank"
             rel="noopener">
            اقرأ الخبر الأصلي
          </a>
        </article>
      `;
    }

    if (featured) {
      featured.innerHTML = newsCard(news[0], true);
    }

    if (newsGrid) {
      newsGrid.innerHTML = news
        .slice(1)
        .map(item => newsCard(item))
        .join('');
    }

  } catch (error) {
    console.error('News:', error);
    if (featured) {
      featured.textContent = 'تعذر تحميل الأخبار حالياً';
    }
  }
}

// المباراة
const match = data.match || {};
const matchCard = document.getElementById('matchCard');

if (matchCard) {
  matchCard.innerHTML = `
    <div class="match-info">
      <span>${escapeHTML(match.competition)}</span>
      <h3>
        ${escapeHTML(match.home)}
        <b>VS</b>
        ${escapeHTML(match.away)}
      </h3>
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

// جدول الترتيب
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

// الترتيب المباشر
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

if (year) {
  year.textContent = new Date().getFullYear();
}

// تشغيل التحديثات
loadNews();
loadLiveTable();
