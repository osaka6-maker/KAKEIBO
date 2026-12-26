import { escapeHTML, formatCurrency } from './cycle.js';
import { getGasWebAppUrl } from './config.js';

export const renderSettingsHTML = ({ appData, currentUser, showMoMDiff, showFixedForm, isGasSyncing }) => {
  const gasUrl = getGasWebAppUrl(appData);
  const reserves = appData.v2Settings?.monthlyReserves || [];
  const currY = new Date().getFullYear();

  const renderCatChips = (cats) =>
    cats
      .map(
        (cat) => `
      <article class="bg-white border border-gray-200 text-gray-700 text-xs pl-3 pr-1 py-1 rounded-full flex items-center shadow-sm">
        <span class="truncate mr-1.5 font-bold">${escapeHTML(cat.name)}</span>
        <button type="button" class="open-del-cat-btn text-gray-400 hover:text-rose-500 p-1" data-id="${cat.id}" aria-label="削除">
          <i data-lucide="trash-2" class="w-3.5 h-3.5 pointer-events-none"></i>
        </button>
      </article>`
      )
      .join('');

  const reservesHTML = reserves
    .map(
      (r) => `
    <div class="p-3 bg-amber-50/60 border border-amber-100 rounded-xl flex items-center justify-between gap-2">
      <div class="min-w-0 flex-1">
        <div class="font-bold text-xs text-gray-800">${escapeHTML(r.name)} <span class="text-amber-700 ml-1">${formatCurrency(r.budget)}/月</span></div>
        <div class="text-[10px] text-gray-500 truncate mt-0.5">自動照合ワード: ${escapeHTML((r.keywords || []).join(', ') || 'なし')}</div>
      </div>
      <button type="button" class="del-reserve-btn text-gray-400 hover:text-rose-500 p-1" data-id="${escapeHTML(r.id)}" aria-label="確保枠を削除">
        <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
      </button>
    </div>`
    )
    .join('');

  const fixedHTML = (appData.fixedCosts || [])
    .map(
      (fc) => `
    <article class="flex justify-between items-center p-3 bg-gray-50 rounded-xl gap-2 text-xs">
      <div class="min-w-0 flex-1">
        <h4 class="font-bold truncate">${escapeHTML(fc.name)}</h4>
        <div class="text-[11px] text-gray-500">${fc.withdrawalDay === 99 ? '月末' : `${fc.withdrawalDay}日`}引き落とし</div>
      </div>
      <div class="flex items-center shrink-0">
        <div class="font-bold text-gray-700 mr-2">${formatCurrency(fc.amount)}</div>
        <button type="button" class="del-fixed-btn text-gray-300 hover:text-rose-500" data-id="${fc.id}"><i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i></button>
      </div>
    </article>`
    )
    .join('');

  const fixedFormHTML = showFixedForm
    ? `<form id="add-fixed-form" class="mt-3 p-3 bg-emerald-50 rounded-xl space-y-2">
        <input type="text" id="new-fixed-name" placeholder="固定費名" class="w-full p-2 text-sm border rounded-lg bg-white" required />
        <div class="grid grid-cols-2 gap-2">
          <input type="number" id="new-fixed-amount" placeholder="金額" class="w-full p-2 text-sm border rounded-lg bg-white" required />
          <select id="new-fixed-day" class="w-full p-2 text-sm border rounded-lg bg-white" required>
            <option value="">引落日</option>
            ${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}日</option>`).join('')}
            <option value="99">月末</option>
          </select>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button type="submit" class="bg-emerald-600 text-white text-xs font-bold py-2 rounded-lg">追加</button>
          <button type="button" id="cancel-fixed-form-btn" class="bg-gray-300 text-gray-700 text-xs font-bold py-2 rounded-lg">キャンセル</button>
        </div>
      </form>`
    : `<button id="toggle-fixed-form-btn" class="mt-3 w-full border border-dashed border-gray-300 text-gray-500 py-2 rounded-xl text-xs font-bold hover:bg-gray-50 flex justify-center items-center"><i data-lucide="plus" class="w-4 h-4 mr-1"></i>固定費を追加</button>`;

  const specialHTML =
    (appData.specialTransactions || [])
      .slice()
      .sort((a, b) => b.year - a.year || a.month - b.month)
      .map(
        (st) => `
      <div class="p-2.5 flex justify-between items-center bg-gray-50 gap-2 border-b border-gray-100 last:border-0 text-xs">
        <div class="flex items-center min-w-0 flex-1">
          <span class="text-[10px] font-bold text-gray-600 mr-2 bg-white px-2 py-0.5 rounded shadow-sm shrink-0">${st.year}年${st.month}月</span>
          <div class="min-w-0"><div class="font-bold text-gray-800 truncate">${escapeHTML(st.name)}</div>${st.memo ? `<div class="text-[10px] text-gray-400 truncate">${escapeHTML(st.memo)}</div>` : ''}</div>
        </div>
        <div class="flex items-center shrink-0">
          <span class="font-bold mr-2 ${st.type === 'income' ? 'text-blue-600' : 'text-rose-600'}">${st.type === 'income' ? '+' : '-'}${formatCurrency(st.amount)}</span>
          <button type="button" class="edit-special-btn text-gray-400 hover:text-blue-500 mr-1.5" data-id="${st.id}"><i data-lucide="edit-2" class="w-3.5 h-3.5 pointer-events-none"></i></button>
          <button type="button" class="del-special-btn text-gray-400 hover:text-rose-500" data-id="${st.id}"><i data-lucide="trash-2" class="w-3.5 h-3.5 pointer-events-none"></i></button>
        </div>
      </div>`
      )
      .join('') || '<div class="p-3 text-center text-xs text-gray-400">登録されていません</div>';

  return `
    <div class="p-4 pb-24 space-y-5">
      <!-- 1. GAS Automation (Gmail VISA / Google Calendar / Gemini AI / Pixel Widget) -->
      <section class="bg-white p-4 rounded-2xl shadow-sm border border-emerald-200 space-y-3">
        <header class="flex items-center justify-between border-b pb-2">
          <h3 class="font-extrabold text-sm text-emerald-800 flex items-center gap-1.5">
            <i data-lucide="sparkles" class="w-4 h-4"></i>自動連携・AI・Pixelウィジェット
          </h3>
          <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${gasUrl ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}">
            ${gasUrl ? 'GAS連携済' : '未設定'}
          </span>
        </header>
        <div class="space-y-2">
          <label class="block text-xs font-bold text-gray-600">GAS Webアプリ URL（デプロイ後に貼り付け）</label>
          <input type="url" id="gas-url-input" value="${escapeHTML(gasUrl)}" placeholder="https://script.google.com/macros/s/xxxxx/exec" class="w-full p-2.5 border border-gray-200 rounded-xl text-xs bg-gray-50" />
          <div class="grid grid-cols-2 gap-2">
            <button type="button" id="save-gas-url-btn" class="bg-slate-900 text-white py-2.5 rounded-xl text-xs font-bold">URLを保存</button>
            <button type="button" id="manual-gas-sync-btn" ${isGasSyncing ? 'disabled' : ''} class="bg-emerald-600 text-white py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5 ${isGasSyncing ? 'animate-spin' : ''}"></i>
              ${isGasSyncing ? '同期中...' : 'Gmail＆予定を同期'}
            </button>
          </div>
          <p class="text-[11px] text-gray-500 leading-relaxed">
            🔒 通信時はFirebase IDトークンで本人（UID）を毎回検証します。Gemini APIキーはGAS内に安全に保管されます。
          </p>
        </div>
      </section>

      <!-- 2. Monthly Unfixed-Date Reserves (ガソリン・散髪・電気・ガス等) -->
      <section class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 space-y-3">
        <header class="border-b pb-2">
          <h3 class="font-extrabold text-sm text-gray-800 flex items-center gap-1.5">
            <i data-lucide="piggy-bank" class="w-4 h-4 text-amber-500"></i>毎月の確保枠（日付未定の必須費）
          </h3>
          <p class="text-[11px] text-gray-500 mt-0.5">ガソリン代・散髪・電気・ガスなど、毎月必ずかかるが日付が不定な支出を先に確保します。</p>
        </header>
        <div class="space-y-2">${reservesHTML}</div>
        <form id="add-reserve-form" class="p-3 bg-gray-50 rounded-xl space-y-2 border border-gray-200">
          <div class="text-xs font-bold text-gray-700">確保枠を追加</div>
          <div class="grid grid-cols-2 gap-2">
            <input type="text" id="new-reserve-name" placeholder="項目名（例: 水道代）" class="p-2 text-xs border rounded-lg bg-white" required />
            <input type="number" id="new-reserve-budget" placeholder="月予算（例: 4000）" class="p-2 text-xs border rounded-lg bg-white" required />
          </div>
          <input type="text" id="new-reserve-keywords" placeholder="自動照合ワード（カンマ区切り 例: 水道,水道局）" class="w-full p-2 text-xs border rounded-lg bg-white" />
          <button type="submit" class="w-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold py-2 rounded-lg">確保枠に追加</button>
        </form>
      </section>

      <!-- 3. Budget Setting -->
      <section class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 space-y-2">
        <h3 class="font-extrabold text-sm text-gray-800 border-b pb-2">基準となる月次変動費予算</h3>
        <input type="number" id="budget-month-input" value="${escapeHTML(appData.budget.monthly)}" class="w-full p-2.5 border rounded-xl text-sm font-bold bg-gray-50" />
        <button id="save-budget-btn" class="w-full bg-slate-800 text-white py-2.5 rounded-xl font-bold text-xs">予算を保存する</button>
      </section>

      <!-- 4. Account & Security & Vpass CSV -->
      <section class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 space-y-3">
        <h3 class="font-extrabold text-sm text-gray-800 border-b pb-2">アカウント・セキュリティ・CSV</h3>
        <div class="flex items-center justify-between text-xs bg-emerald-50 text-emerald-800 px-3 py-2 rounded-xl border border-emerald-100">
          <span class="font-bold truncate">${escapeHTML(currentUser?.email || '')}</span>
          <span class="text-[10px] font-extrabold bg-emerald-600 text-white px-2 py-0.5 rounded-full shrink-0 ml-2">本人UIDロック済</span>
        </div>
        <div class="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-100">
          <span class="text-xs font-bold text-gray-700">履歴の前月比を表示</span>
          <label class="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" id="toggle-mom-diff" class="sr-only peer" ${showMoMDiff ? 'checked' : ''}>
            <div class="w-10 h-5 bg-gray-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
          </label>
        </div>
        <button id="trigger-csv-import-btn" class="w-full bg-emerald-50 text-emerald-700 border border-emerald-200 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center">
          <i data-lucide="file-spreadsheet" class="w-4 h-4 mr-1.5"></i>Vpass CSVを取り込む（過去分一括用）
        </button>
        <input type="file" id="csv-file-input" accept=".csv" class="hidden">
        <button id="logout-btn" class="w-full bg-gray-100 text-gray-600 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center">
          <i data-lucide="log-out" class="w-4 h-4 mr-1.5"></i>ログアウト
        </button>
      </section>

      <!-- 5. Categories -->
      <section class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 space-y-4">
        <h3 class="font-extrabold text-sm text-gray-800 border-b pb-2">カテゴリ設定</h3>
        <div>
          <h4 class="text-xs font-bold text-gray-600 mb-2">支出カテゴリ</h4>
          <div class="flex flex-wrap gap-1.5 mb-2.5">${renderCatChips(appData.categories.filter((c) => c.type === 'variable'))}</div>
          <form class="add-category-form flex space-x-2" data-type="variable">
            <input type="text" placeholder="カテゴリ追加" class="new-cat-name flex-1 p-2 text-xs border rounded-lg bg-gray-50" required />
            <button type="submit" class="bg-emerald-600 text-white px-3 py-2 rounded-lg text-xs font-bold">追加</button>
          </form>
        </div>
        <div>
          <h4 class="text-xs font-bold text-gray-600 mb-2">収入カテゴリ</h4>
          <div class="flex flex-wrap gap-1.5 mb-2.5">${renderCatChips(appData.categories.filter((c) => c.type === 'income'))}</div>
          <form class="add-category-form flex space-x-2" data-type="income">
            <input type="text" placeholder="収入カテゴリ追加" class="new-cat-name flex-1 p-2 text-xs border rounded-lg bg-gray-50" required />
            <button type="submit" class="bg-blue-600 text-white px-3 py-2 rounded-lg text-xs font-bold">追加</button>
          </form>
        </div>
      </section>

      <!-- 6. Fixed Costs -->
      <section class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 space-y-2">
        <h3 class="font-extrabold text-sm text-gray-800 border-b pb-2">固定費設定（毎月自動記帳）</h3>
        <div class="space-y-2">${fixedHTML}</div>
        ${fixedFormHTML}
      </section>

      <!-- 7. Special Transactions -->
      <section class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 space-y-3">
        <h3 class="font-extrabold text-sm text-gray-800 border-b pb-2">特別収支設定</h3>
        <div class="border border-gray-100 rounded-xl max-h-44 overflow-y-auto">${specialHTML}</div>
        <form id="add-special-form" class="space-y-2 p-3 bg-blue-50 rounded-xl border border-blue-100">
          <div class="grid grid-cols-3 gap-2">
            <select id="st-year" class="p-2 border rounded-lg text-xs bg-white"><option value="${currY}">${currY}年</option><option value="${currY + 1}">${currY + 1}年</option></select>
            <select id="st-month" class="p-2 border rounded-lg text-xs bg-white">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}月</option>`).join('')}</select>
            <select id="st-type" class="p-2 border rounded-lg text-xs bg-white"><option value="expense">支出</option><option value="income">収入</option></select>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <input type="text" id="st-name" placeholder="項目名" class="p-2 border rounded-lg text-xs bg-white" required />
            <input type="number" id="st-amount" placeholder="金額" class="p-2 border rounded-lg text-xs bg-white" required />
          </div>
          <input type="text" id="st-memo" placeholder="メモ（任意）" class="w-full p-2 border rounded-lg text-xs bg-white" />
          <button type="submit" class="w-full bg-blue-600 text-white text-xs font-bold py-2 rounded-lg">追加</button>
        </form>
      </section>
    </div>
  `;
};
