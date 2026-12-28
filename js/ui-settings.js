import { escapeHTML, formatCurrency } from './cycle.js';
import { getGasWebAppUrl } from './config.js';
import { getWidgetFeedUrl } from './firebase.js';

export const renderSettingsHTML = ({ appData, currentUser, showMoMDiff, isGasSyncing, widgetSyncedAt = '' }) => {
  const gasUrl = getGasWebAppUrl(appData);
  const widgetFeedToken = appData.v2Settings?.widgetFeedToken || '';
  const widgetFeedUrl = currentUser ? getWidgetFeedUrl(currentUser.uid, widgetFeedToken) : '';
  const reserves = appData.v2Settings?.monthlyReserves || [];

  const renderCatChips = (cats) =>
    cats
      .map(
        (cat) => `
      <div class="bg-[#F7F8FA] text-[#111827] text-sm pl-3.5 pr-1.5 py-1.5 rounded-xl flex items-center gap-1">
        <span class="font-medium">${escapeHTML(cat.name)}</span>
        <button type="button" class="open-del-cat-btn text-[#9CA3AF] hover:text-red-600 p-1" data-id="${cat.id}" aria-label="削除">
          <i data-lucide="x" class="w-3.5 h-3.5 pointer-events-none"></i>
        </button>
      </div>`
      )
      .join('');

  const reservesHTML = reserves
    .map(
      (r) => `
    <div class="py-3 border-b border-[#F1F3F5] last:border-0 flex items-center justify-between gap-3">
      <div class="min-w-0 flex-1">
        <div class="text-sm font-semibold text-[#111827]">${escapeHTML(r.name)} <span class="num text-[#0A6C3B] ml-1">${formatCurrency(r.budget)} / 月</span></div>
        <div class="text-xs text-[#6B7280] truncate mt-0.5">自動照合：${escapeHTML((r.keywords || []).join('、') || 'なし')}</div>
      </div>
      <button type="button" class="del-reserve-btn text-[#9CA3AF] hover:text-red-600 p-2 shrink-0" data-id="${escapeHTML(r.id)}" aria-label="確保枠を削除">
        <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
      </button>
    </div>`
    )
    .join('');

  return `
    <!-- 1. Auto-Classify Existing Unassigned + Vpass CSV Import -->
    <section class="card-surface p-5 space-y-4">
      <div>
        <h3 class="text-base font-bold text-[#111827]">明細の整理・CSV一括補完</h3>
        <p class="text-xs text-[#6B7280] mt-1 leading-relaxed">
          過去の分類履歴から未分類の明細を自動で振り分けたり、三井住友カードCSVから抜け漏れを補完します。
        </p>
      </div>
      <div class="grid grid-cols-1 gap-2.5">
        <button type="button" id="open-auto-classify-btn" class="w-full bg-[#EFF7F2] hover:bg-[#E2F2E8] text-[#0A6C3B] py-3.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors">
          <i data-lucide="wand-2" class="w-4 h-4"></i>
          <span>未分類の明細をまとめて自動分類する</span>
        </button>
        <button type="button" id="trigger-csv-import-btn" class="w-full bg-[#F7F8FA] hover:bg-[#ECEFF3] text-[#111827] py-3.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors">
          <i data-lucide="file-spreadsheet" class="w-4 h-4 text-[#4B5563]"></i>
          <span>三井住友カード CSVを選択して照合</span>
        </button>
      </div>
      <input type="file" id="csv-file-input" accept=".csv" class="hidden">
    </section>

    <!-- 2. GAS Automation -->
    <section class="card-surface p-5 space-y-3.5">
      <header class="flex items-center justify-between">
        <h3 class="text-base font-bold text-[#111827]">自動連携（GAS）</h3>
        <span class="inline-flex items-center gap-1.5 text-xs font-medium ${gasUrl ? 'text-[#0A6C3B]' : 'text-[#6B7280]'}">
          <span class="w-1.5 h-1.5 rounded-full ${gasUrl ? 'bg-[#0A6C3B]' : 'bg-[#9CA3AF]'}"></span>
          ${gasUrl ? '接続済' : '未設定'}
        </span>
      </header>
      <div class="space-y-3">
        <div>
          <label class="block text-xs font-medium text-[#6B7280] mb-1.5">GAS ウェブアプリ URL</label>
          <input type="url" id="gas-url-input" value="${escapeHTML(gasUrl)}" placeholder="https://script.google.com/macros/s/.../exec" class="w-full p-3.5 rounded-2xl text-sm bg-[#F7F8FA] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" />
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <button type="button" id="save-gas-url-btn" class="bg-[#111827] hover:bg-[#1F2937] text-white py-3 rounded-xl text-sm font-semibold transition-colors">URLを保存</button>
          <button type="button" id="manual-gas-sync-btn" ${isGasSyncing ? 'disabled' : ''} class="bg-[#F7F8FA] hover:bg-[#ECEFF3] text-[#111827] py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors">
            <i data-lucide="refresh-cw" class="w-4 h-4 ${isGasSyncing ? 'animate-spin' : ''}"></i>
            <span>${isGasSyncing ? '同期中...' : '今すぐ同期'}</span>
          </button>
        </div>
      </div>
    </section>

    <!-- 2.5 Pixel KWGT Direct Widget URL (Zero-Redirect Firestore JSON) -->
    <section class="card-surface p-5 space-y-3.5">
      <header class="flex items-center justify-between gap-2">
        <div>
          <h3 class="text-base font-bold text-[#111827]">Pixel ウィジェット用 URL（KWGT）</h3>
          <p class="text-xs text-[#6B7280] mt-0.5">リダイレクトなしの直接JSON${widgetSyncedAt ? `・最終送信 ${escapeHTML(widgetSyncedAt)}` : ''}</p>
        </div>
      </header>
      <div class="space-y-2.5">
        <input type="text" id="widget-feed-url-input" readonly value="${escapeHTML(widgetFeedUrl)}" placeholder="同期すると自動発行されます" class="w-full p-3 rounded-2xl text-xs font-mono bg-[#F7F8FA] text-[#374151] select-all focus:outline-none" />
        <div class="grid grid-cols-2 gap-2.5">
          <button type="button" id="copy-widget-feed-url-btn" class="bg-[#0A6C3B] hover:bg-[#07532D] text-white py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors">
            <i data-lucide="copy" class="w-4 h-4"></i>
            <span>URLをコピー</span>
          </button>
          <button type="button" id="rotate-widget-feed-url-btn" class="bg-[#F7F8FA] hover:bg-[#ECEFF3] text-[#374151] py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors">
            <i data-lucide="refresh-cw" class="w-4 h-4"></i>
            <span>URLを再発行</span>
          </button>
        </div>
        ${
          widgetFeedUrl
            ? `<a href="${escapeHTML(widgetFeedUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-xs font-medium text-[#0A6C3B] hover:underline">
                <span>ブラウザでJSONの表示を確認する</span>
                <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
              </a>`
            : ''
        }
      </div>
    </section>

    <!-- 3. Budget & Categories -->
    <section class="card-surface p-5 space-y-5">
      <div>
        <h3 class="text-base font-bold text-[#111827] mb-3">設定予算（変動費ベース）</h3>
        <div class="flex gap-2.5">
          <input type="number" id="budget-month-input" value="${escapeHTML(appData.budget.monthly)}" class="num flex-1 p-3.5 rounded-2xl text-base font-semibold bg-[#F7F8FA] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" />
          <button type="button" id="save-budget-btn" class="bg-[#111827] hover:bg-[#1F2937] text-white px-5 py-3 rounded-2xl font-semibold text-sm shrink-0">保存</button>
        </div>
      </div>

      <div class="pt-4 border-t border-[#F1F3F5] space-y-3">
        <h4 class="text-sm font-bold text-[#111827]">支出カテゴリ</h4>
        <div class="flex flex-wrap gap-2">${renderCatChips(appData.categories.filter((c) => c.type === 'variable'))}</div>
        <form class="add-category-form flex gap-2" data-type="variable">
          <input type="text" placeholder="カテゴリ名を追加" class="new-cat-name flex-1 p-3 text-sm rounded-xl bg-[#F7F8FA] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" required />
          <button type="submit" class="bg-[#111827] text-white px-4 py-3 rounded-xl text-sm font-semibold">追加</button>
        </form>
      </div>

      <div class="pt-4 border-t border-[#F1F3F5] space-y-3">
        <h4 class="text-sm font-bold text-[#111827]">収入カテゴリ</h4>
        <div class="flex flex-wrap gap-2">${renderCatChips(appData.categories.filter((c) => c.type === 'income'))}</div>
        <form class="add-category-form flex gap-2" data-type="income">
          <input type="text" placeholder="収入カテゴリ名を追加" class="new-cat-name flex-1 p-3 text-sm rounded-xl bg-[#F7F8FA] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" required />
          <button type="submit" class="bg-[#111827] text-white px-4 py-3 rounded-xl text-sm font-semibold">追加</button>
        </form>
      </div>
    </section>

    <!-- 4. Monthly Reserves (Opt-in Only) -->
    <details class="group card-surface p-5">
      <summary class="flex items-center justify-between cursor-pointer">
        <div>
          <h3 class="text-sm font-bold text-[#111827]">毎月の確保枠（オプション）</h3>
          <p class="text-xs text-[#6B7280] mt-0.5">${appData.v2Settings?.useReserves ? '残高計算に反映中' : 'オフ（残高から差し引きません）'}</p>
        </div>
        <i data-lucide="chevron-down" class="w-4 h-4 text-[#9CA3AF] transition-transform group-open:rotate-180"></i>
      </summary>
      <div class="mt-4 pt-4 border-t border-[#F1F3F5] space-y-3">
        <div class="flex items-center justify-between py-1">
          <span class="text-sm font-medium text-[#111827]">確保枠を残高から差し引く</span>
          <label class="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" id="toggle-use-reserves" class="sr-only peer" ${appData.v2Settings?.useReserves ? 'checked' : ''}>
            <div class="w-11 h-6 bg-[#E5E7EB] rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#0A6C3B]"></div>
          </label>
        </div>
        <div>${reservesHTML}</div>
        <form id="add-reserve-form" class="pt-3 border-t border-[#F1F3F5] space-y-2.5">
          <div class="text-xs font-medium text-[#6B7280]">確保枠を追加</div>
          <div class="grid grid-cols-2 gap-2.5">
            <input type="text" id="new-reserve-name" placeholder="項目名（例：水道代）" class="p-3 text-sm rounded-xl bg-[#F7F8FA]" required />
            <input type="number" id="new-reserve-budget" placeholder="月額目安" class="num p-3 text-sm font-semibold rounded-xl bg-[#F7F8FA]" required />
          </div>
          <input type="text" id="new-reserve-keywords" placeholder="自動照合ワード（例：水道、上下水道）" class="w-full p-3 text-sm rounded-xl bg-[#F7F8FA]" />
          <button type="submit" class="w-full bg-[#111827] text-white py-3 rounded-xl text-sm font-semibold">確保枠を追加</button>
        </form>
      </div>
    </details>

    <!-- 5. Account & Display -->
    <section class="card-surface p-5 space-y-3.5">
      <h3 class="text-base font-bold text-[#111827]">アカウント・表示</h3>
      <div class="flex items-center justify-between text-sm bg-[#F7F8FA] px-4 py-3 rounded-xl">
        <span class="font-medium text-[#111827] truncate">${escapeHTML(currentUser?.email || '')}</span>
        <span class="text-xs font-medium text-[#0A6C3B] shrink-0 ml-2">本人限定</span>
      </div>
      <div class="flex items-center justify-between py-2">
        <span class="text-sm font-medium text-[#111827]">明細の前月比を表示</span>
        <label class="relative inline-flex items-center cursor-pointer">
          <input type="checkbox" id="toggle-mom-diff" class="sr-only peer" ${showMoMDiff ? 'checked' : ''}>
          <div class="w-11 h-6 bg-[#E5E7EB] rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#0A6C3B]"></div>
        </label>
      </div>
      <button type="button" id="logout-btn" class="w-full bg-[#F7F8FA] hover:bg-[#ECEFF3] text-[#4B5563] py-3 rounded-xl text-sm font-semibold transition-colors">
        ログアウト
      </button>
    </section>
  `;
};
