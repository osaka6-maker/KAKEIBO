import { escapeHTML, formatCurrency } from './cycle.js';
import { getGasWebAppUrl } from './config.js';

export const renderSettingsHTML = ({ appData, currentUser, showMoMDiff, isGasSyncing }) => {
  const gasUrl = getGasWebAppUrl(appData);
  const reserves = appData.v2Settings?.monthlyReserves || [];

  const renderCatChips = (cats) =>
    cats
      .map(
        (cat) => `
      <div class="bg-slate-50 border border-slate-200 text-slate-800 text-sm pl-3.5 pr-1.5 py-1.5 rounded-xl flex items-center gap-1">
        <span class="font-bold">${escapeHTML(cat.name)}</span>
        <button type="button" class="open-del-cat-btn text-slate-400 hover:text-red-600 p-1" data-id="${cat.id}" aria-label="削除">
          <i data-lucide="x" class="w-4 h-4 pointer-events-none"></i>
        </button>
      </div>`
      )
      .join('');

  const reservesHTML = reserves
    .map(
      (r) => `
    <div class="py-3 border-b border-slate-100 last:border-0 flex items-center justify-between gap-3">
      <div class="min-w-0 flex-1">
        <div class="text-[15px] font-bold text-slate-900">${escapeHTML(r.name)} <span class="num text-emerald-800 ml-1">${formatCurrency(r.budget)} / 月</span></div>
        <div class="text-xs text-slate-500 truncate mt-0.5">自動照合：${escapeHTML((r.keywords || []).join('、') || 'なし')}</div>
      </div>
      <button type="button" class="del-reserve-btn text-slate-400 hover:text-red-600 p-2 shrink-0" data-id="${escapeHTML(r.id)}" aria-label="確保枠を削除">
        <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
      </button>
    </div>`
    )
    .join('');

  return `
    <!-- 1. Vpass CSV Bulk Backfill (Missing utilities, gas, history) -->
    <section class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
      <header class="pb-2 border-b border-slate-100">
        <h3 class="text-base font-bold text-slate-900">三井住友カード CSV 一括補完</h3>
        <p class="text-xs text-slate-500 mt-1 leading-relaxed">
          未入力の光熱費・ガソリン代・過去の利用明細を、重複や固定費を自動判定して一括登録します（UTF-8 / Shift_JIS 両対応）。
        </p>
      </header>
      <button type="button" id="trigger-csv-import-btn" class="w-full bg-[#0b6e4f] hover:bg-[#07503a] text-white py-3.5 rounded-xl text-base font-bold flex items-center justify-center gap-2">
        <i data-lucide="file-spreadsheet" class="w-5 h-5"></i>
        <span>CSVファイルを選択して照合</span>
      </button>
      <input type="file" id="csv-file-input" accept=".csv" class="hidden">
    </section>

    <!-- 2. GAS Automation (Gmail VISA / Calendar / Gemini AI / Todoist / Widget) -->
    <section class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
      <header class="flex items-center justify-between pb-2 border-b border-slate-100">
        <h3 class="text-base font-bold text-slate-900">自動連携（GAS）</h3>
        <span class="text-xs font-bold px-2.5 py-1 rounded-full ${gasUrl ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-slate-100 text-slate-600'}">
          ${gasUrl ? '接続済' : '未設定'}
        </span>
      </header>
      <div class="space-y-2.5">
        <label class="block text-xs font-bold text-slate-600">GAS ウェブアプリ URL</label>
        <input type="url" id="gas-url-input" value="${escapeHTML(gasUrl)}" placeholder="https://script.google.com/macros/s/.../exec" class="w-full p-3 border border-slate-300 rounded-xl text-sm bg-slate-50" />
        <div class="grid grid-cols-2 gap-2.5">
          <button type="button" id="save-gas-url-btn" class="bg-slate-900 text-white py-3 rounded-xl text-sm font-bold">URLを保存</button>
          <button type="button" id="manual-gas-sync-btn" ${isGasSyncing ? 'disabled' : ''} class="bg-white border border-slate-300 text-slate-800 py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-50">
            <i data-lucide="refresh-cw" class="w-4 h-4 ${isGasSyncing ? 'animate-spin' : ''}"></i>
            <span>${isGasSyncing ? '同期中...' : '今すぐ同期'}</span>
          </button>
        </div>
      </div>
    </section>

    <!-- 3. Monthly Reserves (Opt-in Only) -->
    <details class="group bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
      <summary class="flex items-center justify-between cursor-pointer">
        <div>
          <h3 class="text-base font-bold text-slate-900">毎月の確保枠（オプション）</h3>
          <p class="text-xs text-slate-500 mt-0.5">${appData.v2Settings?.useReserves ? '残高計算に反映中' : '現在はオフ（残高から差し引きません）'}</p>
        </div>
        <i data-lucide="chevron-down" class="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180"></i>
      </summary>
      <div class="mt-3 pt-3 border-t border-slate-100 space-y-3">
        <div class="flex items-center justify-between py-1">
          <span class="text-sm font-bold text-slate-800">確保枠を残高から差し引く</span>
          <label class="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" id="toggle-use-reserves" class="sr-only peer" ${appData.v2Settings?.useReserves ? 'checked' : ''}>
            <div class="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#0b6e4f]"></div>
          </label>
        </div>
        <div>${reservesHTML}</div>
        <form id="add-reserve-form" class="pt-3 border-t border-slate-100 space-y-2.5">
          <div class="text-xs font-bold text-slate-600">確保枠を追加</div>
          <div class="grid grid-cols-2 gap-2.5">
            <input type="text" id="new-reserve-name" placeholder="項目名（例：水道代）" class="p-3 text-sm border border-slate-300 rounded-xl bg-slate-50" required />
            <input type="number" id="new-reserve-budget" placeholder="月額目安" class="num p-3 text-sm font-bold border border-slate-300 rounded-xl bg-slate-50" required />
          </div>
          <input type="text" id="new-reserve-keywords" placeholder="自動照合ワード（例：水道、上下水道）" class="w-full p-3 text-sm border border-slate-300 rounded-xl bg-slate-50" />
          <button type="submit" class="w-full bg-slate-900 text-white py-3 rounded-xl text-sm font-bold">確保枠を追加</button>
        </form>
      </div>
    </details>

    <!-- 4. Budget & Categories -->
    <section class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
      <div>
        <h3 class="text-base font-bold text-slate-900 pb-2 border-b border-slate-100 mb-3">設定予算（変動費ベース）</h3>
        <div class="flex gap-2.5">
          <input type="number" id="budget-month-input" value="${escapeHTML(appData.budget.monthly)}" class="num flex-1 p-3 border border-slate-300 rounded-xl text-base font-bold bg-slate-50" />
          <button type="button" id="save-budget-btn" class="bg-slate-900 text-white px-5 py-3 rounded-xl font-bold text-sm shrink-0">保存</button>
        </div>
      </div>

      <div class="pt-2 border-t border-slate-100 space-y-3">
        <h4 class="text-sm font-bold text-slate-800">支出カテゴリ</h4>
        <div class="flex flex-wrap gap-2">${renderCatChips(appData.categories.filter((c) => c.type === 'variable'))}</div>
        <form class="add-category-form flex gap-2" data-type="variable">
          <input type="text" placeholder="カテゴリ名を追加" class="new-cat-name flex-1 p-3 text-sm border border-slate-300 rounded-xl bg-slate-50" required />
          <button type="submit" class="bg-slate-900 text-white px-4 py-3 rounded-xl text-sm font-bold">追加</button>
        </form>
      </div>

      <div class="pt-2 border-t border-slate-100 space-y-3">
        <h4 class="text-sm font-bold text-slate-800">収入カテゴリ</h4>
        <div class="flex flex-wrap gap-2">${renderCatChips(appData.categories.filter((c) => c.type === 'income'))}</div>
        <form class="add-category-form flex gap-2" data-type="income">
          <input type="text" placeholder="収入カテゴリ名を追加" class="new-cat-name flex-1 p-3 text-sm border border-slate-300 rounded-xl bg-slate-50" required />
          <button type="submit" class="bg-slate-900 text-white px-4 py-3 rounded-xl text-sm font-bold">追加</button>
        </form>
      </div>
    </section>

    <!-- 5. Account & Display -->
    <section class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
      <h3 class="text-base font-bold text-slate-900 pb-2 border-b border-slate-100">アカウント・表示</h3>
      <div class="flex items-center justify-between text-sm bg-slate-50 px-3.5 py-3 rounded-xl border border-slate-200">
        <span class="font-medium text-slate-800 truncate">${escapeHTML(currentUser?.email || '')}</span>
        <span class="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full shrink-0 ml-2">本人限定ロック済</span>
      </div>
      <div class="flex items-center justify-between py-2">
        <span class="text-sm font-bold text-slate-800">明細の前月比を表示</span>
        <label class="relative inline-flex items-center cursor-pointer">
          <input type="checkbox" id="toggle-mom-diff" class="sr-only peer" ${showMoMDiff ? 'checked' : ''}>
          <div class="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#0b6e4f]"></div>
        </label>
      </div>
      <button type="button" id="logout-btn" class="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 py-3 rounded-xl text-sm font-bold">
        ログアウト
      </button>
    </section>
  `;
};
