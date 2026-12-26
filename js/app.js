import {
  DEFAULT_INCOME_PROFILE,
  DEFAULT_MONTHLY_RESERVES,
  getGasWebAppUrl,
  setGasWebAppUrl
} from './config.js';
import {
  computeCockpitSummary,
  escapeHTML,
  formatCurrency,
  formatDate,
  generateUUID,
  getCycle,
  getCycleFromYearMonth
} from './cycle.js';
import {
  addResistanceDoc,
  auth,
  deleteResistanceDoc,
  isAllowedUser,
  loginWithGoogle,
  logoutUser,
  onAuthStateChanged,
  saveMainDoc,
  saveWidgetSummaryDoc,
  subscribeUserData,
  updateAutoExpenseDoc,
  updateCalendarEventDoc
} from './firebase.js';
import {
  askAiGatekeeper,
  compressImageFile,
  speakJapanese,
  startVoiceRecognition,
  todoistAddTask,
  todoistCloseTask,
  todoistPullTasks,
  triggerGasSync
} from './ai-gatekeeper.js';
import { exportCycleCSV, exportCycleMarkdown, parseVpassCsvText } from './export.js';
import { renderHomeHTML } from './ui-home.js';
import { renderAiTabHTML } from './ui-ai.js';
import { renderHistoryHTML } from './ui-history.js';
import { renderYearlyHTML } from './ui-yearly.js';
import { renderTodoHTML } from './ui-todo.js';
import { renderSettingsHTML } from './ui-settings.js';

const initialData = {
  budget: { monthly: 200000, yearly: 2400000, yearlyIncome: 3500000 },
  categories: [
    { id: 1, name: '食費', type: 'variable', groupId: 'g1' },
    { id: 2, name: 'コンビニ', type: 'variable', groupId: 'g1' },
    { id: 3, name: 'スーパー', type: 'variable', groupId: 'g1' },
    { id: 4, name: '日用品', type: 'variable', groupId: 'g2' },
    { id: 5, name: '車・交通', type: 'variable', groupId: 'g2' },
    { id: 6, name: '交際費', type: 'variable', groupId: 'g2' },
    { id: 9, name: 'その他', type: 'variable', groupId: 'g3' },
    { id: 101, name: '出張手当', type: 'income' },
    { id: 102, name: 'その他収入', type: 'income' }
  ],
  fixedCosts: [],
  specialTransactions: [],
  expenses: [],
  todoList: []
};

let currentUser = null;
let unsubscribeAll = null;
let appData = null;
let autoExpenses = [];
let calendarEvents = [];
let savedResistances = [];

let activeTab = window.location.hash === '#ai' ? 'ai' : 'home';
let viewCycleDate = new Date();
let currentTransactionType = 'expense';
let selectedVariableCategoryId = null;
let quickSmallTreatFlag = false;
let quickPaymentMethod = 'cash';
let showFixedForm = false;
let includeFixedCostsInChart = true;
let showMoMDiff = true;
let isSyncing = false;
let isGasSyncing = false;
let isTodoistSyncing = false;
let lastWidgetSyncHash = '';

const yearlyState = {
  year: new Date().getFullYear(),
  subTab: 'trend'
};

const aiState = {
  question: '',
  estimatedPrice: '',
  imagePreviewUrl: '',
  imageBase64: '',
  imageMimeType: '',
  isRecording: false,
  isLoading: false,
  ttsEnabled: false,
  result: null,
  errorMsg: '',
  recognition: null
};

const modalState = {
  confirm: { isOpen: false, message: '', onConfirm: null },
  alert: { isOpen: false, message: '' },
  editExp: { isOpen: false, expId: null, source: 'manual' },
  editSpecial: { isOpen: false, stId: null },
  deleteCat: { isOpen: false, catId: null },
  importCsv: { isOpen: false, items: [] },
  salary: { isOpen: false }
};

const refreshIcons = () => {
  if (window.lucide) window.lucide.createIcons();
};

const showAlert = (message) => {
  modalState.alert = { isOpen: true, message };
  renderModals();
};

const showConfirm = (message, onConfirm) => {
  modalState.confirm = { isOpen: true, message, onConfirm };
  renderModals();
};

const sanitizeAppData = () => {
  if (!appData) appData = JSON.parse(JSON.stringify(initialData));
  if (!appData.settings) appData.settings = { showMoMDiff: true };
  showMoMDiff = appData.settings.showMoMDiff !== false;

  if (!appData.budget) appData.budget = { ...initialData.budget };
  if (!appData.categories) appData.categories = [...initialData.categories];
  if (!appData.fixedCosts) appData.fixedCosts = [];
  if (!appData.specialTransactions) appData.specialTransactions = [];
  if (!appData.expenses) appData.expenses = [];
  if (!appData.todoList) appData.todoList = [];

  if (!appData.chartGroups) {
    appData.chartGroups = {
      g1: { name: '食費', color: 'bg-orange-400' },
      g2: { name: '生活・趣味', color: 'bg-blue-500' },
      g3: { name: 'その他', color: 'bg-gray-400' },
      g4: { name: '未割り当て', color: 'bg-emerald-500' },
      g5: { name: 'グループ5', color: 'bg-purple-500' },
      g6: { name: 'グループ6', color: 'bg-pink-500' }
    };
  }
  if (!appData.chartGroupOrder) appData.chartGroupOrder = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'];

  if (!appData.v2Settings) appData.v2Settings = {};
  if (!Array.isArray(appData.v2Settings.monthlyReserves)) {
    appData.v2Settings.monthlyReserves = JSON.parse(JSON.stringify(DEFAULT_MONTHLY_RESERVES));
  }
  if (!appData.v2Settings.reserveOverridesByCycle) {
    appData.v2Settings.reserveOverridesByCycle = {};
  }
  if (!appData.v2Settings.incomeProfile) {
    appData.v2Settings.incomeProfile = { ...DEFAULT_INCOME_PROFILE };
  }
  if (!Array.isArray(appData.v2Settings.salaryRecords)) {
    appData.v2Settings.salaryRecords = [];
  }
  if (!appData.v2Settings.budgetMode) {
    appData.v2Settings.budgetMode = 'base_salary';
  }
  if (appData.v2Settings.gasWebAppUrl) {
    setGasWebAppUrl(appData.v2Settings.gasWebAppUrl);
  }
};

const getCategoryName = (id) => {
  if (String(id) === 'unassigned') return '未分類';
  const cat = appData?.categories?.find((c) => String(c.id) === String(id));
  return cat ? escapeHTML(cat.name) : '未分類';
};

const saveData = async () => {
  if (!currentUser || !appData) return;
  isSyncing = true;
  updateSyncIcon();
  try {
    await saveMainDoc(currentUser.uid, appData);
  } catch (err) {
    console.error(err);
    showAlert('データの保存に失敗しました。通信状況をご確認ください。');
  } finally {
    isSyncing = false;
    updateSyncIcon();
  }
};

const updateSyncIcon = () => {
  const el = document.getElementById('header-sync-status');
  if (!el) return;
  el.innerHTML = isSyncing
    ? '<i data-lucide="refresh-cw" class="w-4 h-4 text-blue-500 animate-spin"></i>'
    : '<i data-lucide="cloud-check" class="w-4 h-4 text-emerald-500"></i>';
  refreshIcons();
};

