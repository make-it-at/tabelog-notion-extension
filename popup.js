const STORAGE_KEYS = { apiKey: 'notionApiKey', dbId: 'notionDbId' };

const $ = (id) => document.getElementById(id);

function showStatus(el, message, type) {
  el.textContent = message;
  el.className = `status show ${type}`;
}

function hideStatus(el) {
  el.className = 'status';
}

// タブ切り替え
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    tab.classList.add('active');
    $(`panel-${tab.dataset.tab}`).classList.add('active');
  });
});

// 起動時に保存済み設定を復元
chrome.storage.sync.get([STORAGE_KEYS.apiKey, STORAGE_KEYS.dbId], (result) => {
  if (result[STORAGE_KEYS.apiKey]) $('api-key').value = result[STORAGE_KEYS.apiKey];
  if (result[STORAGE_KEYS.dbId]) $('db-id').value = result[STORAGE_KEYS.dbId];
});

// バリデーション
function validateApiKey(key) {
  return key && (key.startsWith('secret_') || key.startsWith('ntn_'));
}

function validateDbId(id) {
  const cleaned = id.replace(/-/g, '');
  return /^[0-9a-f]{32}$/i.test(cleaned);
}

function normalizeDbId(id) {
  const cleaned = id.replace(/-/g, '');
  return `${cleaned.slice(0, 8)}-${cleaned.slice(8, 12)}-${cleaned.slice(12, 16)}-${cleaned.slice(16, 20)}-${cleaned.slice(20)}`;
}

// 保存
$('btn-save').addEventListener('click', () => {
  const apiKey = $('api-key').value.trim();
  const dbId = $('db-id').value.trim();
  const statusEl = $('settings-status');

  if (!validateApiKey(apiKey)) {
    showStatus(statusEl, 'API Key は secret_ または ntn_ で始まる文字列を入力してください。', 'error');
    return;
  }
  if (!validateDbId(dbId)) {
    showStatus(statusEl, 'Database ID は32文字の英数字（UUID形式）を入力してください。', 'error');
    return;
  }

  chrome.storage.sync.set(
    { [STORAGE_KEYS.apiKey]: apiKey, [STORAGE_KEYS.dbId]: normalizeDbId(dbId) },
    () => {
      showStatus(statusEl, '✅ 設定を保存しました。', 'success');
    }
  );
});

// DB疎通テスト
$('btn-test').addEventListener('click', async () => {
  const apiKey = $('api-key').value.trim();
  const dbId = $('db-id').value.trim();
  const statusEl = $('settings-status');

  if (!validateApiKey(apiKey)) {
    showStatus(statusEl, 'Notion API key が設定されていません。popup の設定タブから入力してください。', 'error');
    return;
  }
  if (!validateDbId(dbId)) {
    showStatus(statusEl, 'Database ID が設定されていません。popup の設定タブから入力してください。', 'error');
    return;
  }

  const normalizedId = normalizeDbId(dbId);
  showStatus(statusEl, '接続テスト中...', 'info');
  $('btn-test').disabled = true;

  try {
    const res = await fetch(`https://api.notion.com/v1/databases/${normalizedId}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Notion-Version': '2022-06-28',
      },
    });

    if (res.ok) {
      showStatus(statusEl, '✅ 接続成功', 'success');
    } else if (res.status === 401) {
      showStatus(statusEl, '❌ API Key が無効です。', 'error');
    } else if (res.status === 403) {
      showStatus(statusEl, '指定されたDatabaseに拡張機能のIntegrationが接続されていません。Notion の DB ページ右上「…」→「Connections」から追加してください。', 'error');
    } else if (res.status === 404) {
      showStatus(statusEl, '❌ Database が見つかりません。ID を確認してください。', 'error');
    } else {
      showStatus(statusEl, `❌ エラー: ${res.status}`, 'error');
    }
  } catch {
    showStatus(statusEl, '通信に失敗しました。インターネット接続を確認してください。', 'error');
  } finally {
    $('btn-test').disabled = false;
  }
});

// 転記開始
$('btn-start').addEventListener('click', async () => {
  const statusEl = $('transfer-status');
  const progressBar = $('progress-bar');
  const progressFill = $('progress-fill');
  const btnStart = $('btn-start');

  hideStatus(statusEl);
  progressBar.classList.remove('show');
  btnStart.disabled = true;

  showStatus(statusEl, '準備中...', 'info');

  // バックグラウンドに転記開始を指示
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  chrome.runtime.sendMessage(
    { type: 'START_TRANSFER', tabId: tab.id },
    (response) => {
      if (chrome.runtime.lastError) {
        showStatus(statusEl, `❌ ${chrome.runtime.lastError.message}`, 'error');
        btnStart.disabled = false;
      }
    }
  );
});

// バックグラウンドからの進捗通知を受信
chrome.runtime.onMessage.addListener((message) => {
  const statusEl = $('transfer-status');
  const progressBar = $('progress-bar');
  const progressFill = $('progress-fill');
  const btnStart = $('btn-start');

  if (message.type === 'PROGRESS') {
    progressBar.classList.add('show');
    const pct = message.total > 0 ? Math.round((message.done / message.total) * 100) : 0;
    progressFill.style.width = `${pct}%`;
    showStatus(statusEl, `転記中... ${message.done} / ${message.total} 件`, 'info');
  } else if (message.type === 'DONE') {
    progressFill.style.width = '100%';
    const text = message.failed > 0
      ? `✅ ${message.success}件転記完了 / ${message.failed}件失敗`
      : `✅ ${message.success}件転記完了`;
    showStatus(statusEl, text, 'success');
    btnStart.disabled = false;
  } else if (message.type === 'ERROR') {
    showStatus(statusEl, `❌ ${message.message}`, 'error');
    btnStart.disabled = false;
  }
});
