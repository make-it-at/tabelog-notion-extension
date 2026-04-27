// セレクタ定義（実DOMで検証済み）
const SELECTORS = {
  cardRoot: '.list-rst',
  name: '.list-rst__rst-name-target',
  nameLink: 'a.list-rst__rst-name-target',
  areaGenre: '.list-rst__area-genre',
  dinnerBudget: 'li:has(.c-rating-v3__time--dinner) .c-rating-v3__val',
  lunchBudget: 'li:has(.c-rating-v3__time--lunch) .c-rating-v3__val',
};

function normalizeBudget(text) {
  if (!text) return null;
  const t = text.trim();
  if (!t || t === '-') return null;

  // 「￥2,000～￥2,999」形式から下限値のみ取得
  const lower = t.split(/[～〜]/)[0];
  const num = parseInt(lower.replace(/[^0-9]/g, ''), 10);
  if (isNaN(num)) return null;

  if (num < 3000) return '〜3000';
  if (num < 5000) return '3000-5000';
  if (num < 10000) return '5000-10000';
  if (num < 20000) return '10000-20000';
  return '20000〜';
}

function extractGenreAndStation(areaGenreEl) {
  if (!areaGenreEl) return { genre: null, station: null };

  // 実際のDOM形式: "新宿西口駅 203m / 居酒屋、焼き鳥、牛タン"
  const text = areaGenreEl.textContent.trim();
  if (!text) return { genre: null, station: null };

  const slashIdx = text.indexOf('/');
  if (slashIdx !== -1) {
    return {
      station: text.slice(0, slashIdx).trim() || null,
      genre: text.slice(slashIdx + 1).trim() || null,
    };
  }

  return { genre: text, station: null };
}

function extractStores() {
  const cards = document.querySelectorAll(SELECTORS.cardRoot);

  if (cards.length === 0) {
    return { stores: [], error: 'NO_CARDS' };
  }

  const stores = [];

  cards.forEach((card) => {
    const nameEl = card.querySelector(SELECTORS.name);
    const nameLinkEl = card.querySelector(SELECTORS.nameLink);

    // 店舗名とURLは必須。取得できなければスキップ
    if (!nameEl || !nameLinkEl) return;

    const name = nameEl.textContent.trim();
    let url = nameLinkEl.getAttribute('href') || '';
    if (url && !url.startsWith('http')) {
      url = `https://tabelog.com${url}`;
    }
    if (!name || !url) return;

    const areaGenreEl = card.querySelector(SELECTORS.areaGenre);
    const { genre, station } = extractGenreAndStation(areaGenreEl);

    const dinnerBudgetEl = card.querySelector(SELECTORS.dinnerBudget);
    const lunchBudgetEl = card.querySelector(SELECTORS.lunchBudget);

    stores.push({
      name,
      url,
      genre,
      dinnerBudget: normalizeBudget(dinnerBudgetEl ? dinnerBudgetEl.textContent : null),
      lunchBudget: normalizeBudget(lunchBudgetEl ? lunchBudgetEl.textContent : null),
      station,
    });
  });

  return { stores, error: null };
}

// background.js からの executeScript 呼び出しで実行される
(() => {
  return extractStores();
})();