const checkAutoFixedCosts = () => {
  if (!appData?.fixedCosts?.length) return;
  const realCycle = getCycle(new Date());
  const cycleKey = realCycle.v1Key;
  const toAdd = [];

  appData.fixedCosts.forEach((fc) => {
    const exists = appData.expenses.some(
      (e) =>
        !e.is_deleted &&
        e.isAutoAdded &&
        e.cycleKey === cycleKey &&
        (String(e.fixedCostId) === String(fc.id) || (fc.categoryId && String(e.categoryId) === String(fc.categoryId)))
    );
    if (!exists) {
      toAdd.push({
        id: generateUUID(),
        date: formatDate(realCycle.startDate),
        categoryId: 'fixed_auto',
        fixedCostId: fc.id,
        name: fc.name,
        amount: fc.amount,
        type: 'fixed',
        memo: `${realCycle.month}月度 ${fc.withdrawalDay === 99 ? '月末' : fc.withdrawalDay + '日'}引き落とし`,
        isAutoAdded: true,
        cycleKey
      });
    }
  });

  if (toAdd.length > 0) {
    appData.expenses = [...appData.expenses, ...toAdd];
    saveData();
  }
};

const getCurrentSummary = () => {
  const cycle = getCycle(viewCycleDate);
  return computeCockpitSummary({
    appData,
    autoExpenses,
    calendarEvents,
    savedResistances,
    cycle,
    today: new Date()
  });
};

