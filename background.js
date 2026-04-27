const NOTION_API_BASE = 'https://api.notion.com/v1';
const NOTION_VERSION = '2022-06-28';
const POST_DELAY_MS = 350;
const RETRY_DELAY_MS = 1000;
const STORAGE_KEYS = { apiKey: 'notionApiKey', dbId: 'notionDbId' };

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildNotionPage(dbId, store) {
  const properties = {
    '店舗名': { title: [{ text: { content: store.name } }] },
  };

  if (store.genre) {
    properties['ジャンル'] = { rich_text: [{ text: { content: store.genre } }] };
  }
  if (store.dinnerBudget) {
    properties['予算（夜）'] = { rich_text: [{ text: { content: store.dinnerBudget } }] };
  }
  if (store.lunchBudget) {
    properties['予算（昼）'] = { rich_text: [{ text: { content: store.lunchBudget } }] };
  }
  if (store.station) {
    properties['最寄駅'] = { rich_text: [{ text: { content: store.station } }] };
  }
  if (store.url) {
    properties['食べログURL'] = { url: store.url };
  }

  return {
    parent: { database_id: dbId },
    properties,
  };
}

async function postToNotion(apiKey, body) {
  const res = await fetch(`${NOTION_API_BASE}/pages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (res.status === 429) {
    // 1回だけリトライ
    await sleep(RETRY_DELAY_MS);
    const retry = await fetch(`${NOTION_API_BASE}/pages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Notion-Version': NOTION_VERSION,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    return retry;
  }

  return res;
}

function sendToPopup(message) {
  chrome.runtime.sendMessage(message).catch(() => {
    // popup が閉じている場合は無視
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'START_TRANSFER') return;

  (async () => {
    const tabId = message.tabId;

    // ストレージから設定取得
    const storage = await chrome.storage.sync.get([STORAGE_KEYS.apiKey, STORAGE_KEYS.dbId]);
    const apiKey = storage[STORAGE_KEYS.apiKey];
    const dbId = storage[STORAGE_KEYS.dbId];

    if (!apiKey) {
      sendToPopup({ type: 'ERROR', message: 'Notion API key が設定されていません。popup の設定タブから入力してください。' });
      return;
    }
    if (!dbId) {
      sendToPopup({ type: 'ERROR', message: 'Database ID が設定されていません。popup の設定タブから入力してください。' });
      return;
    }

    // content.js を inject して店舗情報を取得
    let result;
    try {
      const [injectionResult] = await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content.js'],
      });
      result = injectionResult.result;
    } catch (e) {
      sendToPopup({ type: 'ERROR', message: '通信に失敗しました。インターネット接続を確認してください。' });
      return;
    }

    if (!result || result.error === 'NO_CARDS' || !result.stores || result.stores.length === 0) {
      sendToPopup({ type: 'ERROR', message: 'このページから店舗情報を抽出できませんでした。食べログの検索結果ページで実行してください。' });
      return;
    }

    const stores = result.stores;
    const total = stores.length;
    let success = 0;
    let failed = 0;

    for (let i = 0; i < stores.length; i++) {
      const store = stores[i];

      sendToPopup({ type: 'PROGRESS', done: i, total, success, failed });

      const body = buildNotionPage(dbId, store);

      try {
        const res = await postToNotion(apiKey, body);

        if (res.ok) {
          success++;
        } else if (res.status === 403) {
          sendToPopup({ type: 'ERROR', message: '指定されたDatabaseに拡張機能のIntegrationが接続されていません。Notion の DB ページ右上「…」→「Connections」から追加してください。' });
          return;
        } else if (res.status === 429) {
          sendToPopup({ type: 'ERROR', message: 'Notion API の制限に達しました。1分ほど待って再実行してください。' });
          return;
        } else {
          failed++;
        }
      } catch {
        sendToPopup({ type: 'ERROR', message: '通信に失敗しました。インターネット接続を確認してください。' });
        return;
      }

      if (i < stores.length - 1) {
        await sleep(POST_DELAY_MS);
      }
    }

    sendToPopup({ type: 'DONE', success, failed, total });
  })();

  sendResponse({ ok: true });
  return true;
});