const syncPixelWidgetSummary = (summary) => {
  if (!currentUser || !summary.daysInfo.isCurrentCycle) return;
  const now = new Date();
  const payload = {
    cycleLabel: summary.cycle.label,
    remainingFree: Math.round(summary.trueRemaining),
    dailyAllowance: Math.round(summary.dailyAllowance),
    daysLeft: summary.daysInfo.daysLeft,
    reservesRemaining: Math.round(summary.reserves.totalRemaining),
    calendarUpcoming: Math.round(summary.calendar.inCycleTotal),
    cardSpentTotal: Math.round(summary.defense.cardSpentTotal),
    smallTreatsCount: summary.smallTreats.cycleCount,
    smallTreatsTotal: Math.round(summary.smallTreats.cycleTotal),
    savedThisMonth: Math.round(summary.savedResistedTotal),
    status: summary.status,
    updatedAt: `${now.getMonth() + 1}/${now.getDate()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  };

  const hash = JSON.stringify({ ...payload, updatedAt: '' });
  if (hash === lastWidgetSyncHash) return;
  lastWidgetSyncHash = hash;
  saveWidgetSummaryDoc(currentUser.uid, payload).catch(() => {});
};

const renderHeaderHTML = (summary) => {
  const realCycle = getCycle(new Date());
  const cycles = new Map();
  for (let i = -24; i <= 1; i++) {
    let y = realCycle.year;
    let m = realCycle.month + i;
    while (m < 1) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    cycles.set(`${y}-${m}`, { year: y, month: m });
  }
  summary.allExpenses.forEach((e) => {
    if (!e.date) return;
    const c = getCycle(e.date);
    cycles.set(`${c.year}-${c.month}`, { year: c.year, month: c.month });
  });
  const cycleList = Array.from(cycles.values()).sort((a, b) => b.year - a.year || b.month - a.month);
  const optionsHTML = cycleList
    .map(
      (c) =>
        `<option value="${c.year}-${c.month}" ${c.year === summary.cycle.year && c.month === summary.cycle.month ? 'selected' : ''}>${c.year}年${c.month}月度</option>`
    )
    .join('');

  return `
    <div class="flex items-center gap-2">
      <h1 class="font-black text-base text-emerald-700 flex items-center tracking-tight">
        <i data-lucide="wallet" class="w-5 h-5 mr-1.5"></i>KAKEIBO
      </h1>
      <button type="button" class="nav-btn text-[11px] font-bold px-2.5 py-1 rounded-full ${activeTab === 'todo' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700 border border-rose-200'}" data-tab="todo">
        ✓Todoist
      </button>
    </div>
    <div class="flex items-center space-x-2">
      <div id="header-sync-status" class="flex items-center justify-center"></div>
      <div class="relative">
        <select id="cycle-select" class="text-xs font-bold bg-gray-100 pl-3 pr-7 py-1.5 rounded-full text-gray-700 appearance-none outline-none cursor-pointer focus:ring-2 focus:ring-emerald-500">${optionsHTML}</select>
        <i data-lucide="chevron-down" class="w-3 h-3 text-gray-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
      </div>
    </div>`;
};

const renderNavHTML = () => {
  const items = [
    { id: 'home', label: 'ホーム', icon: 'home' },
    { id: 'ai', label: 'AI相談', icon: 'camera', highlight: true },
    { id: 'history', label: '履歴', icon: 'list' },
    { id: 'yearly', label: '年次', icon: 'trending-up' },
    { id: 'settings', label: '設定', icon: 'settings' }
  ];
  return items
    .map((item) => {
      const isActive = activeTab === item.id;
      const colorClass = isActive
        ? item.highlight
          ? 'text-rose-600'
          : 'text-emerald-600'
        : 'text-gray-400 hover:text-gray-600';
      return `
        <button class="nav-btn flex flex-col items-center justify-center w-1/5 py-1.5 transition-colors ${colorClass}" data-tab="${item.id}" aria-label="${item.label}">
          <div class="mb-0.5 ${item.highlight && !isActive ? 'bg-slate-900 text-white p-1.5 -mt-3 rounded-full shadow-md' : ''} ${isActive ? 'scale-110' : ''} transition-transform">
            <i data-lucide="${item.icon}" class="w-5 h-5"></i>
          </div>
          <span class="text-[10px] font-extrabold">${item.label}</span>
        </button>`;
    })
    .join('');
};

const renderModals = () => {
  const container = document.getElementById('modals');
  if (!container) return;
  let html = '';

  // Salary Split Recording Modal (基本給 vs 残業代・聖域)
  if (modalState.salary.isOpen) {
    const now = new Date();
    const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const defaultBase = appData?.v2Settings?.incomeProfile?.baseSalaryNet || 200000;
    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
        <article class="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl space-y-3">
          <h3 class="font-extrabold text-sm text-gray-900 flex items-center gap-1.5">
            <i data-lucide="banknote" class="w-4 h-4 text-emerald-600"></i>給料を記録（基本給と残業代を分離）
          </h3>
          <p class="text-[11px] text-gray-500 leading-relaxed">
            基本給と残業代を分けて記録すると、残業代が自動的に「クレカ先払い用バッファ」へ隔離されます。
          </p>
          <form id="add-salary-form" class="space-y-3">
            <div>
              <label class="block text-xs font-bold text-gray-600 mb-1">対象月</label>
              <input type="month" id="sal-month" value="${defaultMonth}" class="w-full p-2.5 border rounded-xl text-sm bg-gray-50" required>
            </div>
            <div>
              <label class="block text-xs font-bold text-gray-600 mb-1">基本給手取り（生活費ベース）</label>
              <input type="number" id="sal-base" value="${defaultBase}" class="w-full p-2.5 border rounded-xl text-sm font-bold bg-gray-50" required>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-xs font-bold text-emerald-700 mb-1">残業代（聖域へ）</label>
                <input type="number" id="sal-overtime" value="0" class="w-full p-2.5 border border-emerald-200 rounded-xl text-sm font-bold bg-emerald-50/40" required>
              </div>
              <div>
                <label class="block text-xs font-bold text-emerald-700 mb-1">手当・賞与（聖域へ）</label>
                <input type="number" id="sal-bonus" value="0" class="w-full p-2.5 border border-emerald-200 rounded-xl text-sm font-bold bg-emerald-50/40">
              </div>
            </div>
            <input type="text" id="sal-note" placeholder="メモ（例: 残業25時間）" class="w-full p-2.5 border rounded-xl text-sm bg-gray-50">
            <div class="flex space-x-2 pt-1">
              <button type="button" id="close-salary-modal-btn" class="flex-1 bg-gray-200 py-2.5 rounded-xl font-bold text-xs">キャンセル</button>
              <button type="submit" class="flex-1 bg-emerald-600 text-white py-2.5 rounded-xl font-bold text-xs">保存する</button>
            </div>
          </form>
        </article>
      </div>`;
  }

  if (modalState.importCsv.isOpen) {
    const itemsHTML = modalState.importCsv.items
      .map((item) => {
        const catOptions =
          `<option value="unassigned">未分類</option>` +
          appData.categories
            .filter((c) => c.type === 'variable')
            .map((c) => `<option value="${c.id}" ${String(c.id) === String(item.categoryId) ? 'selected' : ''}>${escapeHTML(c.name)}</option>`)
            .join('');
        return `
        <article class="p-3 border-b border-gray-100 flex items-center ${item.isDuplicate ? 'bg-gray-100 opacity-60' : 'bg-white'}">
          <input type="checkbox" class="csv-item-check w-5 h-5 text-emerald-500 rounded mr-3 shrink-0" data-id="${item.id}" ${item.selected ? 'checked' : ''}>
          <div class="flex-1 min-w-0 pr-2">
            <div class="text-[10px] text-gray-500">${item.date} ${item.isDuplicate ? '<span class="bg-gray-200 px-1 rounded ml-1">登録済かも</span>' : '<span class="bg-blue-100 text-blue-600 px-1 rounded ml-1">新規</span>'}</div>
            <div class="text-xs font-bold text-gray-800 truncate">${escapeHTML(item.name)}</div>
          </div>
          <div class="flex flex-col items-end shrink-0 gap-1">
            <span class="font-bold text-xs">${formatCurrency(item.amount)}</span>
            <select class="text-xs border rounded p-1 w-24 bg-gray-50 csv-item-cat-select" data-id="${item.id}">${catOptions}</select>
          </div>
        </article>`;
      })
      .join('');

    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-gray-50 z-50 flex flex-col">
        <header class="bg-white px-4 py-3 border-b flex justify-between items-center">
          <h3 class="font-bold text-sm">Vpass CSV取り込み確認</h3>
          <button id="close-csv-modal" class="text-gray-400 p-1"><i data-lucide="x" class="w-5 h-5"></i></button>
        </header>
        <div class="flex-1 overflow-y-auto bg-white">${itemsHTML || '<div class="p-6 text-center text-xs text-gray-400">該当データなし</div>'}</div>
        <footer class="bg-white p-4 border-t pb-safe">
          <div class="flex justify-between items-center mb-2 text-xs">
            <label class="flex items-center font-bold"><input type="checkbox" id="csv-check-all" class="mr-2">新規をすべて選択</label>
            <span class="font-bold">選択中: <strong id="csv-selected-count" class="text-emerald-600">${modalState.importCsv.items.filter((i) => i.selected).length}</strong>件</span>
          </div>
          <button id="exec-csv-import-btn" class="w-full bg-emerald-600 text-white font-bold py-3 rounded-xl text-sm">選択した項目を登録する</button>
        </footer>
      </div>`;
  }

  if (modalState.editExp.isOpen) {
    const sourceList = modalState.editExp.source === 'gmail_visa' ? autoExpenses : appData.expenses;
    const exp = sourceList.find((e) => String(e.id) === String(modalState.editExp.expId));
    if (exp) {
      const isFixed = exp.type === 'fixed';
      const catOptions = isFixed
        ? ''
        : `<option value="unassigned">未分類</option>` +
          appData.categories
            .filter((c) => c.type === (exp.type === 'income' ? 'income' : 'variable'))
            .map((c) => `<option value="${c.id}" ${String(c.id) === String(exp.categoryId) ? 'selected' : ''}>${escapeHTML(c.name)}</option>`)
            .join('');
      html += `
        <div role="dialog" aria-modal="true" class="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <article class="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl">
            <h3 class="font-bold text-sm mb-3">記録の編集</h3>
            <form id="edit-expense-form" class="space-y-3">
              <input type="hidden" id="edit-exp-id" value="${escapeHTML(exp.id)}">
              <input type="hidden" id="edit-exp-source" value="${escapeHTML(modalState.editExp.source)}">
              ${isFixed ? `<div class="text-xs font-bold bg-blue-50 p-2.5 rounded-lg">${escapeHTML(exp.name || '固定費')}</div>` : `<div><label class="block text-xs mb-1">カテゴリ</label><select id="edit-exp-cat" class="w-full p-2 border rounded-xl text-sm">${catOptions}</select></div>`}
              <div><label class="block text-xs mb-1">金額</label><input type="number" id="edit-exp-amount" value="${escapeHTML(exp.amount)}" class="w-full p-2 border rounded-xl text-sm" required></div>
              <div><label class="block text-xs mb-1">日付</label><input type="date" id="edit-exp-date" value="${escapeHTML(exp.date)}" class="w-full p-2 border rounded-xl text-sm" required></div>
              <div><label class="block text-xs mb-1">メモ</label><input type="text" id="edit-exp-memo" value="${escapeHTML(exp.memo || exp.merchant || '')}" class="w-full p-2 border rounded-xl text-sm"></div>
              ${!isFixed && exp.type !== 'income' ? `<label class="flex items-center gap-2 text-xs font-bold text-rose-600"><input type="checkbox" id="edit-exp-treat" ${exp.isSmallTreat ? 'checked' : ''}> 🍬 小さな贅沢として記録</label>` : ''}
              <div class="flex space-x-2 pt-1">
                <button type="button" id="close-edit-exp-btn" class="flex-1 bg-gray-200 py-2.5 rounded-xl font-bold text-xs">キャンセル</button>
                <button type="submit" class="flex-1 bg-emerald-600 text-white py-2.5 rounded-xl font-bold text-xs">保存</button>
              </div>
            </form>
          </article>
        </div>`;
    }
  }

  if (modalState.editSpecial.isOpen) {
    const st = appData.specialTransactions.find((s) => String(s.id) === String(modalState.editSpecial.stId));
    if (st) {
      const currY = new Date().getFullYear();
      html += `
        <div role="dialog" aria-modal="true" class="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <article class="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl">
            <h3 class="font-bold text-sm mb-3">特別収支の編集</h3>
            <form id="edit-special-form" class="space-y-3">
              <input type="hidden" id="edit-st-id" value="${st.id}">
              <div class="grid grid-cols-2 gap-2">
                <select id="edit-st-year" class="p-2 border rounded-xl text-sm"><option value="${currY - 1}" ${st.year === currY - 1 ? 'selected' : ''}>${currY - 1}年</option><option value="${currY}" ${st.year === currY ? 'selected' : ''}>${currY}年</option><option value="${currY + 1}" ${st.year === currY + 1 ? 'selected' : ''}>${currY + 1}年</option></select>
                <select id="edit-st-month" class="p-2 border rounded-xl text-sm">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${st.month === i + 1 ? 'selected' : ''}>${i + 1}月</option>`).join('')}</select>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <select id="edit-st-type" class="p-2 border rounded-xl text-sm"><option value="expense" ${st.type === 'expense' ? 'selected' : ''}>支出</option><option value="income" ${st.type === 'income' ? 'selected' : ''}>収入</option></select>
                <input type="text" id="edit-st-name" value="${escapeHTML(st.name)}" class="p-2 border rounded-xl text-sm" required>
              </div>
              <input type="number" id="edit-st-amount" value="${escapeHTML(st.amount)}" class="w-full p-2 border rounded-xl text-sm" required>
              <input type="text" id="edit-st-memo" value="${escapeHTML(st.memo || '')}" class="w-full p-2 border rounded-xl text-sm" placeholder="メモ">
              <div class="flex space-x-2"><button type="button" id="close-edit-st-btn" class="flex-1 bg-gray-200 py-2.5 rounded-xl font-bold text-xs">キャンセル</button><button type="submit" class="flex-1 bg-blue-600 text-white py-2.5 rounded-xl font-bold text-xs">保存</button></div>
            </form>
          </article>
        </div>`;
    }
  }

  if (modalState.deleteCat.isOpen) {
    const targetCat = appData.categories.find((c) => String(c.id) === String(modalState.deleteCat.catId));
    const options =
      `<option value="">未分類にする</option>` +
      appData.categories
        .filter((c) => c.type === targetCat?.type && String(c.id) !== String(modalState.deleteCat.catId))
        .map((c) => `<option value="${c.id}">${escapeHTML(c.name)} に変更</option>`)
        .join('');
    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
        <article class="bg-white rounded-2xl p-5 w-full max-w-sm">
          <h3 class="font-bold text-sm mb-3">カテゴリ削除</h3>
          <select id="transfer-cat-select" class="w-full p-2.5 border rounded-xl text-sm mb-4">${options}</select>
          <div class="flex space-x-2"><button id="close-cat-modal-btn" class="flex-1 bg-gray-200 py-2.5 rounded-xl font-bold text-xs">キャンセル</button><button id="exec-del-cat-btn" class="flex-1 bg-rose-500 text-white py-2.5 rounded-xl font-bold text-xs">削除</button></div>
        </article>
      </div>`;
  }

  if (modalState.confirm.isOpen) {
    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
        <article class="bg-white rounded-2xl p-5 w-full max-w-sm">
          <h3 class="font-bold text-sm mb-2">確認</h3>
          <p class="text-xs text-gray-600 mb-4 leading-relaxed">${escapeHTML(modalState.confirm.message)}</p>
          <div class="flex space-x-2"><button id="confirm-cancel-btn" class="flex-1 bg-gray-200 py-2.5 rounded-xl font-bold text-xs">キャンセル</button><button id="confirm-ok-btn" class="flex-1 bg-emerald-600 text-white py-2.5 rounded-xl font-bold text-xs">OK</button></div>
        </article>
      </div>`;
  }

  if (modalState.alert.isOpen) {
    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
        <article class="bg-white rounded-2xl p-5 w-full max-w-sm">
          <h3 class="font-bold text-sm mb-2">お知らせ</h3>
          <p class="text-xs text-gray-600 mb-4 leading-relaxed whitespace-pre-line">${escapeHTML(modalState.alert.message)}</p>
          <button id="alert-ok-btn" class="w-full bg-emerald-600 text-white py-2.5 rounded-xl font-bold text-xs">OK</button>
        </article>
      </div>`;
  }

  container.innerHTML = html;
  refreshIcons();
};

const updateView = () => {
  if (!appData) return;
  const summary = getCurrentSummary();
  syncPixelWidgetSummary(summary);

  document.getElementById('header').innerHTML = renderHeaderHTML(summary);

  ['home', 'ai', 'history', 'yearly', 'todo', 'settings'].forEach((tab) => {
    document.getElementById(`tab-${tab}`)?.classList.add('hidden');
  });

  const activeEl = document.getElementById(`tab-${activeTab}`);
  if (activeEl) {
    activeEl.classList.remove('hidden');
    if (activeTab === 'home') {
      activeEl.innerHTML = renderHomeHTML({
        appData,
        summary,
        currentTransactionType,
        selectedVariableCategoryId,
        quickSmallTreatFlag,
        quickPaymentMethod
      });
    } else if (activeTab === 'ai') {
      activeEl.innerHTML = renderAiTabHTML({
        summary,
        aiState,
        gasConfigured: Boolean(getGasWebAppUrl(appData))
      });
    } else if (activeTab === 'history') {
      activeEl.innerHTML = renderHistoryHTML({ appData, summary, showMoMDiff, getCategoryName });
    } else if (activeTab === 'yearly') {
      activeEl.innerHTML = renderYearlyHTML({ appData, summary, yearlyState, includeFixedCostsInChart });
    } else if (activeTab === 'todo') {
      activeEl.innerHTML = renderTodoHTML({
        appData,
        gasConfigured: Boolean(getGasWebAppUrl(appData)),
        isTodoistSyncing
      });
      const todoContainer = document.getElementById('todo-list-container');
      if (todoContainer && appData.todoList.length > 0 && window.Sortable) {
        new window.Sortable(todoContainer, {
          handle: '.todo-drag-handle',
          animation: 180,
          delay: 150,
          delayOnTouchOnly: true,
          onEnd: () => {
            const ids = Array.from(todoContainer.children).map((el) => el.dataset.id);
            appData.todoList = ids.map((id) => appData.todoList.find((t) => String(t.id) === String(id))).filter(Boolean);
            saveData();
          }
        });
      }
    } else if (activeTab === 'settings') {
      activeEl.innerHTML = renderSettingsHTML({
        appData,
        currentUser,
        showMoMDiff,
        showFixedForm,
        isGasSyncing
      });
    }
  }

  document.getElementById('nav').innerHTML = renderNavHTML();
  renderModals();
  updateSyncIcon();
  refreshIcons();
};

const runManualSync = async () => {
  if (isGasSyncing) return;
  isGasSyncing = true;
  updateView();
  try {
    const res = await triggerGasSync(appData, 'all');
    showAlert(
      `同期が完了しました！\n・VISA明細新規取込: ${res.visaImported ?? 0}件\n・カレンダー予定同期: ${res.calendarSynced ?? 0}件`
    );
  } catch (err) {
    showAlert(err.message || '同期に失敗しました');
  } finally {
    isGasSyncing = false;
    updateView();
  }
};

// --- Global Click Listeners ---
document.body.addEventListener('click', async (e) => {
  if (e.target.closest('#login-btn')) {
    try { await loginWithGoogle(); } catch (err) { showAlert('ログインに失敗しました: ' + err.message); }
    return;
  }
  if (e.target.closest('#logout-btn')) {
    showConfirm('ログアウトしますか？', () => logoutUser());
    return;
  }

  const navBtn = e.target.closest('.nav-btn');
  if (navBtn) { activeTab = navBtn.dataset.tab; updateView(); return; }

  if (e.target.closest('#jump-to-ai-btn')) { activeTab = 'ai'; updateView(); return; }

  // 3-mode Budget Toggle: base_salary -> goal -> configured
  if (e.target.closest('#toggle-budget-mode-btn')) {
    const order = ['base_salary', 'goal', 'configured'];
    const idx = order.indexOf(appData.v2Settings.budgetMode);
    appData.v2Settings.budgetMode = order[(idx + 1) % order.length];
    saveData();
    updateView();
    return;
  }

  if (e.target.closest('#open-salary-modal-btn')) {
    modalState.salary.isOpen = true;
    renderModals();
    return;
  }
  if (e.target.closest('#close-salary-modal-btn')) {
    modalState.salary.isOpen = false;
    renderModals();
    return;
  }

  const delSalaryBtn = e.target.closest('.del-salary-record-btn');
  if (delSalaryBtn) {
    showConfirm('この給料記録を削除しますか？', async () => {
      appData.v2Settings.salaryRecords = appData.v2Settings.salaryRecords.filter(
        (r) => String(r.id) !== String(delSalaryBtn.dataset.id)
      );
      await saveData();
      updateView();
    });
    return;
  }

  // Yearly tab navigation
  const yearBtn = e.target.closest('.yearly-year-btn');
  if (yearBtn) {
    yearlyState.year += Number(yearBtn.dataset.delta || 0);
    updateView();
    return;
  }
  const subTabBtn = e.target.closest('.yearly-subtab-btn');
  if (subTabBtn) {
    yearlyState.subTab = subTabBtn.dataset.subtab;
    updateView();
    return;
  }
  const jumpHistoryBtn = e.target.closest('.jump-cycle-history-btn') || e.target.closest('.yearly-month-bar');
  if (jumpHistoryBtn) {
    const y = Number(jumpHistoryBtn.dataset.year);
    const m = Number(jumpHistoryBtn.dataset.month);
    if (y && m) {
      viewCycleDate = getCycleFromYearMonth(y, m);
      activeTab = 'history';
      updateView();
    }
    return;
  }

  // Todoist Pull
  if (e.target.closest('#pull-todoist-btn')) {
    if (isTodoistSyncing) return;
    isTodoistSyncing = true;
    updateView();
    try {
      const res = await todoistPullTasks(appData);
      const tasks = res.tasks || [];
      let added = 0;
      tasks.forEach((t) => {
        const exists = appData.todoList.some((x) => String(x.todoistId) === String(t.id) || x.text === t.content);
        if (!exists) {
          appData.todoList.push({
            id: generateUUID(),
            text: t.content,
            todoistId: String(t.id),
            dueString: t.dueString || ''
          });
          added++;
        }
      });
      if (added > 0) await saveData();
      showAlert(`Todoistから ${added}件 の新規タスクを取り込みました！`);
    } catch (err) {
      showAlert(err.message || 'Todoistからの取得に失敗しました');
    } finally {
      isTodoistSyncing = false;
      updateView();
    }
    return;
  }

  if (e.target.closest('#toggle-quick-small-treat')) {
    quickSmallTreatFlag = !quickSmallTreatFlag;
    updateView();
    return;
  }
  if (e.target.closest('#toggle-quick-payment')) {
    quickPaymentMethod = quickPaymentMethod === 'card' ? 'cash' : 'card';
    updateView();
    return;
  }

  // Reserves toggle / delete
  const toggleResBtn = e.target.closest('.toggle-reserve-done-btn');
  if (toggleResBtn) {
    const resId = toggleResBtn.dataset.id;
    const cycleKey = getCycle(viewCycleDate).key;
    if (!appData.v2Settings.reserveOverridesByCycle[cycleKey]) {
      appData.v2Settings.reserveOverridesByCycle[cycleKey] = {};
    }
    const curr = appData.v2Settings.reserveOverridesByCycle[cycleKey][resId] || {};
    appData.v2Settings.reserveOverridesByCycle[cycleKey][resId] = { ...curr, completed: !curr.completed };
    saveData();
    updateView();
    return;
  }
  const delResBtn = e.target.closest('.del-reserve-btn');
  if (delResBtn) {
    showConfirm('この確保枠を削除しますか？', () => {
      appData.v2Settings.monthlyReserves = appData.v2Settings.monthlyReserves.filter(
        (r) => String(r.id) !== String(delResBtn.dataset.id)
      );
      saveData();
      updateView();
    });
    return;
  }

  // Calendar toggle / edit
  const toggleCalBtn = e.target.closest('.toggle-cal-include-btn');
  if (toggleCalBtn && currentUser) {
    const ev = calendarEvents.find((c) => String(c.id) === String(toggleCalBtn.dataset.id));
    if (ev) await updateCalendarEventDoc(currentUser.uid, ev.id, { included: ev.included === false });
    return;
  }
  const editCalBtn = e.target.closest('.edit-cal-amount-btn');
  if (editCalBtn && currentUser) {
    const ev = calendarEvents.find((c) => String(c.id) === String(editCalBtn.dataset.id));
    if (ev) {
      const next = prompt(`「${ev.title}」の見込み出費（円）を入力してください`, String(ev.estimatedAmount || 0));
      if (next !== null) {
        const parsed = parseInt(next.replace(/,/g, ''), 10);
        if (!isNaN(parsed) && parsed >= 0) {
          await updateCalendarEventDoc(currentUser.uid, ev.id, { estimatedAmount: parsed, included: true });
        }
      }
    }
    return;
  }

  if (e.target.closest('#quick-sync-gas-btn') || e.target.closest('#manual-gas-sync-btn')) {
    runManualSync();
    return;
  }
  if (e.target.closest('#save-gas-url-btn')) {
    const url = document.getElementById('gas-url-input')?.value?.trim() || '';
    appData.v2Settings.gasWebAppUrl = url;
    setGasWebAppUrl(url);
    await saveData();
    showAlert('GAS WebアプリURLを保存しました！');
    updateView();
    return;
  }

  // AI Gatekeeper
  const presetBtn = e.target.closest('.ai-preset-btn');
  if (presetBtn) {
    aiState.question = presetBtn.dataset.text || '';
    aiState.estimatedPrice = presetBtn.dataset.price || '';
    updateView();
    return;
  }
  if (e.target.closest('#ai-clear-image-btn')) {
    aiState.imagePreviewUrl = '';
    aiState.imageBase64 = '';
    aiState.imageMimeType = '';
    updateView();
    return;
  }
  if (e.target.closest('#ai-voice-btn')) {
    if (aiState.isRecording && aiState.recognition) {
      aiState.recognition.stop();
      aiState.isRecording = false;
      updateView();
      return;
    }
    aiState.errorMsg = '';
    aiState.isRecording = true;
    updateView();
    aiState.recognition = startVoiceRecognition({
      onInterim: (text) => {
        aiState.question = text;
        const ta = document.getElementById('ai-question-input');
        if (ta) ta.value = text;
      },
      onResult: (finalText) => { aiState.question = finalText; },
      onError: (msg) => { aiState.errorMsg = msg; aiState.isRecording = false; updateView(); },
      onEnd: () => { aiState.isRecording = false; updateView(); }
    });
    return;
  }
  if (e.target.closest('#ai-submit-btn')) {
    const qEl = document.getElementById('ai-question-input');
    const pEl = document.getElementById('ai-price-input');
    aiState.question = qEl ? qEl.value.trim() : aiState.question;
    aiState.estimatedPrice = pEl ? pEl.value.trim() : aiState.estimatedPrice;
    if (!aiState.question && !aiState.imageBase64) {
      aiState.errorMsg = '写真を撮るか、音声・テキストで買おうとしている物を教えてください。';
      updateView();
      return;
    }
    aiState.isLoading = true;
    aiState.errorMsg = '';
    updateView();
    try {
      const judgment = await askAiGatekeeper({
        appData,
        summary: getCurrentSummary(),
        question: aiState.question,
        estimatedPrice: aiState.estimatedPrice,
        imageBase64: aiState.imageBase64,
        imageMimeType: aiState.imageMimeType
      });
      aiState.result = judgment;
      if (aiState.ttsEnabled && judgment.spokenSummary) speakJapanese(judgment.spokenSummary);
    } catch (err) {
      aiState.errorMsg = err.message || 'AI判定中にエラーが発生しました';
    } finally {
      aiState.isLoading = false;
      updateView();
    }
    return;
  }

  const resistBtn = e.target.closest('#ai-resist-btn');
  if (resistBtn && currentUser) {
    const amount = parseInt(resistBtn.dataset.amount, 10) || 400;
    const itemName = resistBtn.dataset.item || '小さな贅沢';
    await addResistanceDoc(currentUser.uid, {
      id: generateUUID(),
      date: formatDate(new Date()),
      amount,
      itemName,
      createdAt: new Date().toISOString()
    });
    aiState.result = null;
    aiState.question = '';
    aiState.estimatedPrice = '';
    aiState.imagePreviewUrl = '';
    aiState.imageBase64 = '';
    showAlert(`ナイス判断！ ${formatCurrency(amount)} の小さな贅沢を撃退しました！\n-1万円目標に一歩前進です！`);
    updateView();
    return;
  }
  const buyAnywayBtn = e.target.closest('#ai-buy-anyway-btn');
  if (buyAnywayBtn) {
    const amount = parseInt(buyAnywayBtn.dataset.amount, 10) || 400;
    const itemName = buyAnywayBtn.dataset.item || '小さな贅沢';
    const convCat =
      appData.categories.find((c) => c.type === 'variable' && (c.name.includes('コンビニ') || c.name.includes('食費'))) ||
      appData.categories.find((c) => c.type === 'variable');
    appData.expenses.push({
      id: generateUUID(),
      date: formatDate(new Date()),
      categoryId: convCat ? convCat.id : 'unassigned',
      amount,
      type: 'variable',
      memo: itemName,
      isSmallTreat: true
    });
    await saveData();
    aiState.result = null;
    showAlert(`${formatCurrency(amount)} を「小さな贅沢」として記録しました。次回は撃退しよう！`);
    updateView();
    return;
  }
  const delResistBtn = e.target.closest('.del-resistance-btn');
  if (delResistBtn && currentUser) {
    await deleteResistanceDoc(currentUser.uid, delResistBtn.dataset.id);
    return;
  }

  // Quick Entry chips & types
  const typeBtn = e.target.closest('.transaction-type-btn');
  if (typeBtn) { currentTransactionType = typeBtn.dataset.type; selectedVariableCategoryId = null; updateView(); return; }

  const chipBtn = e.target.closest('.chip-btn');
  if (chipBtn) {
    selectedVariableCategoryId = chipBtn.dataset.id;
    document.querySelectorAll('#category-chips .chip-btn').forEach((btn) => {
      const isSelected = String(btn.dataset.id) === String(selectedVariableCategoryId);
      btn.className = `chip-btn px-3.5 py-2 rounded-full text-xs font-bold transition-colors ${
        isSelected
          ? currentTransactionType === 'expense'
            ? 'bg-slate-800 text-white shadow-md'
            : 'bg-blue-600 text-white shadow-md'
          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
      }`;
    });
    const hidden = document.getElementById('home-selected-category');
    if (hidden) hidden.value = selectedVariableCategoryId;
    return;
  }

  // History / Export / Edit / Delete
  if (e.target.closest('#export-csv-btn')) { exportCycleCSV(getCurrentSummary(), getCategoryName); return; }
  if (e.target.closest('#export-md-btn')) { exportCycleMarkdown(getCurrentSummary(), getCategoryName); return; }

  const editExpBtn = e.target.closest('.edit-exp-btn');
  if (editExpBtn) {
    modalState.editExp = { isOpen: true, expId: editExpBtn.dataset.id, source: editExpBtn.dataset.source || 'manual' };
    renderModals();
    return;
  }
  if (e.target.closest('#close-edit-exp-btn')) { modalState.editExp = { isOpen: false, expId: null, source: 'manual' }; renderModals(); return; }

  const delExpBtn = e.target.closest('.del-exp-btn');
  if (delExpBtn) {
    const expId = delExpBtn.dataset.id;
    const source = delExpBtn.dataset.source || 'manual';
    showConfirm('この記録を削除しますか？', async () => {
      if (source === 'gmail_visa' && currentUser) {
        await updateAutoExpenseDoc(currentUser.uid, expId, { is_deleted: true });
      } else {
        appData.expenses = appData.expenses.map((exp) =>
          String(exp.id) === String(expId) ? { ...exp, is_deleted: true } : exp
        );
        await saveData();
      }
      updateView();
    });
    return;
  }

  // Settings buttons
  if (e.target.closest('#save-budget-btn')) {
    appData.budget.monthly = Number(document.getElementById('budget-month-input')?.value) || 0;
    await saveData();
    showAlert('基準予算を保存しました');
    updateView();
    return;
  }
  if (e.target.closest('#trigger-csv-import-btn')) { document.getElementById('csv-file-input')?.click(); return; }
  if (e.target.closest('#close-csv-modal')) { modalState.importCsv = { isOpen: false, items: [] }; renderModals(); return; }
  if (e.target.closest('#exec-csv-import-btn')) {
    const selected = modalState.importCsv.items.filter((i) => i.selected);
    if (!selected.length) { showAlert('登録する項目が選択されていません'); return; }
    selected.forEach((item) => {
      appData.expenses.push({
        id: generateUUID(),
        date: item.date,
        categoryId: item.categoryId === 'unassigned' ? 'unassigned' : Number(item.categoryId),
        amount: item.amount,
        type: 'variable',
        paymentMethod: 'card',
        memo: item.name + (item.memo ? ` (${item.memo})` : ''),
        cycleKey: item.cycleKey
      });
    });
    await saveData();
    modalState.importCsv = { isOpen: false, items: [] };
    showAlert(`${selected.length}件を登録しました！`);
    updateView();
    return;
  }

  const openDelCat = e.target.closest('.open-del-cat-btn');
  if (openDelCat) { modalState.deleteCat = { isOpen: true, catId: openDelCat.dataset.id }; renderModals(); return; }
  if (e.target.closest('#close-cat-modal-btn')) { modalState.deleteCat = { isOpen: false, catId: null }; renderModals(); return; }
  if (e.target.closest('#exec-del-cat-btn')) {
    const targetId = String(modalState.deleteCat.catId);
    const transferId = document.getElementById('transfer-cat-select')?.value || '';
    appData.expenses = appData.expenses.map((exp) =>
      String(exp.categoryId) === targetId ? { ...exp, categoryId: transferId ? Number(transferId) : 'unassigned' } : exp
    );
    appData.categories = appData.categories.filter((c) => String(c.id) !== targetId);
    await saveData();
    modalState.deleteCat = { isOpen: false, catId: null };
    updateView();
    return;
  }

  if (e.target.closest('#toggle-fixed-form-btn')) { showFixedForm = true; updateView(); return; }
  if (e.target.closest('#cancel-fixed-form-btn')) { showFixedForm = false; updateView(); return; }
  const delFixed = e.target.closest('.del-fixed-btn');
  if (delFixed) {
    showConfirm('この固定費を削除しますか？', () => {
      appData.fixedCosts = appData.fixedCosts.filter((fc) => String(fc.id) !== String(delFixed.dataset.id));
      saveData();
      updateView();
    });
    return;
  }

  const editSt = e.target.closest('.edit-special-btn');
  if (editSt) { modalState.editSpecial = { isOpen: true, stId: editSt.dataset.id }; renderModals(); return; }
  if (e.target.closest('#close-edit-st-btn')) { modalState.editSpecial = { isOpen: false, stId: null }; renderModals(); return; }
  const delSt = e.target.closest('.del-special-btn');
  if (delSt) {
    showConfirm('この特別収支を削除しますか？', () => {
      appData.specialTransactions = appData.specialTransactions.filter((s) => String(s.id) !== String(delSt.dataset.id));
      saveData();
      updateView();
    });
    return;
  }

  if (e.target.closest('#confirm-cancel-btn')) { modalState.confirm = { isOpen: false, message: '', onConfirm: null }; renderModals(); return; }
  if (e.target.closest('#confirm-ok-btn')) {
    const fn = modalState.confirm.onConfirm;
    modalState.confirm = { isOpen: false, message: '', onConfirm: null };
    renderModals();
    if (fn) await fn();
    return;
  }
  if (e.target.closest('#alert-ok-btn')) { modalState.alert = { isOpen: false, message: '' }; renderModals(); return; }
});

// --- Global Submit Listeners ---
document.body.addEventListener('submit', async (e) => {
  e.preventDefault();

  if (e.target.id === 'home-expense-form') {
    const amount = parseInt(document.getElementById('home-amount').value, 10);
    const memo = document.getElementById('home-memo').value.trim();
    if (isNaN(amount) || amount <= 0) return;
    if (!selectedVariableCategoryId) {
      showAlert('カテゴリを選択してください');
      return;
    }
    const category = appData.categories.find((c) => String(c.id) === String(selectedVariableCategoryId));
    appData.expenses.push({
      id: generateUUID(),
      date: formatDate(new Date()),
      categoryId: category ? category.id : selectedVariableCategoryId,
      amount,
      type: category ? category.type : currentTransactionType,
      paymentMethod: currentTransactionType === 'expense' ? quickPaymentMethod : 'cash',
      memo,
      ...(currentTransactionType === 'expense' && quickSmallTreatFlag ? { isSmallTreat: true } : {})
    });
    selectedVariableCategoryId = null;
    quickSmallTreatFlag = false;
    await saveData();
    updateView();
    return;
  }

  if (e.target.id === 'add-salary-form') {
    const monthKey = document.getElementById('sal-month').value;
    const baseNet = parseInt(document.getElementById('sal-base').value, 10) || 0;
    const overtimeNet = parseInt(document.getElementById('sal-overtime').value, 10) || 0;
    const bonusNet = parseInt(document.getElementById('sal-bonus').value, 10) || 0;
    const note = document.getElementById('sal-note').value.trim();
    if (!monthKey) return;
    appData.v2Settings.salaryRecords.push({
      id: generateUUID(),
      monthKey,
      baseNet,
      overtimeNet,
      bonusNet,
      note,
      createdAt: new Date().toISOString()
    });
    modalState.salary.isOpen = false;
    await saveData();
    showAlert(
      `${monthKey} の給料を記録しました！\n基本給: ${formatCurrency(baseNet)}\n残業・手当（聖域バッファ加算）: +${formatCurrency(overtimeNet + bonusNet)}`
    );
    updateView();
    return;
  }

  if (e.target.id === 'income-profile-form') {
    appData.v2Settings.incomeProfile = {
      baseSalaryNet: parseInt(document.getElementById('prof-base-salary').value, 10) || 0,
      preemptiveSavings: parseInt(document.getElementById('prof-preemptive-savings').value, 10) || 0,
      overtimeBufferTarget: parseInt(document.getElementById('prof-buffer-target').value, 10) || 200000
    };
    await saveData();
    showAlert('基本給オンリー防衛ラインを保存しました！');
    updateView();
    return;
  }

  if (e.target.id === 'edit-expense-form') {
    const id = document.getElementById('edit-exp-id').value;
    const source = document.getElementById('edit-exp-source').value;
    const amount = parseInt(document.getElementById('edit-exp-amount').value, 10);
    const date = document.getElementById('edit-exp-date').value;
    const memo = document.getElementById('edit-exp-memo').value;
    const catEl = document.getElementById('edit-exp-cat');
    const treatEl = document.getElementById('edit-exp-treat');
    if (isNaN(amount) || !date) return;

    const c = getCycle(date);
    if (source === 'gmail_visa' && currentUser) {
      await updateAutoExpenseDoc(currentUser.uid, id, {
        amount,
        date,
        memo,
        cycleKey: c.v1Key,
        ...(catEl ? { categoryId: catEl.value === 'unassigned' ? 'unassigned' : Number(catEl.value) || catEl.value } : {}),
        ...(treatEl ? { isSmallTreat: treatEl.checked } : {})
      });
    } else {
      const idx = appData.expenses.findIndex((exp) => String(exp.id) === String(id));
      if (idx !== -1) {
        const old = appData.expenses[idx];
        const next = {
          ...old,
          id: generateUUID(),
          amount,
          date,
          memo,
          cycleKey: c.v1Key,
          ...(catEl ? { categoryId: catEl.value === 'unassigned' ? 'unassigned' : Number(catEl.value) || catEl.value } : {}),
          ...(treatEl ? { isSmallTreat: treatEl.checked } : {})
        };
        appData.expenses[idx].is_deleted = true;
        appData.expenses.push(next);
        await saveData();
      }
    }
    modalState.editExp = { isOpen: false, expId: null, source: 'manual' };
    updateView();
    return;
  }

  if (e.target.id === 'add-reserve-form') {
    const name = document.getElementById('new-reserve-name').value.trim();
    const budget = parseInt(document.getElementById('new-reserve-budget').value, 10);
    const kwStr = document.getElementById('new-reserve-keywords').value;
    if (!name || isNaN(budget)) return;
    const keywords = kwStr.split(/[、,]/).map((s) => s.trim()).filter(Boolean);
    appData.v2Settings.monthlyReserves.push({
      id: `res_${Date.now()}`,
      name,
      budget,
      keywords: keywords.length ? keywords : [name],
      icon: 'bookmark',
      enabled: true
    });
    await saveData();
    updateView();
    return;
  }

  if (e.target.classList.contains('add-category-form')) {
    const type = e.target.dataset.type;
    const name = e.target.querySelector('.new-cat-name').value.trim();
    if (!name) return;
    appData.categories.push({ id: Date.now(), name, type, groupId: 'g3' });
    await saveData();
    updateView();
    return;
  }

  if (e.target.id === 'add-fixed-form') {
    const name = document.getElementById('new-fixed-name').value.trim();
    const amount = parseInt(document.getElementById('new-fixed-amount').value, 10);
    const day = parseInt(document.getElementById('new-fixed-day').value, 10);
    if (!name || isNaN(amount) || isNaN(day)) return;
    appData.fixedCosts.push({ id: generateUUID(), name, amount, withdrawalDay: day });
    showFixedForm = false;
    await saveData();
    updateView();
    return;
  }

  if (e.target.id === 'add-special-form') {
    const year = parseInt(document.getElementById('st-year').value, 10);
    const month = parseInt(document.getElementById('st-month').value, 10);
    const type = document.getElementById('st-type').value;
    const name = document.getElementById('st-name').value.trim();
    const amount = parseInt(document.getElementById('st-amount').value, 10);
    const memo = document.getElementById('st-memo').value.trim();
    if (!name || isNaN(amount)) return;
    appData.specialTransactions.push({ id: generateUUID(), year, month, type, name, amount, memo });
    await saveData();
    updateView();
    return;
  }

  if (e.target.id === 'edit-special-form') {
    const id = document.getElementById('edit-st-id').value;
    const idx = appData.specialTransactions.findIndex((s) => String(s.id) === String(id));
    if (idx !== -1) {
      appData.specialTransactions[idx] = {
        ...appData.specialTransactions[idx],
        year: parseInt(document.getElementById('edit-st-year').value, 10),
        month: parseInt(document.getElementById('edit-st-month').value, 10),
        type: document.getElementById('edit-st-type').value,
        name: document.getElementById('edit-st-name').value.trim(),
        amount: parseInt(document.getElementById('edit-st-amount').value, 10),
        memo: document.getElementById('edit-st-memo').value.trim()
      };
      await saveData();
    }
    modalState.editSpecial = { isOpen: false, stId: null };
    updateView();
    return;
  }

  // Todo Add + Auto-sync to Todoist via GAS!
  if (e.target.id === 'add-todo-form') {
    const text = document.getElementById('new-todo-text').value.trim();
    const dueString = document.getElementById('new-todo-due')?.value || '';
    if (!text) return;

    const newItem = { id: generateUUID(), text, dueString, todoistId: '' };
    appData.todoList.push(newItem);
    await saveData();
    updateView();

    if (getGasWebAppUrl(appData)) {
      try {
        const res = await todoistAddTask(appData, { content: text, dueString });
        if (res.todoistId) {
          const target = appData.todoList.find((t) => t.id === newItem.id);
          if (target) {
            target.todoistId = String(res.todoistId);
            await saveData();
            updateView();
          }
        }
      } catch (err) {
        console.warn('Todoist sync error:', err.message);
      }
    }
  }
});

// --- Global Change Listeners ---
document.body.addEventListener('change', async (e) => {
  if (e.target.id === 'ai-camera-input') {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      aiState.imagePreviewUrl = compressed.dataUrl;
      aiState.imageBase64 = compressed.base64;
      aiState.imageMimeType = compressed.mimeType;
      aiState.errorMsg = '';
    } catch (err) {
      aiState.errorMsg = err.message;
    }
    e.target.value = '';
    updateView();
    return;
  }

  if (e.target.id === 'ai-tts-toggle') { aiState.ttsEnabled = e.target.checked; return; }

  if (e.target.id === 'cycle-select') {
    const [y, m] = e.target.value.split('-').map(Number);
    viewCycleDate = getCycleFromYearMonth(y, m);
    updateView();
    return;
  }

  if (e.target.id === 'toggle-fixed-chart') { includeFixedCostsInChart = e.target.checked; updateView(); return; }

  if (e.target.id === 'toggle-mom-diff') {
    showMoMDiff = e.target.checked;
    appData.settings.showMoMDiff = showMoMDiff;
    await saveData();
    updateView();
    return;
  }

  if (e.target.id === 'csv-file-input') {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.readAsText(file, 'Shift_JIS');
    reader.onload = (evt) => {
      const summary = getCurrentSummary();
      modalState.importCsv = {
        isOpen: true,
        items: parseVpassCsvText(evt.target.result, appData, summary.allExpenses)
      };
      e.target.value = '';
      renderModals();
    };
    return;
  }

  if (e.target.classList.contains('csv-item-check')) {
    const item = modalState.importCsv.items.find((i) => i.id === e.target.dataset.id);
    if (item) item.selected = e.target.checked;
    const countEl = document.getElementById('csv-selected-count');
    if (countEl) countEl.textContent = String(modalState.importCsv.items.filter((i) => i.selected).length);
    return;
  }
  if (e.target.id === 'csv-check-all') {
    const checked = e.target.checked;
    modalState.importCsv.items.forEach((i) => { i.selected = checked ? !i.isDuplicate : false; });
    renderModals();
    return;
  }
  if (e.target.classList.contains('csv-item-cat-select')) {
    const item = modalState.importCsv.items.find((i) => i.id === e.target.dataset.id);
    if (item) item.categoryId = e.target.value;
    return;
  }

  // Todo Complete -> Auto-close on Todoist too!
  if (e.target.classList.contains('todo-check')) {
    const id = e.target.dataset.id;
    const targetTodo = appData.todoList.find((t) => String(t.id) === String(id));
    const el = document.getElementById(`todo-item-${id}`);
    if (el) el.classList.add('opacity-0', 'scale-95');

    setTimeout(async () => {
      appData.todoList = appData.todoList.filter((t) => String(t.id) !== String(id));
      await saveData();
      updateView();
      if (targetTodo?.todoistId && getGasWebAppUrl(appData)) {
        todoistCloseTask(appData, targetTodo.todoistId).catch((err) =>
          console.warn('Todoist close failed:', err.message)
        );
      }
    }, 220);
  }
});

// --- Auth & Real-time Firestore Boot ---
onAuthStateChanged(auth, async (user) => {
  const loginScreen = document.getElementById('login-screen');
  const appContainer = document.getElementById('app-container');
  const loginError = document.getElementById('login-error');

  if (unsubscribeAll) { unsubscribeAll(); unsubscribeAll = null; }

  if (user) {
    if (!isAllowedUser(user)) {
      await logoutUser();
      if (loginError) {
        loginError.textContent = 'このアカウントは許可されていません（専用UID以外のアクセスを拒否しました）';
        loginError.classList.remove('hidden');
      }
      return;
    }

    if (loginError) loginError.classList.add('hidden');
    currentUser = user;
    loginScreen.classList.add('hidden');
    appContainer.classList.remove('hidden');

    unsubscribeAll = subscribeUserData(user.uid, {
      onMainDoc: (snap) => {
        if (snap.exists()) {
          appData = snap.data();
          sanitizeAppData();
          checkAutoFixedCosts();
          updateView();
        } else {
          appData = JSON.parse(JSON.stringify(initialData));
          sanitizeAppData();
          updateView();
          showAlert('データが見つかりません。誤上書きを防ぐため自動保存を停止しています。');
        }
      },
      onAutoExpenses: (items) => { autoExpenses = items; if (appData) updateView(); },
      onCalendarEvents: (items) => { calendarEvents = items; if (appData) updateView(); },
      onSavedResistances: (items) => { savedResistances = items; if (appData) updateView(); },
      onError: (source, err) => {
        console.error(`Firestore [${source}] error:`, err);
        if (source === 'main') {
          appContainer.innerHTML = `
            <div class="flex flex-col items-center justify-center h-full bg-gray-50 p-6 text-center">
              <i data-lucide="alert-triangle" class="w-12 h-12 text-rose-500 mb-3"></i>
              <h2 class="text-lg font-bold text-gray-800 mb-2">データ読み込みエラー</h2>
              <p class="text-xs text-gray-600 mb-5">データ破損を防ぐため安全停止しました。Firestoreルールまたは通信状況を確認してください。</p>
              <button onclick="window.location.reload()" class="bg-emerald-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold">再読み込み</button>
            </div>`;
          refreshIcons();
        }
      }
    });
  } else {
    currentUser = null;
    appData = null;
    autoExpenses = [];
    calendarEvents = [];
    savedResistances = [];
    loginScreen.classList.remove('hidden');
    appContainer.classList.add('hidden');
    refreshIcons();
  }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

refreshIcons();
