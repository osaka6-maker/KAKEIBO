import {
  DEFAULT_INCOME_PROFILE,
  DEFAULT_MONTHLY_RESERVES,
  getGasWebAppUrl,
  setGasWebAppUrl
} from './config.js';
import {
  buildAutoClassifySuggestions,
  buildMocchiRemarkPool,
  computeCockpitSummary,
  computeCycleCalendarData,
  escapeHTML,
  formatCurrency,
  formatDate,
  generateUUID,
  getCategoryStyle,
  getCycle,
  getCycleFromYearMonth,
  getPendingAutoReviews,
  isShoppingListTodo,
  pickFreshMocchiRemark,
  SHOPPING_TAG
} from './cycle.js';
import {
  addResistanceDoc,
  auth,
  deleteResistanceDoc,
  deleteWidgetFeedDoc,
  getWidgetFeedUrl,
  isAllowedUser,
  loginWithGoogle,
  logoutUser,
  onAuthStateChanged,
  saveMainDoc,
  saveWidgetFeedDoc,
  saveWidgetSummaryDoc,
  subscribeUserData,
  updateAutoExpenseDoc,
  updateCalendarEventDoc
} from './firebase.js';
import {
  askAiGatekeeper,
  askMocchiBonusPlan,
  compressImageFile,
  speakJapanese,
  startVoiceRecognition,
  todoistAddTask,
  todoistCloseTask,
  todoistPullTasks,
  triggerGasSync
} from './ai-gatekeeper.js';
import {
  exportCycleCSV,
  exportCycleMarkdown,
  parseVpassCsvText,
  readCsvFileAutoEncoding
} from './export.js';
import { buildDefaultBonusPlan, computeFurusatoLimit2026, extractPayslipFromPdfFile } from './payslip.js';
import { renderMascotSVG } from './mascot.js';
import { renderHomeHTML, renderMocchiConsultPanelHTML } from './ui-home.js';
import { renderCalendarHTML } from './ui-calendar.js';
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
    { id: 6, name: '光熱費', type: 'variable', groupId: 'g2' },
    { id: 7, name: '交際費', type: 'variable', groupId: 'g2' },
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
let hasAutoPromptedVisaReview = false;

let activeTab = window.location.hash === '#calendar' ? 'calendar' : window.location.hash === '#todo' ? 'todo' : 'home';
let pendingRouteHash = window.location.hash || '';
let viewCycleDate = new Date();
let selectedCalendarDate = formatDate(new Date());
let includeFixedCostsInChart = false;
let showMoMDiff = true;
let isSyncing = false;
let isGasSyncing = false;
let isTodoistSyncing = false;
let lastTodoistAutoSyncAt = 0;
let lastWidgetSyncHash = '';
let lastWidgetSyncAtLabel = '';
let lastSeenDateStr = formatDate(new Date());
let isCreatingWidgetToken = false;
let isFilePickerOpen = false;
let currentMocchiComment = null;
let mocchiBubbleVisible = true;
let mocchiAutoHideTimer = null;

const LAST_MOCCHI_LINE_KEY = 'kakeibo_last_mocchi_line';

const scheduleMocchiBubbleAutoHide = () => {
  if (mocchiAutoHideTimer) clearTimeout(mocchiAutoHideTimer);
  mocchiAutoHideTimer = setTimeout(() => {
    if (aiState.isLoading || aiState.isRecording || aiState.result) return;
    mocchiBubbleVisible = false;
    const el = document.getElementById('mocchi-bubble-wrap');
    if (el) {
      el.style.opacity = '0';
      setTimeout(() => {
        if (!mocchiBubbleVisible && activeTab === 'home') updateView();
      }, 450);
    }
  }, 7000);
};

const refreshMocchiComment = (summaryOverride = null) => {
  if (!appData) return;
  const summary = summaryOverride || getCurrentSummary();
  const calData = computeCycleCalendarData({
    cycle: summary.cycle,
    cycleExpenses: summary.cycleExpenses,
    calendarEvents,
    todayInput: new Date()
  });
  const pool = buildMocchiRemarkPool({
    summary,
    calData,
    todoList: appData.todoList || [],
    categories: appData.categories || [],
    now: new Date()
  });
  let prev = currentMocchiComment?.text || '';
  try {
    prev = prev || localStorage.getItem(LAST_MOCCHI_LINE_KEY) || '';
  } catch {
    // Ignore storage errors
  }
  const picked = pickFreshMocchiRemark({ pool, previousLine: prev });
  currentMocchiComment = picked;
  mocchiBubbleVisible = true;
  scheduleMocchiBubbleAutoHide();
  try {
    localStorage.setItem(LAST_MOCCHI_LINE_KEY, picked.text);
  } catch {
    // Ignore storage errors
  }
};

const yearlyState = {
  year: new Date().getFullYear(),
  subTab: 'trend'
};

const bonusUiState = {
  isRecording: false,
  isLoading: false,
  draftWishes: null,
  recognition: null,
  activePlanId: null,
  chartView: 'budget'
};

const quickAddState = {
  isOpen: false,
  type: 'expense',
  categoryId: null,
  paymentMethod: 'card',
  isSmallTreat: false,
  date: formatDate(new Date()),
  settlingCalEventId: null
};

const aiState = {
  question: '',
  photoTag: '',
  estimatedPrice: '',
  imagePreviewUrl: '',
  imageBase64: '',
  imageMimeType: '',
  isRecording: false,
  isLoading: false,
  ttsEnabled: false,
  result: null,
  errorMsg: '',
  recognition: null,
  voiceSessionHandled: false,
  voiceStopFallbackTimer: null
};

const modalState = {
  confirm: { isOpen: false, message: '', onConfirm: null },
  alert: { isOpen: false, message: '' },
  infoHelp: { isOpen: false, title: '', body: '' },
  editExp: { isOpen: false, expId: null, source: 'manual' },
  editCalEvent: { isOpen: false, eventId: null },
  editFixed: { isOpen: false, fixedId: null },
  payslipImport: { isOpen: false, items: [], updateBaseSalary: true },
  autoClassify: { isOpen: false, scope: 'all', items: [] },
  editSpecial: { isOpen: false, stId: null },
  deleteCat: { isOpen: false, catId: null },
  importCsv: { isOpen: false, items: [], filter: 'new' },
  salary: { isOpen: false },
  budgetMode: { isOpen: false },
  visaReview: { isOpen: false, categoryDrafts: {} },
  quickAi: { isOpen: false },
  bonusUsage: { isOpen: false, itemId: null }
};

const INFO_HELP_TOPICS = {
  base_salary: {
    title: '残業ゼロ時の基本給手取り（月額）',
    body: '残業代や休日出勤手当を一切含まない、基本給だけの手取り額を入力します。\n\nここを生活の基準にすることで、「来月は残業代が入るはず」という見込み買いを防ぎ、残業が少ない月でも赤字にならない家計を作れます。'
  },
  preemptive_savings: {
    title: '先取り貯蓄（月額）',
    body: '残業ゼロの基本給から、毎月ぜったいに先に貯金や投資へ回す金額です。\n\n【生活費の上限の計算式】\n基本給手取り − 毎月の固定費 − 先取り貯蓄 ＝ 今月使っていい変動費の上限'
  },
  buffer_target: {
    title: '前払い目標額',
    body: 'クレジットカードの引き落としに怯えず、1ヶ月分の生活費を丸ごと手元にストックしておくための目標額です（目安：手取り1ヶ月分）。\n\n残業代やボーナスを生活費に混ぜずこのクッションへ貯めていくと、「来月の給料で今月のカード代を払う」自転車操業から完全に抜け出せます。'
  },
  overtime_buffer: {
    title: '残業代貯蓄（1ヶ月前払いクッション）',
    body: '給料記録で入力した「残業代」と「手当・賞与」の累計です。\n\n生活費とは切り離して貯めておき、前払い目標額の100%達成を目指します。'
  },
  furusato: {
    title: 'ふるさと納税 上限目安（令和8年・独身）',
    body: '令和8年（2026年）の税制（給与所得控除 最低74万円・所得税基礎控除 104万円・住民税基礎控除 43万円）にもとづき、給与明細PDFの「年間源泉対象額」「年間社会保険料」から自己負担2,000円で収まる上限額を算出しています。\n\n・1〜11月分のみ読込時は累計を12ヶ月換算して推定します。\n・12月分（または1年分）を読み込むと年間確定ベースに切り替わります。\n・安全上限は理論上限から余裕を2,000円差し引いた1,000円単位の目安です。'
  }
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
      g3: { name: 'その他', color: 'bg-slate-400' },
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
  if (!appData.v2Settings.furusatoConfig) {
    appData.v2Settings.furusatoConfig = { estimatedAnnualBonus: 0, otherDeductions: 0, donatedThisYear: 0 };
  }
  if (!appData.v2Settings.averageConfig) {
    appData.v2Settings.averageConfig = { excludeCycles: [], includeCycles: [] };
  }
  if (!appData.v2Settings.reviewedAutoExpenseIds) {
    appData.v2Settings.reviewedAutoExpenseIds = {};
  }
  if (!appData.v2Settings.budgetMode) {
    appData.v2Settings.budgetMode = 'base_salary';
  }
  if (!Array.isArray(appData.v2Settings.bonusPlans)) {
    if (appData.v2Settings.bonusPlan && Array.isArray(appData.v2Settings.bonusPlan.items)) {
      const legacy = appData.v2Settings.bonusPlan;
      const now = new Date();
      appData.v2Settings.bonusPlans = [
        {
          id: legacy.id || generateUUID(),
          label: legacy.label || `${now.getFullYear()}年${now.getMonth() + 1}月 賞与`,
          date: legacy.date || formatDate(now),
          totalAmount: Number(legacy.totalAmount) || 0,
          headline: legacy.headline || '',
          rule: legacy.rule || '',
          wishes: legacy.wishes || '',
          items: legacy.items.map((it) => ({
            ...it,
            usages: Array.isArray(it.usages) ? it.usages : []
          })),
          updatedAt: legacy.updatedAt || new Date().toISOString()
        }
      ];
    } else {
      appData.v2Settings.bonusPlans = [];
    }
  } else {
    appData.v2Settings.bonusPlans.forEach((p) => {
      if (!Array.isArray(p.items)) p.items = [];
      p.items.forEach((it) => {
        if (!Array.isArray(it.usages)) it.usages = [];
      });
    });
  }
  if (!bonusUiState.activePlanId && appData.v2Settings.bonusPlans.length > 0) {
    bonusUiState.activePlanId = appData.v2Settings.bonusPlans[0].id;
  }
  if (appData.v2Settings.gasWebAppUrl) {
    setGasWebAppUrl(appData.v2Settings.gasWebAppUrl);
  }
};

const getActiveBonusPlan = () => {
  const plans = appData?.v2Settings?.bonusPlans || [];
  if (!plans.length) return null;
  return plans.find((p) => String(p.id) === String(bonusUiState.activePlanId)) || plans[0];
};

const syncLegacyBonusPlan = () => {
  if (!appData?.v2Settings) return;
  const active = getActiveBonusPlan();
  if (active) appData.v2Settings.bonusPlan = active;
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
    syncPixelWidgetSummary(getCurrentSummary(), true).catch(() => {});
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
    ? '<i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-slate-400 animate-spin"></i>'
    : '<span class="w-2 h-2 rounded-full bg-emerald-500 inline-block" title="同期済"></span>';
  refreshIcons();
};

const getNextCycle = (cycle) => {
  let y = cycle.year;
  let m = cycle.month + 1;
  if (m > 12) {
    m = 1;
    y += 1;
  }
  return getCycle(getCycleFromYearMonth(y, m));
};

const checkAutoFixedCosts = () => {
  if (!appData?.fixedCosts?.length) return;
  const realCycle = getCycle(new Date());
  const cycleKey = realCycle.v1Key;
  const cycleIsoKey = realCycle.key;
  let fixedDefChanged = false;
  const toAdd = [];

  appData.fixedCosts.forEach((fc) => {
    // Promote scheduled next-month amount change once we reach or pass its effective cycle
    if (fc.scheduledAmount != null && fc.scheduledFromCycle && cycleIsoKey >= fc.scheduledFromCycle) {
      fc.amount = Number(fc.scheduledAmount);
      delete fc.scheduledAmount;
      delete fc.scheduledFromCycle;
      fixedDefChanged = true;
    }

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

  if (toAdd.length > 0 || fixedDefChanged) {
    if (toAdd.length > 0) appData.expenses = [...appData.expenses, ...toAdd];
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

const getPendingVisaStatus = () => {
  if (!appData) return { pending: [], autoSkippedDuplicateCount: 0 };
  return getPendingAutoReviews(
    appData.expenses,
    autoExpenses,
    appData.v2Settings?.reviewedAutoExpenseIds || {}
  );
};

const maybeOpenStartupVisaReview = () => {
  if (hasAutoPromptedVisaReview || !appData || !autoExpenses.length) return;
  const { pending } = getPendingVisaStatus();
  if (pending.length > 0) {
    hasAutoPromptedVisaReview = true;
    modalState.visaReview.isOpen = true;
    modalState.visaReview.categoryDrafts = {};
    pending.forEach((p) => {
      modalState.visaReview.categoryDrafts[p.id] = String(p.categoryId ?? 'unassigned');
    });
    renderModals();
  }
};

const generateWidgetFeedToken = () => {
  const bytes = new Uint8Array(16);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

const getRealtimeCurrentCycleSummary = () =>
  computeCockpitSummary({
    appData,
    autoExpenses,
    calendarEvents,
    savedResistances,
    targetDate: new Date()
  });

const syncPixelWidgetSummary = async (summary, force = false) => {
  if (!currentUser || !appData) return;
  const targetSummary = summary?.daysInfo?.isCurrentCycle ? summary : getRealtimeCurrentCycleSummary();
  let tokenCreated = false;
  if (!appData.v2Settings.widgetFeedToken || String(appData.v2Settings.widgetFeedToken).length < 24) {
    if (isCreatingWidgetToken) return;
    isCreatingWidgetToken = true;
    appData.v2Settings.widgetFeedToken = generateWidgetFeedToken();
    tokenCreated = true;
  }
  const feedToken = appData.v2Settings.widgetFeedToken;
  const now = new Date();
  const remainingInt = Math.round(targetSummary.trueRemaining);
  const dailyInt = Math.round(targetSummary.dailyAllowance);
  const daysLeftInt = Math.max(0, Math.min(35, Math.round(Number(targetSummary.daysInfo.daysLeft) || 0)));
  const updatedAtLabel = `${now.getMonth() + 1}/${now.getDate()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const payload = {
    cycleLabel: targetSummary.cycle.label,
    remainingFree: remainingInt,
    dailyAllowance: dailyInt,
    daysLeft: daysLeftInt,
    reservesRemaining: Math.round(targetSummary.reserves.totalRemaining),
    calendarUpcoming: Math.round(targetSummary.calendar.inCycleTotal),
    cardSpentTotal: Math.round(targetSummary.defense.cardSpentTotal),
    smallTreatsCount: targetSummary.smallTreats.cycleCount,
    smallTreatsTotal: Math.round(targetSummary.smallTreats.cycleTotal),
    savedThisMonth: Math.round(targetSummary.savedResistedTotal),
    status: targetSummary.status,
    updatedAt: updatedAtLabel
  };

  const hash = JSON.stringify({ ...payload, updatedAt: '', feedToken });
  if (!force && !tokenCreated && hash === lastWidgetSyncHash) return;
  lastWidgetSyncHash = hash;
  saveWidgetSummaryDoc(currentUser.uid, payload).catch(() => {});

  const feedPayload = {
    cycleLabel: String(payload.cycleLabel || '今月度'),
    remainingFree: remainingInt,
    remainingFreeText: remainingInt.toLocaleString('ja-JP'),
    dailyAllowance: dailyInt,
    dailyAllowanceText: dailyInt.toLocaleString('ja-JP'),
    daysLeft: daysLeftInt,
    status: payload.status,
    updatedAt: updatedAtLabel
  };
  try {
    await saveWidgetFeedDoc(currentUser.uid, feedToken, feedPayload);
    lastWidgetSyncAtLabel = updatedAtLabel;
  } catch (err) {
    console.warn('Widget feed sync failed:', err?.message || err);
  }
  if (tokenCreated) {
    try {
      await saveMainDoc(currentUser.uid, appData);
    } finally {
      isCreatingWidgetToken = false;
    }
  }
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
    <div class="flex items-center gap-3">
      <div class="flex items-center gap-1.5">
        <h1 class="font-bold text-base text-[#111827] tracking-tight">KAKEIBO</h1>
        <div id="header-sync-status" class="flex items-center justify-center"></div>
      </div>
      <button type="button" class="nav-btn inline-flex items-center gap-1 text-xs font-medium px-2 py-1.5 rounded-lg transition-colors ${
        activeTab === 'todo'
          ? 'text-[#0A6C3B] bg-[#EFF7F2]'
          : 'text-[#6B7280] hover:text-[#111827]'
      }" data-tab="todo">
        <i data-lucide="list-todo" class="w-4 h-4"></i>
        <span>リスト</span>
      </button>
    </div>
    <div class="flex items-center gap-1">
      <div class="relative">
        <select id="cycle-select" class="text-sm font-semibold bg-white shadow-xs pl-3 pr-7 py-1.5 rounded-xl text-[#111827] appearance-none outline-none cursor-pointer focus:ring-2 focus:ring-[#0A6C3B] transition-colors">${optionsHTML}</select>
        <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-[#9CA3AF] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none"></i>
      </div>
      <button type="button" class="nav-btn w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
        activeTab === 'settings' ? 'text-[#0A6C3B] bg-[#EFF7F2]' : 'text-[#6B7280] hover:text-[#111827]'
      }" data-tab="settings" aria-label="設定">
        <i data-lucide="settings" class="w-[18px] h-[18px]"></i>
      </button>
    </div>`;
};

const renderNavHTML = () => {
  const items = [
    { id: 'home', label: 'ホーム', icon: 'home' },
    { id: 'calendar', label: 'カレンダー', icon: 'calendar-days' },
    { id: 'quick_add', label: '記録', icon: 'plus', isAction: true },
    { id: 'history', label: '明細', icon: 'list' },
    { id: 'yearly', label: '分析', icon: 'trending-up' }
  ];
  return items
    .map((item) => {
      if (item.isAction) {
        return `
          <div class="w-[24%] shrink-0"></div>
          <button type="button" id="nav-quick-add-btn" class="nav-dome-btn bg-[#0A6C3B] hover:bg-[#07532D] text-white flex items-center justify-center transition-transform" aria-label="収支を記録">
            <i data-lucide="plus" class="w-10 h-10 stroke-[2.4]"></i>
          </button>`;
      }
      const isActive = activeTab === item.id;
      return `
        <button class="nav-btn flex flex-col items-center justify-center w-[19%] py-1 transition-colors ${
          isActive ? 'text-[#0A6C3B]' : 'text-[#9CA3AF] hover:text-[#4B5563]'
        }" data-tab="${item.id}" aria-label="${item.label}">
          <i data-lucide="${item.icon}" class="w-5 h-5 mb-0.5"></i>
          <span class="text-xs font-medium">${item.label}</span>
        </button>`;
    })
    .join('');
};

const renderBudgetModeSheetHTML = () => {
  if (!modalState.budgetMode.isOpen || !appData) return '';
  const summary = getCurrentSummary();
  const currentMode = appData.v2Settings.budgetMode;

  const modes = [
    {
      id: 'base_salary',
      title: '基本給オンリー枠',
      amount: summary.defense.baseSalaryLivingCap,
      desc: `残業ゼロの基本給（${formatCurrency(summary.defense.baseSalaryNet)}）から固定費と先取り貯蓄を引いた上限。残業代を当てにしない暮らし向け。`
    },
    {
      id: 'goal',
      title: '月平均-1万円目標',
      amount: summary.goalBaseBudget,
      desc: `過去の有効な月平均（${formatCurrency(summary.historical.avgMonthlyVariable)}）から1万円引いた削減チャレンジ目標。`
    },
    {
      id: 'configured',
      title: '設定予算ベース',
      amount: summary.configuredMonthly,
      desc: '設定画面で自分が自由に決めた毎月の変動費予算をそのまま使います。'
    }
  ];

  return `
    <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/60 flex items-end justify-center z-50">
      <article class="bg-white w-full max-w-md rounded-t-3xl p-5 pb-safe shadow-2xl space-y-4">
        <header class="flex items-center justify-between">
          <div>
            <h3 class="text-lg font-bold text-slate-900">残高の計算基準をえらぶ</h3>
            <p class="text-xs text-slate-500 mt-0.5">ホーム画面の「あと使える金額」の元になる上限です</p>
          </div>
          <button type="button" id="close-budget-mode-sheet-btn" class="p-2 text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-5 h-5"></i></button>
        </header>
        <div class="space-y-2.5">
          ${modes
            .map((m) => {
              const active = currentMode === m.id;
              return `
                <button type="button" class="select-budget-mode-btn w-full text-left p-4 rounded-2xl border-2 transition-colors ${
                  active ? 'border-[#0b6e4f] bg-emerald-50/50' : 'border-slate-200 bg-white hover:bg-slate-50'
                }" data-mode="${m.id}">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-base font-bold text-slate-900">${m.title}</span>
                    <span class="num text-base font-bold ${active ? 'text-[#0b6e4f]' : 'text-slate-800'}">${formatCurrency(m.amount)}</span>
                  </div>
                  <p class="text-xs text-slate-600 mt-1.5 leading-relaxed">${m.desc}</p>
                </button>`;
            })
            .join('')}
        </div>
      </article>
    </div>`;
};

const renderVisaReviewModalHTML = () => {
  if (!modalState.visaReview.isOpen || !appData) return '';
  const { pending, autoSkippedDuplicateCount } = getPendingVisaStatus();
  if (pending.length === 0) return '';

  const rowsHTML = pending
    .map((item) => {
      const selectedCat = modalState.visaReview.categoryDrafts[item.id] ?? String(item.categoryId ?? 'unassigned');
      const catOptions =
        `<option value="unassigned">未分類</option>` +
        appData.categories
          .filter((c) => c.type === 'variable')
          .map(
            (c) =>
              `<option value="${c.id}" ${String(c.id) === String(selectedCat) ? 'selected' : ''}>${escapeHTML(c.name)}</option>`
          )
          .join('');

      return `
        <article class="p-4 border-b border-slate-100 space-y-2.5">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="text-xs text-slate-500 num">${escapeHTML(item.date)}</div>
              <div class="text-[15px] font-bold text-slate-900 truncate mt-0.5">${escapeHTML(item.merchant || item.memo || 'VISA利用')}</div>
            </div>
            <span class="num text-base font-bold text-slate-900 shrink-0">${formatCurrency(item.amount)}</span>
          </div>
          <div class="flex items-center gap-2">
            <select class="visa-review-cat-select flex-1 p-2.5 border border-slate-300 rounded-xl text-sm bg-slate-50 font-medium" data-id="${escapeHTML(item.id)}">
              ${catOptions}
            </select>
            <button type="button" class="visa-review-confirm-one px-3.5 py-2.5 rounded-xl bg-[#0b6e4f] text-white text-xs font-bold shrink-0" data-id="${escapeHTML(item.id)}">確定</button>
            <button type="button" class="visa-review-ignore-one px-3 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold shrink-0" data-id="${escapeHTML(item.id)}">手入力済</button>
          </div>
        </article>`;
    })
    .join('');

  return `
    <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/60 flex items-end sm:items-center justify-center z-50 sm:p-4">
      <article class="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden">
        <header class="p-5 border-b border-slate-200 flex items-start justify-between gap-2 shrink-0">
          <div>
            <h3 class="text-lg font-bold text-slate-900">VISA自動取得の確認（${pending.length}件）</h3>
            <p class="text-xs text-slate-500 mt-1 leading-relaxed">
              自動でカテゴリを振り分けました。合っていれば確定、すでに手入力済みなら「手入力済」を押してください。
            </p>
            ${
              autoSkippedDuplicateCount > 0
                ? `<p class="text-xs text-emerald-800 font-bold mt-1">同日同額の手入力と一致した ${autoSkippedDuplicateCount}件は二重計上防止のため自動除外済みです。</p>`
                : ''
            }
          </div>
          <button type="button" id="close-visa-review-btn" class="p-1.5 text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-5 h-5"></i></button>
        </header>
        <div class="flex-1 overflow-y-auto">${rowsHTML}</div>
        <footer class="p-4 border-t border-slate-200 pb-safe shrink-0 space-y-2">
          <button type="button" id="visa-review-confirm-all-btn" class="w-full bg-[#0b6e4f] hover:bg-[#07503a] text-white font-bold py-3.5 rounded-xl text-base">
            表示中の ${pending.length}件をこの分類で確定する
          </button>
        </footer>
      </article>
    </div>`;
};

const renderQuickAddSheetHTML = () => {
  if (!quickAddState.isOpen) return '';
  const cats = appData.categories.filter(
    (c) => c.type === (quickAddState.type === 'expense' ? 'variable' : 'income')
  );
  const selectedCatObj = cats.find((c) => String(c.id) === String(quickAddState.categoryId));

  const catGridHTML = cats
    .map((c) => {
      const selected = String(quickAddState.categoryId) === String(c.id);
      const style = getCategoryStyle(c.id, c.name, c.type);
      const activeBg = style.isUnassigned ? '#0A6C3B' : style.bar;
      const textSize = c.name.length >= 7 ? 'text-[13px]' : 'text-[15px]';
      if (selected) {
        return `
          <button type="button" class="qa-cat-btn min-h-[52px] px-2 py-2.5 rounded-2xl ${textSize} font-bold text-white shadow-md ring-2 ring-offset-2 flex items-center justify-center gap-1 transition-all truncate" style="background:${activeBg}; --tw-ring-color:${activeBg}" data-id="${c.id}">
            <i data-lucide="check" class="w-4 h-4 shrink-0 stroke-[2.8]"></i>
            <span class="truncate">${escapeHTML(c.name)}</span>
          </button>`;
      }
      const softClasses = style.isUnassigned
        ? 'bg-[#F3F4F6] text-[#374151]'
        : style.pill.replace(/border-[^\s]+/g, '').trim();
      return `
        <button type="button" class="qa-cat-btn min-h-[52px] px-2 py-2.5 rounded-2xl ${textSize} font-bold ${softClasses} hover:brightness-95 active:scale-[0.97] flex items-center justify-center transition-all truncate" data-id="${c.id}">
          <span class="truncate">${escapeHTML(c.name)}</span>
        </button>`;
    })
    .join('');

  return `
    <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/55 backdrop-blur-[1px] flex items-end justify-center z-50">
      <article id="quick-add-sheet" class="bg-white w-full max-w-md rounded-t-3xl shadow-2xl h-[84dvh] max-h-[680px] flex flex-col overflow-hidden touch-pan-y">
        <header class="px-5 pt-5 pb-3 flex items-center justify-between shrink-0">
          <div class="flex items-center gap-2">
            <h3 class="text-lg font-bold text-[#111827]">収支を記録</h3>
            <span class="text-xs text-[#9CA3AF]">左右スワイプで切替</span>
          </div>
          <button type="button" id="close-quick-add-btn" class="p-2 text-[#9CA3AF] hover:text-[#111827]" aria-label="閉じる">
            <i data-lucide="x" class="w-5 h-5"></i>
          </button>
        </header>

        <form id="quick-add-form" class="flex-1 flex flex-col min-h-0">
          <!-- Fixed Top Controls: Expense/Income + Amount (Zero jump when switching!) -->
          <div class="px-5 space-y-3.5 shrink-0">
            <div class="grid grid-cols-2 gap-1.5 bg-[#EFF1F5] p-1 rounded-2xl">
              <button type="button" class="qa-type-btn py-3 rounded-xl text-base font-bold transition-all ${
                quickAddState.type === 'expense'
                  ? 'bg-[#0A6C3B] text-white shadow-sm'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }" data-type="expense">支出</button>
              <button type="button" class="qa-type-btn py-3 rounded-xl text-base font-bold transition-all ${
                quickAddState.type === 'income'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }" data-type="income">収入</button>
            </div>

            <div class="relative">
              <span class="absolute left-4 top-1/2 -translate-y-1/2 text-[#9CA3AF] text-2xl font-bold num">¥</span>
              <input type="number" id="qa-amount" inputmode="numeric" placeholder="0" class="num w-full pl-11 pr-4 py-4 bg-[#F7F8FA] rounded-2xl text-3xl font-bold text-[#111827] focus:outline-none focus:ring-2 ${quickAddState.type === 'income' ? 'focus:ring-[#2563EB]' : 'focus:ring-[#0A6C3B]'}" required />
            </div>
          </div>

          <!-- Flexible Middle Area: Categories + Options (Constant outer sheet height!) -->
          <div class="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            <div>
              <div class="flex items-center justify-between mb-2">
                <span class="text-xs font-semibold text-[#6B7280]">カテゴリを選択</span>
                <span class="text-xs font-bold ${selectedCatObj ? 'text-[#0A6C3B]' : 'text-[#9CA3AF]'}">
                  ${selectedCatObj ? `選択中：${escapeHTML(selectedCatObj.name)}` : 'タップして選択'}
                </span>
              </div>
              <div class="grid grid-cols-3 gap-2">${catGridHTML}</div>
            </div>

            ${
              quickAddState.type === 'expense'
                ? `<div class="space-y-3">
                    <div class="grid grid-cols-2 gap-1.5 bg-[#EFF1F5] p-1 rounded-2xl">
                      <button type="button" class="qa-treat-btn py-3 px-2 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                        !quickAddState.isSmallTreat
                          ? 'bg-[#111827] text-white shadow-sm'
                          : 'text-[#6B7280] hover:text-[#111827]'
                      }" data-treat="0">
                        <span>ふつうの支出</span>
                      </button>
                      <button type="button" class="qa-treat-btn py-3 px-2 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                        quickAddState.isSmallTreat
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-[#6B7280] hover:text-red-600'
                      }" data-treat="1">
                        <i data-lucide="flame" class="w-4 h-4 pointer-events-none"></i>
                        <span>小さな贅沢</span>
                      </button>
                    </div>

                    <div class="grid grid-cols-2 gap-1.5 bg-[#EFF1F5] p-1 rounded-2xl">
                      <button type="button" class="qa-payment-btn py-3 px-2 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                        quickAddState.paymentMethod === 'card'
                          ? 'bg-[#111827] text-white shadow-sm'
                          : 'text-[#6B7280] hover:text-[#111827]'
                      }" data-method="card">
                        <i data-lucide="credit-card" class="w-4 h-4 pointer-events-none"></i>
                        <span>クレジット</span>
                      </button>
                      <button type="button" class="qa-payment-btn py-3 px-2 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                        quickAddState.paymentMethod === 'cash'
                          ? 'bg-[#111827] text-white shadow-sm'
                          : 'text-[#6B7280] hover:text-[#111827]'
                      }" data-method="cash">
                        <i data-lucide="banknote" class="w-4 h-4 pointer-events-none"></i>
                        <span>現金・その他</span>
                      </button>
                    </div>
                  </div>`
                : ''
            }
          </div>

          <!-- Pinned Bottom Controls: Date, Memo & Save Button (Never moves!) -->
          <div class="px-5 pt-3 pb-safe border-t border-[#F1F3F5] bg-white space-y-3 shrink-0">
            <div class="grid grid-cols-12 gap-2.5">
              <input type="date" id="qa-date" value="${escapeHTML(quickAddState.date)}" class="col-span-5 p-3.5 bg-[#F7F8FA] rounded-xl text-sm font-medium text-[#111827]" required />
              <input type="text" id="qa-memo" placeholder="店名・メモ（任意）" class="col-span-7 p-3.5 bg-[#F7F8FA] rounded-xl text-sm text-[#111827]" />
            </div>
            <button type="submit" class="w-full h-14 ${quickAddState.type === 'income' ? 'bg-[#2563EB] hover:bg-[#1D4ED8]' : 'bg-[#0A6C3B] hover:bg-[#07532D]'} text-white font-bold text-base rounded-2xl shadow-sm transition-colors">
              記録を保存する
            </button>
          </div>
        </form>
      </article>
    </div>`;
};

const renderQuickAiSheetHTML = () => {
  if (!modalState.quickAi.isOpen || !appData) return '';
  const summary = getCurrentSummary();
  const mood = aiState.isLoading || aiState.isRecording
    ? 'thinking'
    : aiState.result?.verdict === 'STOP'
      ? 'strict'
      : aiState.result?.verdict === 'OK'
        ? 'happy'
        : 'idle';

  return `
    <div id="quick-ai-backdrop" role="dialog" aria-modal="true" class="fixed inset-0 bg-[#111827]/45 backdrop-blur-[2px] flex items-end justify-center z-50">
      <article class="bg-white rounded-t-[28px] w-full max-w-md max-h-[86dvh] shadow-2xl flex flex-col overflow-hidden">
        <div class="flex items-center justify-between px-5 pt-4 pb-3 border-b border-[#F1F3F5] shrink-0">
          <div class="flex items-center gap-3 min-w-0">
            <div class="shrink-0">${renderMascotSVG(mood, 'w-12 h-14')}</div>
            <div class="min-w-0">
              <h3 class="text-base font-bold text-[#111827]">もっちに買い物相談</h3>
              <p class="text-xs text-[#6B7280] mt-0.5 num">実質残り ${formatCurrency(summary.trueRemaining)} / 1日目安 ${formatCurrency(summary.dailyAllowance)}</p>
            </div>
          </div>
          <button type="button" id="close-quick-ai-btn" class="w-9 h-9 rounded-full hover:bg-[#F7F8FA] flex items-center justify-center text-[#9CA3AF] hover:text-[#111827] shrink-0" aria-label="閉じる">
            <i data-lucide="x" class="w-5 h-5 pointer-events-none"></i>
          </button>
        </div>
        <div class="p-5 pb-safe overflow-y-auto flex-1">
          ${renderMocchiConsultPanelHTML({
            aiState,
            gasConfigured: Boolean(getGasWebAppUrl(appData)),
            savedResistedTotal: summary.savedResistedTotal
          })}
        </div>
      </article>
    </div>`;
};

const renderModals = () => {
  const container = document.getElementById('modals');
  if (!container) return;
  let html = '';

  html += renderQuickAddSheetHTML();
  html += renderQuickAiSheetHTML();
  html += renderBudgetModeSheetHTML();
  html += renderVisaReviewModalHTML();

  if (modalState.salary.isOpen) {
    const now = new Date();
    const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const defaultBase = appData?.v2Settings?.incomeProfile?.baseSalaryNet || 200000;
    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4">
        <article class="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl space-y-4">
          <h3 class="font-bold text-lg text-slate-900">給料を記録</h3>
          <p class="text-xs text-slate-600 leading-relaxed">
            基本給と残業代を分けて記録します。残業代・手当は自動的に前払いバッファへ隔離されます。
          </p>
          <form id="add-salary-form" class="space-y-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">対象月</label>
              <input type="month" id="sal-month" value="${defaultMonth}" class="w-full p-3 border border-slate-300 rounded-xl text-base bg-slate-50" required>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">基本給手取り（生活費ベース）</label>
              <input type="number" id="sal-base" value="${defaultBase}" class="num w-full p-3 border border-slate-300 rounded-xl text-base font-bold bg-slate-50" required>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="block text-xs font-bold text-emerald-800 mb-1">残業代（隔離）</label>
                <input type="number" id="sal-overtime" value="0" class="num w-full p-3 border border-emerald-300 rounded-xl text-base font-bold bg-emerald-50/40" required>
              </div>
              <div>
                <label class="block text-xs font-bold text-emerald-800 mb-1">手当・賞与</label>
                <input type="number" id="sal-bonus" value="0" class="num w-full p-3 border border-emerald-300 rounded-xl text-base font-bold bg-emerald-50/40">
              </div>
            </div>
            <input type="text" id="sal-note" placeholder="メモ（任意）" class="w-full p-3 border border-slate-300 rounded-xl text-sm bg-slate-50">
            <div class="flex gap-2.5 pt-1">
              <button type="button" id="close-salary-modal-btn" class="flex-1 bg-slate-100 py-3 rounded-xl font-bold text-sm text-slate-700">キャンセル</button>
              <button type="submit" class="flex-1 bg-[#0b6e4f] text-white py-3 rounded-xl font-bold text-sm">保存する</button>
            </div>
          </form>
        </article>
      </div>`;
  }

  if (modalState.importCsv.isOpen) {
    const filter = modalState.importCsv.filter || 'new';
    const allItems = modalState.importCsv.items;
    const filteredItems = allItems.filter((item) => {
      if (filter === 'new') return !item.isDuplicate;
      if (filter === 'utility') return item.isUtilityOrGas;
      return true;
    });
    const selectedCount = allItems.filter((i) => i.selected).length;

    const itemsHTML = filteredItems
      .map((item) => {
        const catOptions =
          `<option value="unassigned">未分類</option>` +
          appData.categories
            .filter((c) => c.type === 'variable')
            .map((c) => `<option value="${c.id}" ${String(c.id) === String(item.categoryId) ? 'selected' : ''}>${escapeHTML(c.name)}</option>`)
            .join('');
        return `
        <article class="p-4 border-b border-slate-100 flex items-center gap-3 ${item.isDuplicate ? 'bg-slate-50 opacity-70' : 'bg-white'}">
          <input type="checkbox" class="csv-item-check w-5 h-5 text-[#0b6e4f] rounded shrink-0" data-id="${item.id}" ${item.selected ? 'checked' : ''}>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-xs text-slate-500 num">${item.date}</span>
              ${
                item.isDuplicate
                  ? `<span class="text-xs bg-slate-200 text-slate-700 px-2 py-0.5 rounded">${escapeHTML(item.dupReason || '登録済')}</span>`
                  : `<span class="text-xs bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded font-bold">未登録</span>`
              }
            </div>
            <div class="text-sm font-bold text-slate-900 truncate mt-1">${escapeHTML(item.name)}</div>
          </div>
          <div class="flex flex-col items-end shrink-0 gap-1.5">
            <span class="num font-bold text-sm text-slate-900">${formatCurrency(item.amount)}</span>
            <select class="text-xs border border-slate-300 rounded-lg p-1.5 w-28 bg-slate-50 csv-item-cat-select" data-id="${item.id}">${catOptions}</select>
          </div>
        </article>`;
      })
      .join('');

    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-50 z-50 flex flex-col">
        <header class="bg-white px-4 py-3.5 border-b border-slate-200 flex justify-between items-center shrink-0">
          <h3 class="font-bold text-base text-slate-900">CSV 抜け漏れ照合（全${allItems.length}件）</h3>
          <button id="close-csv-modal" class="text-slate-500 p-1.5"><i data-lucide="x" class="w-5 h-5"></i></button>
        </header>
        <div class="bg-white px-4 py-2.5 border-b border-slate-200 flex gap-2 shrink-0">
          <button type="button" class="csv-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold ${filter === 'new' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}" data-filter="new">未登録のみ (${allItems.filter((i) => !i.isDuplicate).length})</button>
          <button type="button" class="csv-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold ${filter === 'utility' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}" data-filter="utility">光熱・ガソリン (${allItems.filter((i) => i.isUtilityOrGas).length})</button>
          <button type="button" class="csv-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold ${filter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}" data-filter="all">すべて</button>
        </div>
        <div class="flex-1 overflow-y-auto bg-white">${itemsHTML || '<div class="p-8 text-center text-sm text-slate-500">該当する明細がありません</div>'}</div>
        <footer class="bg-white p-4 border-t border-slate-200 pb-safe shrink-0 space-y-2.5">
          <div class="flex justify-between items-center text-sm">
            <label class="flex items-center font-bold text-slate-700"><input type="checkbox" id="csv-check-all" class="w-4 h-4 mr-2">未登録をすべて選択</label>
            <span class="font-bold text-slate-800">選択中: <strong id="csv-selected-count" class="num text-[#0b6e4f] text-base">${selectedCount}</strong>件</span>
          </div>
          <button id="exec-csv-import-btn" class="w-full bg-[#0b6e4f] hover:bg-[#07503a] text-white font-bold py-3.5 rounded-xl text-base">選択した項目を一括登録する</button>
        </footer>
      </div>`;
  }

  if (modalState.infoHelp.isOpen) {
    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center z-50 p-5">
        <article class="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl space-y-4">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-2">
              <span class="w-7 h-7 rounded-full bg-[#EFF7F2] text-[#0A6C3B] flex items-center justify-center shrink-0">
                <i data-lucide="info" class="w-4 h-4"></i>
              </span>
              <h3 class="font-bold text-base text-[#111827]">${escapeHTML(modalState.infoHelp.title)}</h3>
            </div>
            <button type="button" id="close-info-help-btn" class="p-1 text-[#9CA3AF] hover:text-[#111827]"><i data-lucide="x" class="w-5 h-5"></i></button>
          </div>
          <p class="text-sm text-[#4B5563] leading-relaxed whitespace-pre-line">${escapeHTML(modalState.infoHelp.body)}</p>
          <button type="button" id="ok-info-help-btn" class="w-full bg-[#111827] text-white py-3 rounded-2xl font-semibold text-sm">わかりました</button>
        </article>
      </div>`;
  }

  if (modalState.payslipImport.isOpen) {
    const items = modalState.payslipImport.items || [];
    const mergedPreview = [...(appData.v2Settings.salaryRecords || [])];
    items.forEach((p) => {
      const idx = mergedPreview.findIndex((r) => r.monthKey === p.monthKey && Boolean(r.isBonus) === Boolean(p.isBonus));
      const rec = {
        monthKey: p.monthKey,
        isBonus: p.isBonus,
        baseNet: p.baseNet,
        overtimeNet: p.overtimeNet,
        bonusNet: p.bonusNet,
        grossPay: p.grossPay,
        netPay: p.netPay,
        socialInsurance: p.socialInsurance,
        dcDeduction: p.dcDeduction,
        ytdGross: p.ytdGross,
        ytdTaxable: p.ytdTaxable,
        ytdSocialInsurance: p.ytdSocialInsurance,
        ytdIncomeTax: p.ytdIncomeTax
      };
      if (idx !== -1) mergedPreview[idx] = rec;
      else mergedPreview.push(rec);
    });
    const previewYear = items[0]?.year || yearlyState.year;
    const summaryForPreview = getCurrentSummary();
    const previewFurusato = computeFurusatoLimit2026({
      salaryRecords: mergedPreview,
      targetYear: previewYear,
      furusatoConfig: appData.v2Settings?.furusatoConfig || {},
      fixedCosts: appData.fixedCosts || [],
      allExpenses: summaryForPreview.allExpenses || [],
      specialTransactions: appData.specialTransactions || []
    });

    const rowsHTML = items
      .map(
        (p) => `
        <div class="p-4 bg-[#F7F8FA] rounded-2xl space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-sm font-bold text-[#111827]">${escapeHTML(p.monthKey)}${p.isBonus ? '（賞与）' : ' 給与明細'}</span>
            <span class="num text-base font-bold text-[#0A6C3B]">手取 ${formatCurrency(p.netPay)}</span>
          </div>
          <div class="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-[#4B5563] num">
            <div>総支給額：${formatCurrency(p.grossPay)}</div>
            <div>控除合計：${formatCurrency(p.totalDeduction)}</div>
            <div>基本給相当：<strong>${formatCurrency(p.baseNet)}</strong></div>
            <div>残業手当：<strong>${formatCurrency(p.overtimePay)}</strong>${p.overtimeHours ? ` (${escapeHTML(p.overtimeHours)})` : ''}</div>
            ${p.ytdTaxable ? `<div>年間源泉累計：${formatCurrency(p.ytdTaxable)}</div>` : ''}
            ${p.ytdSocialInsurance ? `<div>年間社保累計：${formatCurrency(p.ytdSocialInsurance)}</div>` : ''}
          </div>
        </div>`
      )
      .join('');

    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/55 flex items-end sm:items-center justify-center z-50 sm:p-4">
        <article class="bg-white rounded-t-3xl sm:rounded-3xl p-6 pb-safe w-full max-w-md shadow-2xl space-y-4 max-h-[88dvh] flex flex-col">
          <div class="flex items-center justify-between shrink-0">
            <h3 class="font-bold text-lg text-[#111827]">給与明細PDF 読み取り結果（${items.length}件）</h3>
            <button type="button" id="close-payslip-modal-btn" class="p-1.5 text-[#9CA3AF] hover:text-[#111827]"><i data-lucide="x" class="w-5 h-5"></i></button>
          </div>
          <div class="flex-1 overflow-y-auto space-y-3">
            ${rowsHTML}
            ${
              previewFurusato.hasPayslipData
                ? `<div class="p-4 rounded-2xl bg-[#EFF7F2] space-y-1">
                    <div class="text-xs font-semibold text-[#0A6C3B]">${previewYear}年 ふるさと納税 安全上限目安（独身）</div>
                    <div class="num text-2xl font-bold text-[#0A6C3B]">${formatCurrency(previewFurusato.safeLimit)}</div>
                    <div class="text-xs text-[#4B5563] num">理論上限 ${formatCurrency(previewFurusato.theoreticalMax)} / ${escapeHTML(previewFurusato.basisLabel)}</div>
                  </div>`
                : ''
            }
          </div>
          <label class="flex items-center gap-2.5 text-sm font-medium text-[#374151] shrink-0">
            <input type="checkbox" id="payslip-update-base-check" class="w-4 h-4 rounded text-[#0A6C3B]" ${modalState.payslipImport.updateBaseSalary ? 'checked' : ''}>
            <span>基本給オンリー防衛ラインの基本給手取りも更新する</span>
          </label>
          <div class="flex gap-2.5 shrink-0">
            <button type="button" id="cancel-payslip-modal-btn" class="flex-1 bg-[#F7F8FA] py-3.5 rounded-2xl font-semibold text-sm text-[#4B5563]">キャンセル</button>
            <button type="button" id="exec-payslip-import-btn" class="flex-1 bg-[#0A6C3B] hover:bg-[#07532D] text-white py-3.5 rounded-2xl font-semibold text-sm">家計簿に反映する</button>
          </div>
        </article>
      </div>`;
  }

  if (modalState.editFixed.isOpen) {
    const fc = (appData.fixedCosts || []).find((f) => String(f.id) === String(modalState.editFixed.fixedId));
    if (fc) {
      const currCycle = getCycle(new Date());
      const nextCycle = getNextCycle(currCycle);
      const displayAmt = fc.scheduledAmount != null ? fc.scheduledAmount : fc.amount;
      html += `
        <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/50 flex items-end sm:items-center justify-center z-50 sm:p-4">
          <article class="bg-white rounded-t-3xl sm:rounded-3xl p-6 pb-safe w-full max-w-sm shadow-2xl space-y-4">
            <div class="flex items-center justify-between">
              <h3 class="font-bold text-lg text-[#111827]">固定費を変更</h3>
              <button type="button" id="close-edit-fixed-btn" class="p-1.5 text-[#9CA3AF] hover:text-[#111827]"><i data-lucide="x" class="w-5 h-5"></i></button>
            </div>
            <form id="edit-fixed-form" class="space-y-4">
              <input type="hidden" id="edit-fixed-id" value="${escapeHTML(fc.id)}">
              <div>
                <label class="block text-xs font-medium text-[#6B7280] mb-1.5">項目名</label>
                <input type="text" id="edit-fixed-name" value="${escapeHTML(fc.name)}" class="w-full p-3.5 rounded-2xl text-sm font-semibold bg-[#F7F8FA] text-[#111827]" required>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-medium text-[#6B7280] mb-1.5">変更後の月額</label>
                  <input type="number" id="edit-fixed-amount" value="${escapeHTML(displayAmt)}" class="num w-full p-3.5 rounded-2xl text-base font-bold bg-[#F7F8FA] text-[#111827]" required>
                </div>
                <div>
                  <label class="block text-xs font-medium text-[#6B7280] mb-1.5">引落日</label>
                  <select id="edit-fixed-day" class="w-full p-3.5 rounded-2xl text-sm bg-[#F7F8FA] text-[#111827]">
                    ${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${Number(fc.withdrawalDay) === i + 1 ? 'selected' : ''}>${i + 1}日</option>`).join('')}
                    <option value="99" ${Number(fc.withdrawalDay) === 99 ? 'selected' : ''}>月末</option>
                  </select>
                </div>
              </div>
              <div class="space-y-2">
                <div class="text-xs font-medium text-[#6B7280]">いつから金額を変更しますか？</div>
                <label class="flex items-start gap-3 p-3.5 rounded-2xl bg-[#F7F8FA] cursor-pointer">
                  <input type="radio" name="fixed-apply-timing" value="this_month" class="mt-1 text-[#0A6C3B]" checked>
                  <div>
                    <div class="text-sm font-semibold text-[#111827]">当月度（${currCycle.label}）から変更</div>
                    <div class="text-xs text-[#6B7280] mt-0.5">今月すでに計上済みの固定費も新しい金額へ即時更新します（過去月はそのまま）</div>
                  </div>
                </label>
                <label class="flex items-start gap-3 p-3.5 rounded-2xl bg-[#F7F8FA] cursor-pointer">
                  <input type="radio" name="fixed-apply-timing" value="next_month" class="mt-1 text-[#0A6C3B]">
                  <div>
                    <div class="text-sm font-semibold text-[#111827]">来月度（${nextCycle.label}）から変更</div>
                    <div class="text-xs text-[#6B7280] mt-0.5">今月は今の金額（${formatCurrency(fc.amount)}）のまま残し、来月から新料金を適用します</div>
                  </div>
                </label>
              </div>
              <div class="flex gap-2.5 pt-1">
                <button type="button" id="cancel-edit-fixed-btn" class="flex-1 bg-[#F7F8FA] py-3.5 rounded-2xl font-semibold text-sm text-[#4B5563]">キャンセル</button>
                <button type="submit" class="flex-1 bg-[#0A6C3B] text-white py-3.5 rounded-2xl font-semibold text-sm">変更を保存</button>
              </div>
            </form>
          </article>
        </div>`;
    }
  }

  if (modalState.autoClassify.isOpen) {
    const scope = modalState.autoClassify.scope || 'all';
    const items = modalState.autoClassify.items || [];
    const selectedCount = items.filter((i) => i.selected && i.suggestedCategoryId !== 'unassigned').length;

    const rowsHTML = items
      .map((item) => {
        const catOptions =
          `<option value="unassigned">未分類のまま</option>` +
          appData.categories
            .filter((c) => c.type === 'variable')
            .map(
              (c) =>
                `<option value="${c.id}" ${String(c.id) === String(item.suggestedCategoryId) ? 'selected' : ''}>${escapeHTML(c.name)}</option>`
            )
            .join('');
        return `
          <div class="px-5 py-3.5 border-b border-[#F1F3F5] flex items-center gap-3 bg-white">
            <input type="checkbox" class="ac-item-check w-5 h-5 text-[#0A6C3B] rounded shrink-0" data-id="${escapeHTML(item.id)}" ${item.selected ? 'checked' : ''}>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2">
                <span class="num text-xs text-[#9CA3AF]">${escapeHTML(item.date || '')}</span>
                <span class="num text-xs font-semibold text-[#111827]">${formatCurrency(item.amount)}</span>
              </div>
              <div class="text-sm font-semibold text-[#111827] truncate mt-0.5">${escapeHTML(item.label)}</div>
              <div class="text-xs text-[#0A6C3B] truncate mt-0.5">${escapeHTML(item.reason)}</div>
            </div>
            <select class="ac-item-cat-select text-xs font-semibold rounded-xl p-2 w-28 bg-[#F7F8FA] text-[#111827] shrink-0" data-id="${escapeHTML(item.id)}">${catOptions}</select>
          </div>`;
      })
      .join('');

    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-[#F7F8FA] z-50 flex flex-col">
        <header class="bg-white px-5 py-4 flex justify-between items-center shrink-0 shadow-xs">
          <div>
            <h3 class="font-bold text-base text-[#111827]">未分類の自動分類（${items.length}件）</h3>
            <p class="text-xs text-[#6B7280] mt-0.5">過去の分類履歴・似た店舗名から予測しました</p>
          </div>
          <button type="button" id="close-auto-classify-btn" class="text-[#6B7280] p-1.5"><i data-lucide="x" class="w-5 h-5"></i></button>
        </header>
        <div class="bg-white px-5 py-2.5 border-t border-[#F1F3F5] flex gap-2 shrink-0">
          <button type="button" class="ac-scope-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold ${scope === 'cycle' ? 'bg-[#111827] text-white' : 'bg-[#F7F8FA] text-[#6B7280]'}" data-scope="cycle">表示中の月度のみ</button>
          <button type="button" class="ac-scope-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold ${scope === 'all' ? 'bg-[#111827] text-white' : 'bg-[#F7F8FA] text-[#6B7280]'}" data-scope="all">全期間の未分類</button>
        </div>
        <div class="flex-1 overflow-y-auto bg-white mt-2">${rowsHTML || '<div class="p-10 text-center text-sm text-[#6B7280]">未分類の明細はありません</div>'}</div>
        <footer class="bg-white p-5 shadow-[0_-4px_16px_rgba(17,24,39,0.05)] pb-safe shrink-0 space-y-3">
          <div class="flex justify-between items-center text-sm">
            <label class="flex items-center font-medium text-[#4B5563]"><input type="checkbox" id="ac-check-all" class="w-4 h-4 mr-2" ${selectedCount > 0 ? 'checked' : ''}>予測ありを全選択</label>
            <span class="font-semibold text-[#111827]">適用対象: <strong id="ac-selected-count" class="num text-[#0A6C3B] text-base">${selectedCount}</strong>件</span>
          </div>
          <button type="button" id="exec-auto-classify-btn" class="w-full bg-[#0A6C3B] hover:bg-[#07532D] text-white font-semibold py-3.5 rounded-2xl text-sm transition-colors">選択した項目を一括分類する</button>
        </footer>
      </div>`;
  }

  if (modalState.editCalEvent.isOpen) {
    const ev = calendarEvents.find((c) => String(c.id) === String(modalState.editCalEvent.eventId));
    if (ev) {
      const presets = [0, 3000, 5000, 10000];
      html += `
        <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/60 flex items-end sm:items-center justify-center z-50 sm:p-4">
          <article class="bg-white rounded-t-3xl sm:rounded-2xl p-5 pb-safe w-full max-w-sm shadow-2xl space-y-4">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-bold text-amber-800">${escapeHTML(ev.date)} の出費予定</div>
                <h3 class="font-bold text-lg text-slate-900 truncate mt-0.5">${escapeHTML(ev.title)}</h3>
              </div>
              <button type="button" id="close-edit-cal-btn" class="p-1.5 text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-5 h-5"></i></button>
            </div>
            <form id="edit-cal-event-form" class="space-y-3.5">
              <input type="hidden" id="edit-cal-id" value="${escapeHTML(ev.id)}">
              <div>
                <label class="block text-xs font-bold text-slate-600 mb-1">見込み金額（円）</label>
                <div class="relative">
                  <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xl font-bold">¥</span>
                  <input type="number" id="edit-cal-amount" inputmode="numeric" min="0" value="${escapeHTML(ev.estimatedAmount || 0)}" class="num w-full pl-9 pr-3 py-3 border border-slate-300 rounded-xl text-2xl font-bold bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0b6e4f]" required>
                </div>
              </div>
              <div class="grid grid-cols-4 gap-1.5">
                ${presets
                  .map(
                    (amt) =>
                      `<button type="button" class="cal-preset-btn py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 num" data-amt="${amt}">${formatCurrency(amt)}</button>`
                  )
                  .join('')}
              </div>
              <label class="flex items-center gap-2.5 text-sm font-bold text-slate-800 pt-0.5">
                <input type="checkbox" id="edit-cal-included" class="w-4 h-4 rounded text-[#0b6e4f]" ${ev.included !== false ? 'checked' : ''}>
                <span>残高から差し引く（予定出費に含める）</span>
              </label>
              <div class="flex gap-2.5 pt-1">
                <button type="button" id="cancel-edit-cal-btn" class="flex-1 bg-slate-100 py-3 rounded-xl font-bold text-sm text-slate-700">キャンセル</button>
                <button type="submit" class="flex-1 bg-[#0b6e4f] text-white py-3 rounded-xl font-bold text-sm">保存する</button>
              </div>
              <button type="button" class="del-cal-event-btn w-full py-2.5 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors" data-id="${escapeHTML(ev.id)}">
                この出費予定を削除する
              </button>
            </form>
          </article>
        </div>`;
    }
  }

  if (modalState.bonusUsage.isOpen && appData) {
    const activePlan = getActiveBonusPlan();
    const bItem = activePlan?.items?.find((i) => String(i.id) === String(modalState.bonusUsage.itemId));
    if (activePlan && bItem) {
      const usages = Array.isArray(bItem.usages) ? bItem.usages : [];
      const actualSoFar = usages.reduce((s, u) => s + (Number(u.amount) || 0), 0);
      const remain = Math.max(0, (Number(bItem.amount) || 0) - actualSoFar);
      const defaultAmt = remain > 0 ? remain : Number(bItem.amount) || 0;
      const isSavingsLike = /貯蓄|防衛|投資|NISA|クッション/.test(String(bItem.name || ''));
      html += `
        <div role="dialog" aria-modal="true" class="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 sm:p-4">
          <article class="bg-white rounded-t-3xl sm:rounded-2xl p-5 pb-safe w-full max-w-sm shadow-2xl space-y-4">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-semibold text-[#0A6C3B]">${escapeHTML(activePlan.label || '賞与')}・実績を記録</div>
                <h3 class="font-bold text-lg text-[#111827] truncate mt-0.5">${escapeHTML(bItem.name)}</h3>
                <div class="text-xs text-[#6B7280] num mt-0.5">予算 ${formatCurrency(bItem.amount)} / これまで ${formatCurrency(actualSoFar)}</div>
              </div>
              <button type="button" id="close-bonus-usage-btn" class="p-1.5 text-[#9CA3AF] hover:text-[#111827]"><i data-lucide="x" class="w-5 h-5"></i></button>
            </div>
            <form id="add-bonus-usage-form" class="space-y-3.5">
              <input type="hidden" id="bonus-usage-item-id" value="${escapeHTML(bItem.id)}">
              <div>
                <label class="block text-xs font-semibold text-[#6B7280] mb-1">実際に使った・振替した金額（円）</label>
                <div class="relative">
                  <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] text-xl font-bold">¥</span>
                  <input type="number" id="bonus-usage-amount" inputmode="numeric" min="1" value="${defaultAmt}" class="num w-full pl-9 pr-3 py-3 rounded-xl text-2xl font-bold bg-[#F7F8FA] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" required>
                </div>
              </div>
              <div class="grid grid-cols-12 gap-2">
                <input type="date" id="bonus-usage-date" value="${formatDate(new Date())}" class="col-span-5 p-3 rounded-xl text-xs font-medium bg-[#F7F8FA] text-[#111827]" required>
                <input type="text" id="bonus-usage-memo" placeholder="内容メモ（例：楽天ふるさと納税）" class="col-span-7 p-3 rounded-xl text-xs bg-[#F7F8FA] text-[#111827]">
              </div>
              <label class="flex items-center gap-2.5 text-xs font-medium text-[#374151]">
                <input type="checkbox" id="bonus-usage-add-special" class="w-4 h-4 rounded text-[#0A6C3B]" ${isSavingsLike ? '' : 'checked'}>
                <span>年次の「特別支出」にも同時反映する</span>
              </label>
              <div class="flex gap-2.5 pt-1">
                <button type="button" id="cancel-bonus-usage-btn" class="flex-1 bg-[#F7F8FA] py-3 rounded-xl font-semibold text-sm text-[#374151]">キャンセル</button>
                <button type="submit" class="flex-1 bg-[#0A6C3B] hover:bg-[#07532D] text-white py-3 rounded-xl font-semibold text-sm">実績を保存</button>
              </div>
            </form>
          </article>
        </div>`;
    }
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
        <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4">
          <article class="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl space-y-4">
            <div class="flex items-center justify-between">
              <h3 class="font-bold text-lg text-slate-900">記録を編集</h3>
              <button type="button" class="del-exp-btn text-xs font-bold text-red-600 bg-red-50 border border-red-200 px-3 py-1.5 rounded-lg" data-id="${escapeHTML(exp.id)}" data-source="${escapeHTML(modalState.editExp.source)}">この記録を削除</button>
            </div>
            <form id="edit-expense-form" class="space-y-3">
              <input type="hidden" id="edit-exp-id" value="${escapeHTML(exp.id)}">
              <input type="hidden" id="edit-exp-source" value="${escapeHTML(modalState.editExp.source)}">
              ${isFixed ? `<div class="text-sm font-bold bg-slate-100 p-3 rounded-xl">${escapeHTML(exp.name || '固定費')}</div>` : `<div><label class="block text-xs font-bold text-slate-600 mb-1">カテゴリ</label><select id="edit-exp-cat" class="w-full p-3 border border-slate-300 rounded-xl text-base bg-slate-50">${catOptions}</select></div>`}
              <div><label class="block text-xs font-bold text-slate-600 mb-1">金額</label><input type="number" id="edit-exp-amount" value="${escapeHTML(exp.amount)}" class="num w-full p-3 border border-slate-300 rounded-xl text-base font-bold bg-slate-50" required></div>
              <div><label class="block text-xs font-bold text-slate-600 mb-1">日付</label><input type="date" id="edit-exp-date" value="${escapeHTML(exp.date)}" class="w-full p-3 border border-slate-300 rounded-xl text-base bg-slate-50" required></div>
              <div><label class="block text-xs font-bold text-slate-600 mb-1">メモ</label><input type="text" id="edit-exp-memo" value="${escapeHTML(exp.memo || exp.merchant || '')}" class="w-full p-3 border border-slate-300 rounded-xl text-base bg-slate-50"></div>
              ${!isFixed && exp.type !== 'income' ? `<label class="flex items-center gap-2.5 text-sm font-bold text-slate-800 pt-1"><input type="checkbox" id="edit-exp-treat" class="w-4 h-4" ${exp.isSmallTreat ? 'checked' : ''}> 小さな贅沢としてマークする</label>` : ''}
              <div class="flex gap-2.5 pt-2">
                <button type="button" id="close-edit-exp-btn" class="flex-1 bg-slate-100 py-3 rounded-xl font-bold text-sm text-slate-700">キャンセル</button>
                <button type="submit" class="flex-1 bg-[#0b6e4f] text-white py-3 rounded-xl font-bold text-sm">保存</button>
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
        <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4">
          <article class="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl space-y-4">
            <h3 class="font-bold text-lg text-slate-900">特別収支を編集</h3>
            <form id="edit-special-form" class="space-y-3">
              <input type="hidden" id="edit-st-id" value="${st.id}">
              <div class="grid grid-cols-2 gap-2.5">
                <select id="edit-st-year" class="p-3 border border-slate-300 rounded-xl text-sm"><option value="${currY - 1}" ${st.year === currY - 1 ? 'selected' : ''}>${currY - 1}年</option><option value="${currY}" ${st.year === currY ? 'selected' : ''}>${currY}年</option><option value="${currY + 1}" ${st.year === currY + 1 ? 'selected' : ''}>${currY + 1}年</option></select>
                <select id="edit-st-month" class="p-3 border border-slate-300 rounded-xl text-sm">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${st.month === i + 1 ? 'selected' : ''}>${i + 1}月</option>`).join('')}</select>
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                <select id="edit-st-type" class="p-3 border border-slate-300 rounded-xl text-sm"><option value="expense" ${st.type === 'expense' ? 'selected' : ''}>支出</option><option value="income" ${st.type === 'income' ? 'selected' : ''}>収入</option></select>
                <input type="text" id="edit-st-name" value="${escapeHTML(st.name)}" class="p-3 border border-slate-300 rounded-xl text-sm" required>
              </div>
              <input type="number" id="edit-st-amount" value="${escapeHTML(st.amount)}" class="num w-full p-3 border border-slate-300 rounded-xl text-base font-bold" required>
              <input type="text" id="edit-st-memo" value="${escapeHTML(st.memo || '')}" class="w-full p-3 border border-slate-300 rounded-xl text-sm" placeholder="メモ">
              <div class="flex gap-2.5"><button type="button" id="close-edit-st-btn" class="flex-1 bg-slate-100 py-3 rounded-xl font-bold text-sm">キャンセル</button><button type="submit" class="flex-1 bg-[#0b6e4f] text-white py-3 rounded-xl font-bold text-sm">保存</button></div>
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
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4">
        <article class="bg-white rounded-2xl p-5 w-full max-w-sm space-y-4">
          <h3 class="font-bold text-lg text-slate-900">カテゴリを削除</h3>
          <select id="transfer-cat-select" class="w-full p-3 border border-slate-300 rounded-xl text-sm">${options}</select>
          <div class="flex gap-2.5"><button id="close-cat-modal-btn" class="flex-1 bg-slate-100 py-3 rounded-xl font-bold text-sm">キャンセル</button><button id="exec-del-cat-btn" class="flex-1 bg-red-600 text-white py-3 rounded-xl font-bold text-sm">削除</button></div>
        </article>
      </div>`;
  }

  if (modalState.confirm.isOpen) {
    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4">
        <article class="bg-white rounded-2xl p-5 w-full max-w-sm space-y-4">
          <h3 class="font-bold text-lg text-slate-900">確認</h3>
          <p class="text-sm text-slate-700 leading-relaxed">${escapeHTML(modalState.confirm.message)}</p>
          <div class="flex gap-2.5"><button id="confirm-cancel-btn" class="flex-1 bg-slate-100 py-3 rounded-xl font-bold text-sm">キャンセル</button><button id="confirm-ok-btn" class="flex-1 bg-[#0b6e4f] text-white py-3 rounded-xl font-bold text-sm">実行</button></div>
        </article>
      </div>`;
  }

  if (modalState.alert.isOpen) {
    html += `
      <div role="dialog" aria-modal="true" class="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4">
        <article class="bg-white rounded-2xl p-5 w-full max-w-sm space-y-4">
          <h3 class="font-bold text-lg text-slate-900">お知らせ</h3>
          <p class="text-sm text-slate-700 leading-relaxed whitespace-pre-line">${escapeHTML(modalState.alert.message)}</p>
          <button id="alert-ok-btn" class="w-full bg-[#0b6e4f] text-white py-3 rounded-xl font-bold text-sm">閉じる</button>
        </article>
      </div>`;
  }

  container.innerHTML = html;
  refreshIcons();
};

const updateView = () => {
  if (!appData) return;
  const summary = getCurrentSummary();
  const { pending } = getPendingVisaStatus();
  syncPixelWidgetSummary(summary);

  document.getElementById('header').innerHTML = renderHeaderHTML(summary);

  ['home', 'calendar', 'history', 'yearly', 'todo', 'settings'].forEach((tab) => {
    document.getElementById(`tab-${tab}`)?.classList.add('hidden');
  });

  const activeEl = document.getElementById(`tab-${activeTab}`);
  if (activeEl) {
    activeEl.classList.remove('hidden');
    if (activeTab === 'home') {
      if (!currentMocchiComment) refreshMocchiComment(summary);
      activeEl.innerHTML = renderHomeHTML({
        summary,
        pendingReviewCount: pending.length,
        aiState,
        gasConfigured: Boolean(getGasWebAppUrl(appData)),
        calendarEvents,
        getCategoryName,
        mocchiComment: currentMocchiComment,
        mocchiBubbleVisible,
        hideInlineConsult: modalState.quickAi.isOpen
      });
    } else if (activeTab === 'calendar') {
      activeEl.innerHTML = renderCalendarHTML({
        summary,
        calendarEvents,
        selectedDate: selectedCalendarDate,
        getCategoryName
      });
    } else if (activeTab === 'history') {
      activeEl.innerHTML = renderHistoryHTML({ appData, summary, showMoMDiff, getCategoryName });
    } else if (activeTab === 'yearly') {
      activeEl.innerHTML = renderYearlyHTML({
        appData,
        summary,
        yearlyState,
        includeFixedCostsInChart,
        bonusUiState
      });
    } else if (activeTab === 'todo') {
      activeEl.innerHTML = renderTodoHTML({
        appData,
        summary,
        gasConfigured: Boolean(getGasWebAppUrl(appData)),
        isTodoistSyncing
      });
      const todoContainer = document.getElementById('todo-list-container');
      const shoppingCount = (appData.todoList || []).filter((t) => isShoppingListTodo(t)).length;
      if (todoContainer && shoppingCount > 0 && window.Sortable) {
        new window.Sortable(todoContainer, {
          handle: '.todo-drag-handle',
          animation: 180,
          delay: 150,
          delayOnTouchOnly: true,
          onEnd: () => {
            const ids = Array.from(todoContainer.children).map((el) => el.dataset.id);
            const reordered = ids.map((id) => appData.todoList.find((t) => String(t.id) === String(id))).filter(Boolean);
            const others = appData.todoList.filter((t) => !isShoppingListTodo(t));
            appData.todoList = [...reordered, ...others];
            saveData();
          }
        });
      }
    } else if (activeTab === 'settings') {
      activeEl.innerHTML = renderSettingsHTML({
        appData,
        currentUser,
        showMoMDiff,
        isGasSyncing,
        widgetSyncedAt: lastWidgetSyncAtLabel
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
    hasAutoPromptedVisaReview = false;
    showAlert(
      `同期が完了しました。\nVISA明細 新規取込：${res.visaImported ?? 0}件\nカレンダー予定同期：${res.calendarSynced ?? 0}件`
    );
  } catch (err) {
    showAlert(err.message || '同期に失敗しました');
  } finally {
    isGasSyncing = false;
    updateView();
  }
};

const executeBonusPlanGeneration = async ({ bonusAmount, wishes, mode }) => {
  if (bonusAmount <= 0) {
    showAlert('ボーナスの手取り額を入力してください。');
    return;
  }
  const summary = getCurrentSummary();
  const furusato = computeFurusatoLimit2026({
    salaryRecords: appData.v2Settings.salaryRecords || [],
    targetYear: yearlyState.year,
    furusatoConfig: appData.v2Settings.furusatoConfig || {},
    fixedCosts: appData.fixedCosts || [],
    allExpenses: summary.allExpenses || [],
    specialTransactions: appData.specialTransactions || []
  });

  const upsertGeneratedBonusPlan = (rawPlan) => {
    const now = new Date();
    const plans = appData.v2Settings.bonusPlans || [];
    const existing = getActiveBonusPlan();
    const normalizedItems = (rawPlan.items || []).map((it) => ({
      ...it,
      id: it.id || generateUUID(),
      usages: Array.isArray(it.usages) ? it.usages : []
    }));
    if (existing) {
      existing.totalAmount = Number(rawPlan.totalAmount) || bonusAmount;
      existing.headline = rawPlan.headline || '';
      existing.rule = rawPlan.rule || '';
      existing.wishes = wishes;
      existing.items = normalizedItems;
      existing.updatedAt = now.toISOString();
      bonusUiState.activePlanId = existing.id;
    } else {
      const created = {
        id: generateUUID(),
        label: `${now.getFullYear()}年${now.getMonth() + 1}月 賞与`,
        date: formatDate(now),
        totalAmount: Number(rawPlan.totalAmount) || bonusAmount,
        headline: rawPlan.headline || '',
        rule: rawPlan.rule || '',
        wishes,
        items: normalizedItems,
        updatedAt: now.toISOString()
      };
      plans.unshift(created);
      appData.v2Settings.bonusPlans = plans;
      bonusUiState.activePlanId = created.id;
    }
    syncLegacyBonusPlan();
  };

  if (mode === 'ai' && getGasWebAppUrl(appData)) {
    bonusUiState.isLoading = true;
    bonusUiState.draftWishes = wishes;
    updateView();
    try {
      const aiPlan = await askMocchiBonusPlan({ appData, summary, furusato, bonusAmount, wishes });
      upsertGeneratedBonusPlan(aiPlan);
      bonusUiState.draftWishes = null;
      await saveData();
    } catch (err) {
      showAlert(err.message || 'もっちAIの提案取得に失敗しました。おすすめ自動配分を使えます。');
    } finally {
      bonusUiState.isLoading = false;
      updateView();
    }
    return;
  }

  const plan = buildDefaultBonusPlan({ bonusAmount, summary, furusato });
  upsertGeneratedBonusPlan(plan);
  bonusUiState.draftWishes = null;
  await saveData();
  updateView();
};

const runMocchiConsultation = async () => {
  if (aiState.isLoading) return;
  if (!aiState.question && !aiState.imageBase64) {
    aiState.errorMsg = '写真を撮ってタグを選ぶか、声でもっちに話しかけてね。';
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
      photoTag: aiState.photoTag,
      estimatedPrice: aiState.estimatedPrice,
      imageBase64: aiState.imageBase64,
      imageMimeType: aiState.imageMimeType
    });
    aiState.result = judgment;
    if (aiState.ttsEnabled && judgment.spokenSummary) speakJapanese(judgment.spokenSummary);
  } catch (err) {
    aiState.errorMsg = err.message || 'もっちへの相談中にエラーが発生しました';
  } finally {
    aiState.isLoading = false;
    updateView();
  }
};

const syncTodoistShoppingList = async ({ silent = false } = {}) => {
  if (!currentUser || !appData || !getGasWebAppUrl(appData) || isTodoistSyncing) return;
  if (silent && Date.now() - lastTodoistAutoSyncAt < 3000) return;

  const preserveTodoInput = () => {
    const inputEl = document.getElementById('new-todo-text');
    const dueEl = document.getElementById('new-todo-due');
    return {
      val: inputEl ? inputEl.value : '',
      due: dueEl ? dueEl.value : '',
      focused: document.activeElement === inputEl
    };
  };
  const restoreTodoInput = (snap) => {
    if (!snap || (!snap.val && !snap.focused)) return;
    const inputEl = document.getElementById('new-todo-text');
    const dueEl = document.getElementById('new-todo-due');
    if (inputEl && snap.val) inputEl.value = snap.val;
    if (dueEl && snap.due) dueEl.value = snap.due;
    if (inputEl && snap.focused) {
      inputEl.focus();
      inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
    }
  };

  isTodoistSyncing = true;
  const startDraft = preserveTodoInput();
  updateView();
  restoreTodoInput(startDraft);

  try {
    // 1. Push any local un-synced items to Todoist「買い物リスト」project
    let pushed = 0;
    let updated = false;
    for (const item of appData.todoList) {
      if (isShoppingListTodo(item) && !item.todoistId) {
        const addRes = await todoistAddTask(appData, {
          content: item.text,
          dueString: item.dueString || ''
        });
        if (addRes.todoistId) {
          item.todoistId = String(addRes.todoistId);
          pushed++;
          updated = true;
        }
      }
    }

    // 2. Pull tasks from Todoist「買い物リスト」project
    const res = await todoistPullTasks(appData);
    const tasks = res.tasks || [];
    const remoteIds = new Set(tasks.map((t) => String(t.id)));
    let added = 0;

    // Remove synced items that were completed or moved out of Todoist「買い物リスト」
    const beforeLen = appData.todoList.length;
    appData.todoList = appData.todoList.filter((item) => {
      if (!item.todoistId) return true;
      return remoteIds.has(String(item.todoistId));
    });
    const removed = Math.max(0, beforeLen - appData.todoList.length);
    if (removed > 0) updated = true;

    tasks.forEach((t) => {
      const existing = appData.todoList.find(
        (x) => String(x.todoistId) === String(t.id) || (isShoppingListTodo(x) && x.text === t.content)
      );
      if (existing) {
        if (String(existing.todoistId || '') !== String(t.id)) {
          existing.todoistId = String(t.id);
          updated = true;
        }
        if (t.dueString && existing.dueString !== t.dueString) {
          existing.dueString = t.dueString;
          updated = true;
        }
        existing.tags = [SHOPPING_TAG];
      } else {
        appData.todoList.push({
          id: generateUUID(),
          text: t.content,
          todoistId: String(t.id),
          dueString: t.dueString || '',
          tags: [SHOPPING_TAG]
        });
        added++;
        updated = true;
      }
    });

    lastTodoistAutoSyncAt = Date.now();
    if (updated) {
      await saveData();
      refreshMocchiComment();
    }
    if (!silent) {
      const syncedTotal = appData.todoList.filter((t) => isShoppingListTodo(t) && t.todoistId).length;
      const diffParts = [`新規送信：${pushed}件`, `新規取得：${added}件`];
      if (removed > 0) diffParts.push(`完了反映：${removed}件`);
      const extraNote =
        pushed === 0 && added === 0 && removed === 0
          ? '\nすでに最新の状態です（KAKEIBOで「追加」した項目は登録時に自動でTodoistへ送信されています）。'
          : '';
      showAlert(
        `Todoist「${SHOPPING_TAG}」プロジェクトと同期しました。\n同期済の項目：${syncedTotal}件\n${diffParts.join(' / ')}${extraNote}`
      );
    }
  } catch (err) {
    if (!silent) {
      showAlert(err.message || 'Todoistとの同期に失敗しました');
    } else {
      console.warn('Todoist auto-sync failed:', err);
    }
  } finally {
    isTodoistSyncing = false;
    const endDraft = preserveTodoInput();
    updateView();
    restoreTodoInput(endDraft);
  }
};

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (isFilePickerOpen) {
      setTimeout(() => { isFilePickerOpen = false; }, 1500);
      return;
    }
    const todayStr = formatDate(new Date());
    const dateChanged = todayStr !== lastSeenDateStr;
    if (dateChanged) {
      lastSeenDateStr = todayStr;
      viewCycleDate = new Date();
      selectedCalendarDate = todayStr;
    }
    if (currentUser && appData) {
      syncPixelWidgetSummary(getCurrentSummary(), true).catch(() => {});
      if (dateChanged) {
        updateView();
      } else if (activeTab === 'home' && !isAnyModalOpen()) {
        refreshMocchiComment();
        updateView();
      }
    }
    if (activeTab === 'todo') {
      syncTodoistShoppingList({ silent: true });
    }
  }
});

// --- Click Handlers ---
document.body.addEventListener('click', async (e) => {
  if (e.target.closest('#login-btn')) {
    try { await loginWithGoogle(); } catch (err) { showAlert('ログインに失敗しました: ' + err.message); }
    return;
  }
  if (e.target.closest('#logout-btn')) { showConfirm('ログアウトしますか？', () => logoutUser()); return; }

  const navBtn = e.target.closest('.nav-btn');
  if (navBtn) {
    activeTab = navBtn.dataset.tab;
    if (activeTab === 'home') refreshMocchiComment();
    updateView();
    if (activeTab === 'todo') syncTodoistShoppingList({ silent: true });
    return;
  }

  if (e.target.closest('#close-quick-ai-btn') || e.target.id === 'quick-ai-backdrop') {
    modalState.quickAi.isOpen = false;
    updateView();
    return;
  }

  if (e.target.closest('#mocchi-dismiss-btn')) {
    if (mocchiAutoHideTimer) clearTimeout(mocchiAutoHideTimer);
    mocchiBubbleVisible = false;
    updateView();
    return;
  }
  if (e.target.closest('#mocchi-refresh-comment-btn') || e.target.closest('#mocchi-tap-btn')) {
    refreshMocchiComment();
    updateView();
    return;
  }

  // Calendar Day Selection & Quick-Add for Specific Day
  const calDayBtn = e.target.closest('.cal-day-btn');
  if (calDayBtn) {
    selectedCalendarDate = calDayBtn.dataset.date;
    updateView();
    return;
  }
  const calAddBtn = e.target.closest('.cal-add-for-day-btn');
  if (calAddBtn) {
    quickAddState.isOpen = true;
    quickAddState.date = calAddBtn.dataset.date || formatDate(new Date());
    quickAddState.categoryId = null;
    quickAddState.paymentMethod = 'card';
    quickAddState.isSmallTreat = false;
    renderModals();
    setTimeout(() => document.getElementById('qa-amount')?.focus(), 80);
    return;
  }

  if (e.target.closest('#ai-close-result-btn')) {
    aiState.result = null;
    aiState.question = '';
    aiState.photoTag = '';
    aiState.imagePreviewUrl = '';
    aiState.imageBase64 = '';
    aiState.errorMsg = '';
    updateView();
    return;
  }

  // Budget Mode Explanation Bottom Sheet
  if (e.target.closest('#open-budget-mode-sheet-btn')) {
    modalState.budgetMode.isOpen = true;
    renderModals();
    return;
  }
  if (e.target.closest('#close-budget-mode-sheet-btn')) {
    modalState.budgetMode.isOpen = false;
    renderModals();
    return;
  }
  const selModeBtn = e.target.closest('.select-budget-mode-btn');
  if (selModeBtn) {
    appData.v2Settings.budgetMode = selModeBtn.dataset.mode;
    modalState.budgetMode.isOpen = false;
    await saveData();
    updateView();
    return;
  }

  // VISA Startup Review Modal Actions
  if (e.target.closest('#open-visa-review-btn')) {
    const { pending } = getPendingVisaStatus();
    modalState.visaReview.isOpen = true;
    modalState.visaReview.categoryDrafts = {};
    pending.forEach((p) => {
      modalState.visaReview.categoryDrafts[p.id] = String(p.categoryId ?? 'unassigned');
    });
    renderModals();
    return;
  }
  if (e.target.closest('#close-visa-review-btn')) {
    modalState.visaReview.isOpen = false;
    renderModals();
    return;
  }
  const patchLocalAutoExpense = (docId, fields) => {
    autoExpenses = autoExpenses.map((item) =>
      String(item.id) === String(docId) ? { ...item, ...fields } : item
    );
  };
  const confirmOneBtn = e.target.closest('.visa-review-confirm-one');
  if (confirmOneBtn && currentUser) {
    const id = confirmOneBtn.dataset.id;
    const catVal = modalState.visaReview.categoryDrafts[id] || 'unassigned';
    const catParsed = catVal === 'unassigned' ? 'unassigned' : Number(catVal) || catVal;
    const patch = { categoryId: catParsed, reviewStatus: 'confirmed' };
    try {
      await updateAutoExpenseDoc(currentUser.uid, id, patch);
      patchLocalAutoExpense(id, patch);
      appData.v2Settings.reviewedAutoExpenseIds[id] = 'confirmed';
      if (getPendingVisaStatus().pending.length === 0) modalState.visaReview.isOpen = false;
      updateView();
      await saveData();
    } catch (err) {
      console.error('VISA review confirm error:', err);
      showAlert('VISA明細の確定に失敗しました。通信状況や権限設定をご確認ください。');
    }
    return;
  }
  const ignoreOneBtn = e.target.closest('.visa-review-ignore-one');
  if (ignoreOneBtn && currentUser) {
    const id = ignoreOneBtn.dataset.id;
    const patch = { is_deleted: true, reviewStatus: 'duplicate_ignored' };
    try {
      await updateAutoExpenseDoc(currentUser.uid, id, patch);
      patchLocalAutoExpense(id, patch);
      appData.v2Settings.reviewedAutoExpenseIds[id] = 'ignored';
      if (getPendingVisaStatus().pending.length === 0) modalState.visaReview.isOpen = false;
      updateView();
      await saveData();
    } catch (err) {
      console.error('VISA review ignore error:', err);
      showAlert('手入力済としての除外に失敗しました。');
    }
    return;
  }
  if (e.target.closest('#visa-review-confirm-all-btn') && currentUser) {
    const { pending } = getPendingVisaStatus();
    try {
      for (const item of pending) {
        const catVal = modalState.visaReview.categoryDrafts[item.id] ?? String(item.categoryId ?? 'unassigned');
        const catParsed = catVal === 'unassigned' ? 'unassigned' : Number(catVal) || catVal;
        const patch = { categoryId: catParsed, reviewStatus: 'confirmed' };
        await updateAutoExpenseDoc(currentUser.uid, item.id, patch);
        patchLocalAutoExpense(item.id, patch);
        appData.v2Settings.reviewedAutoExpenseIds[item.id] = 'confirmed';
      }
      modalState.visaReview.isOpen = false;
      updateView();
      await saveData();
    } catch (err) {
      console.error('VISA review confirm-all error:', err);
      showAlert('VISA明細の一括確定に失敗しました。');
    }
    return;
  }

  // Quick-Add Bottom Sheet (opened from bottom nav center button)
  const rerenderQuickAddKeepingInputs = () => {
    const amt = document.getElementById('qa-amount')?.value || '';
    const memo = document.getElementById('qa-memo')?.value || '';
    const dateVal = document.getElementById('qa-date')?.value || quickAddState.date;
    quickAddState.date = dateVal;
    renderModals();
    if (document.getElementById('qa-amount')) document.getElementById('qa-amount').value = amt;
    if (document.getElementById('qa-memo')) document.getElementById('qa-memo').value = memo;
  };

  if (e.target.closest('#nav-quick-add-btn') || e.target.closest('#fab-quick-add')) {
    quickAddState.isOpen = true;
    quickAddState.date = formatDate(new Date());
    quickAddState.categoryId = null;
    quickAddState.paymentMethod = 'card';
    quickAddState.isSmallTreat = false;
    renderModals();
    setTimeout(() => document.getElementById('qa-amount')?.focus(), 80);
    return;
  }
  if (e.target.closest('#close-quick-add-btn')) { quickAddState.isOpen = false; renderModals(); return; }
  const qaTypeBtn = e.target.closest('.qa-type-btn');
  if (qaTypeBtn) {
    quickAddState.type = qaTypeBtn.dataset.type;
    quickAddState.categoryId = null;
    rerenderQuickAddKeepingInputs();
    return;
  }
  const qaCatBtn = e.target.closest('.qa-cat-btn');
  if (qaCatBtn) {
    quickAddState.categoryId = qaCatBtn.dataset.id;
    rerenderQuickAddKeepingInputs();
    return;
  }
  const qaPayBtn = e.target.closest('.qa-payment-btn');
  if (qaPayBtn) {
    quickAddState.paymentMethod = qaPayBtn.dataset.method === 'cash' ? 'cash' : 'card';
    rerenderQuickAddKeepingInputs();
    return;
  }
  const qaTreatBtn = e.target.closest('.qa-treat-btn');
  if (qaTreatBtn) {
    quickAddState.isSmallTreat = qaTreatBtn.dataset.treat === '1';
    rerenderQuickAddKeepingInputs();
    return;
  }

  // Salary Modal
  if (e.target.closest('#open-salary-modal-btn')) { modalState.salary.isOpen = true; renderModals(); return; }
  if (e.target.closest('#close-salary-modal-btn')) { modalState.salary.isOpen = false; renderModals(); return; }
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

  // Yearly navigation & Average cycle toggle
  const yearBtn = e.target.closest('.yearly-year-btn');
  if (yearBtn) { yearlyState.year += Number(yearBtn.dataset.delta || 0); updateView(); return; }
  const subTabBtn = e.target.closest('.yearly-subtab-btn');
  if (subTabBtn) { yearlyState.subTab = subTabBtn.dataset.subtab; updateView(); return; }
  const jumpHistoryBtn = e.target.closest('.jump-cycle-history-btn');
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
  const toggleAvgCycleBtn = e.target.closest('.toggle-avg-cycle-btn');
  if (toggleAvgCycleBtn) {
    const key = toggleAvgCycleBtn.dataset.cycleKey;
    const currentlyIncluded = toggleAvgCycleBtn.dataset.included === '1';
    const cfg = appData.v2Settings.averageConfig;
    cfg.excludeCycles = (cfg.excludeCycles || []).filter((k) => k !== key);
    cfg.includeCycles = (cfg.includeCycles || []).filter((k) => k !== key);
    if (currentlyIncluded) cfg.excludeCycles.push(key);
    else cfg.includeCycles.push(key);
    await saveData();
    updateView();
    return;
  }

  // Todoist Two-Way Sync (Push un-synced items + Pull 買い物リスト project from Todoist)
  if (e.target.closest('#pull-todoist-btn')) {
    await syncTodoistShoppingList({ silent: false });
    return;
  }

  // Reserves & Calendar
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
  const toggleCalBtn = e.target.closest('.toggle-cal-include-btn');
  if (toggleCalBtn && currentUser) {
    const ev = calendarEvents.find((c) => String(c.id) === String(toggleCalBtn.dataset.id));
    if (ev) await updateCalendarEventDoc(currentUser.uid, ev.id, { included: ev.included === false });
    return;
  }
  const delCalBtn = e.target.closest('.del-cal-event-btn');
  if (delCalBtn && currentUser) {
    const evId = delCalBtn.dataset.id;
    const ev = calendarEvents.find((c) => String(c.id) === String(evId));
    showConfirm(`「${ev?.title || 'この予定'}」を出費予定から削除しますか？`, async () => {
      try {
        await updateCalendarEventDoc(currentUser.uid, evId, { is_deleted: true });
        calendarEvents = calendarEvents.map((c) =>
          String(c.id) === String(evId) ? { ...c, is_deleted: true } : c
        );
        modalState.editCalEvent = { isOpen: false, eventId: null };
        updateView();
        syncPixelWidgetSummary(getCurrentSummary(), true).catch(() => {});
      } catch (err) {
        console.error('Calendar event delete failed:', err);
        showAlert('予定の削除に失敗しました。通信状況をご確認ください。');
      }
    });
    return;
  }

  const settleCalBtn = e.target.closest('.settle-cal-event-btn');
  if (settleCalBtn && currentUser) {
    const evId = settleCalBtn.dataset.id;
    const ev = calendarEvents.find((c) => String(c.id) === String(evId));
    if (ev) {
      quickAddState.isOpen = true;
      quickAddState.type = 'expense';
      quickAddState.categoryId = null;
      quickAddState.isSmallTreat = false;
      quickAddState.date = formatDate(new Date());
      quickAddState.settlingCalEventId = ev.id;
      renderModals();
      setTimeout(() => {
        const amtEl = document.getElementById('qa-amount');
        const memoEl = document.getElementById('qa-memo');
        if (amtEl && Number(ev.estimatedAmount) > 0) amtEl.value = String(ev.estimatedAmount);
        if (memoEl) memoEl.value = ev.title || '';
        amtEl?.focus();
      }, 60);
    }
    return;
  }

  const editCalBtn = e.target.closest('.edit-cal-amount-btn');
  if (editCalBtn && currentUser) {
    modalState.editCalEvent = { isOpen: true, eventId: editCalBtn.dataset.id };
    renderModals();
    setTimeout(() => document.getElementById('edit-cal-amount')?.focus(), 80);
    return;
  }
  if (e.target.closest('#close-edit-cal-btn') || e.target.closest('#cancel-edit-cal-btn')) {
    modalState.editCalEvent = { isOpen: false, eventId: null };
    renderModals();
    return;
  }
  const calPresetBtn = e.target.closest('.cal-preset-btn');
  if (calPresetBtn) {
    const input = document.getElementById('edit-cal-amount');
    if (input) input.value = calPresetBtn.dataset.amt;
    return;
  }

  if (e.target.closest('#quick-sync-gas-btn') || e.target.closest('#manual-gas-sync-btn')) { runManualSync(); return; }
  if (e.target.closest('#save-gas-url-btn')) {
    const url = document.getElementById('gas-url-input')?.value?.trim() || '';
    appData.v2Settings.gasWebAppUrl = url;
    setGasWebAppUrl(url);
    await saveData();
    showAlert('GAS WebアプリURLを保存しました。');
    updateView();
    return;
  }

  // Mascot "もっち" Consultation Controls (auto-triggered on photo tag or voice stop)
  const photoTagBtn = e.target.closest('.ai-photo-tag-btn');
  if (photoTagBtn) {
    if (aiState.isLoading) return;
    aiState.photoTag = photoTagBtn.dataset.tag;
    aiState.errorMsg = '';
    runMocchiConsultation();
    return;
  }
  if (e.target.closest('#ai-clear-image-btn')) {
    aiState.imagePreviewUrl = '';
    aiState.imageBase64 = '';
    aiState.imageMimeType = '';
    aiState.photoTag = '';
    aiState.errorMsg = '';
    updateView();
    return;
  }
  if (e.target.closest('#ai-clear-text-btn')) {
    aiState.question = '';
    aiState.errorMsg = '';
    updateView();
    return;
  }
  if (e.target.closest('#ai-retry-btn')) {
    runMocchiConsultation();
    return;
  }
  if (e.target.closest('#ai-tts-toggle-btn')) {
    aiState.ttsEnabled = !aiState.ttsEnabled;
    updateView();
    return;
  }
  if (e.target.closest('#ai-voice-btn')) {
    if (aiState.isLoading) return;
    if (aiState.isRecording) {
      aiState.isRecording = false;
      aiState.recognition?.stop();
      updateView();
      return;
    }
    aiState.errorMsg = '';
    aiState.question = '';
    aiState.result = null;
    aiState.isRecording = true;
    updateView();
    aiState.recognition = startVoiceRecognition({
      onInterim: (text) => {
        aiState.question = text;
        const el = document.getElementById('ai-transcript-text');
        if (el) el.textContent = text || 'そのまま話しかけてください…';
      },
      onError: (msg) => {
        aiState.errorMsg = msg;
        aiState.isRecording = false;
        aiState.recognition = null;
        updateView();
      },
      onFinished: (fullText, hadError) => {
        aiState.isRecording = false;
        aiState.recognition = null;
        if (fullText) aiState.question = fullText;
        if (!hadError && aiState.question.trim()) {
          runMocchiConsultation();
        } else {
          updateView();
        }
      }
    });
    if (!aiState.recognition) {
      aiState.isRecording = false;
      updateView();
    }
    return;
  }

  const resistBtn = e.target.closest('#ai-resist-btn');
  if (resistBtn && currentUser) {
    const amount = parseInt(resistBtn.dataset.amount, 10) || 400;
    const itemName = resistBtn.dataset.item || '購入見送り';
    await addResistanceDoc(currentUser.uid, {
      id: generateUUID(),
      date: formatDate(new Date()),
      amount,
      itemName,
      createdAt: new Date().toISOString()
    });
    aiState.result = null;
    aiState.question = '';
    aiState.photoTag = '';
    aiState.estimatedPrice = '';
    aiState.imagePreviewUrl = '';
    aiState.imageBase64 = '';
    showAlert(`ナイス判断！ ${formatCurrency(amount)} の見送りを記録しました。`);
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
    showAlert(`${formatCurrency(amount)} を支出として記録しました。`);
    updateView();
    return;
  }
  const delResistBtn = e.target.closest('.del-resistance-btn');
  if (delResistBtn && currentUser) { await deleteResistanceDoc(currentUser.uid, delResistBtn.dataset.id); return; }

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
        try {
          await updateAutoExpenseDoc(currentUser.uid, expId, { is_deleted: true });
        } catch (err) {
          console.error('VISA delete error:', err);
          showAlert('VISA明細の削除に失敗しました。');
          return;
        }
      } else {
        appData.expenses = appData.expenses.map((exp) =>
          String(exp.id) === String(expId) ? { ...exp, is_deleted: true } : exp
        );
        await saveData();
      }
      modalState.editExp = { isOpen: false, expId: null, source: 'manual' };
      updateView();
    });
    return;
  }

  // Settings & CSV modal buttons
  if (e.target.closest('#copy-widget-feed-url-btn') && currentUser) {
    await syncPixelWidgetSummary(getCurrentSummary(), true);
    const token = appData.v2Settings?.widgetFeedToken || '';
    const url = getWidgetFeedUrl(currentUser.uid, token);
    if (!url) {
      showAlert('URLを生成できませんでした。再読み込みしてお試しください。');
      return;
    }
    updateView();
    try {
      await navigator.clipboard.writeText(url);
      showAlert('KWGT用のウィジェットURLをコピーしました（最新データも送信済）。\nKWGTのグローバル変数「url」にそのまま貼り付けて保存してください。');
    } catch {
      const inp = document.getElementById('widget-feed-url-input');
      if (inp) { inp.select(); document.execCommand?.('copy'); }
      showAlert('URL欄を選択しました。コピーしてKWGTの「url」に貼り付けてください。');
    }
    return;
  }

  if (e.target.closest('#rotate-widget-feed-url-btn') && currentUser) {
    showConfirm('ウィジェット用URLを新しく再発行しますか？（古いURLは使えなくなります）', async () => {
      const oldToken = appData.v2Settings?.widgetFeedToken || '';
      const newToken = generateWidgetFeedToken();
      appData.v2Settings.widgetFeedToken = newToken;
      lastWidgetSyncHash = '';
      await saveData();
      if (oldToken) deleteWidgetFeedDoc(currentUser.uid, oldToken).catch(() => {});
      await syncPixelWidgetSummary(getCurrentSummary(), true);
      updateView();
      showAlert('新しいウィジェットURLを発行しました。「URLをコピー」からKWGTへ設定してください。');
    });
    return;
  }

  if (e.target.closest('#save-budget-btn')) {
    appData.budget.monthly = Number(document.getElementById('budget-month-input')?.value) || 0;
    await saveData();
    showAlert('基準予算を保存しました。');
    updateView();
    return;
  }
  if (e.target.closest('#trigger-csv-import-btn')) {
    isFilePickerOpen = true;
    document.getElementById('csv-file-input')?.click();
    return;
  }
  if (e.target.closest('#close-csv-modal')) { modalState.importCsv = { isOpen: false, items: [], filter: 'new' }; renderModals(); return; }
  const csvFilterBtn = e.target.closest('.csv-filter-btn');
  if (csvFilterBtn) { modalState.importCsv.filter = csvFilterBtn.dataset.filter; renderModals(); return; }
  if (e.target.closest('#exec-csv-import-btn')) {
    const selected = modalState.importCsv.items.filter((i) => i.selected);
    if (!selected.length) { showAlert('登録する項目が選択されていません。'); return; }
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
    modalState.importCsv = { isOpen: false, items: [], filter: 'new' };
    showAlert(`${selected.length}件の明細を一括補完しました。`);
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

  // Info Help Tooltip ("i" button)
  const infoBtn = e.target.closest('.info-help-btn');
  if (infoBtn) {
    const info = INFO_HELP_TOPICS[infoBtn.dataset.topic];
    if (info) {
      modalState.infoHelp = { isOpen: true, title: info.title, body: info.body };
      renderModals();
    }
    return;
  }
  if (e.target.closest('#close-info-help-btn') || e.target.closest('#ok-info-help-btn')) {
    modalState.infoHelp = { isOpen: false, title: '', body: '' };
    renderModals();
    return;
  }

  // History-Learning Auto-Classify Modal
  const openAutoClassify = (scope = 'all') => {
    const summary = getCurrentSummary();
    const suggestions = buildAutoClassifySuggestions({
      allExpenses: summary.allExpenses,
      categories: appData.categories,
      targetCycle: scope === 'cycle' ? summary.cycle : null
    });
    modalState.autoClassify = { isOpen: true, scope, items: suggestions };
    renderModals();
  };
  if (e.target.closest('#open-auto-classify-btn')) {
    const summary = getCurrentSummary();
    const cycleSuggestions = buildAutoClassifySuggestions({
      allExpenses: summary.allExpenses,
      categories: appData.categories,
      targetCycle: summary.cycle
    });
    openAutoClassify(cycleSuggestions.length > 0 ? 'cycle' : 'all');
    return;
  }
  if (e.target.closest('#close-auto-classify-btn')) {
    modalState.autoClassify = { isOpen: false, scope: 'all', items: [] };
    renderModals();
    return;
  }
  const acScopeBtn = e.target.closest('.ac-scope-btn');
  if (acScopeBtn) {
    openAutoClassify(acScopeBtn.dataset.scope);
    return;
  }
  if (e.target.closest('#exec-auto-classify-btn')) {
    const targets = (modalState.autoClassify.items || []).filter(
      (i) => i.selected && i.suggestedCategoryId && String(i.suggestedCategoryId) !== 'unassigned'
    );
    if (targets.length === 0) {
      showAlert('分類を適用する項目が選択されていません。');
      return;
    }
    let manualChanged = false;
    for (const item of targets) {
      const parsedCat = Number(item.suggestedCategoryId) || item.suggestedCategoryId;
      if (item.source === 'gmail_visa' && currentUser) {
        try {
          await updateAutoExpenseDoc(currentUser.uid, item.id, { categoryId: parsedCat, reviewStatus: 'confirmed' });
        } catch (err) {
          console.error('Auto-classify VISA error:', err);
        }
      } else {
        const target = appData.expenses.find((exp) => String(exp.id) === String(item.id));
        if (target) {
          target.categoryId = parsedCat;
          manualChanged = true;
        }
      }
    }
    if (manualChanged) await saveData();
    modalState.autoClassify = { isOpen: false, scope: 'all', items: [] };
    showAlert(`${targets.length}件の未分類明細を一括分類しました。`);
    updateView();
    return;
  }

  // Bonus Voice Consultation (1st tap = start continuous listening, 2nd tap = stop & auto-run AI allocation!)
  if (e.target.closest('#bonus-voice-btn')) {
    if (bonusUiState.isLoading) return;
    if (bonusUiState.isRecording) {
      bonusUiState.isRecording = false;
      bonusUiState.recognition?.stop();
      updateView();
      return;
    }
    const currentAmt = parseInt(document.getElementById('bonus-plan-amount')?.value, 10) || 200000;
    bonusUiState.isRecording = true;
    bonusUiState.draftWishes = '';
    updateView();
    bonusUiState.recognition = startVoiceRecognition({
      onInterim: (text) => {
        bonusUiState.draftWishes = text;
        const ta = document.getElementById('bonus-plan-wishes');
        if (ta) ta.value = text;
      },
      onError: (msg) => {
        bonusUiState.isRecording = false;
        bonusUiState.recognition = null;
        showAlert(msg);
        updateView();
      },
      onFinished: (fullText, hadError) => {
        bonusUiState.isRecording = false;
        bonusUiState.recognition = null;
        if (fullText) bonusUiState.draftWishes = fullText;
        if (!hadError && (bonusUiState.draftWishes || '').trim()) {
          const amtEl = document.getElementById('bonus-plan-amount');
          const finalAmt = parseInt(amtEl?.value, 10) || currentAmt;
          executeBonusPlanGeneration({
            bonusAmount: finalAmt,
            wishes: bonusUiState.draftWishes.trim(),
            mode: 'ai'
          });
        } else {
          updateView();
        }
      }
    });
    if (!bonusUiState.recognition) {
      bonusUiState.isRecording = false;
      updateView();
    }
    return;
  }

  // Multi-Bonus Selector, Donut Chart Mode & Actual Usage Modals
  const selectBonusPlanBtn = e.target.closest('.select-bonus-plan-btn');
  if (selectBonusPlanBtn) {
    bonusUiState.activePlanId = selectBonusPlanBtn.dataset.id;
    bonusUiState.draftWishes = null;
    syncLegacyBonusPlan();
    updateView();
    return;
  }

  if (e.target.closest('#new-bonus-plan-btn')) {
    const now = new Date();
    const defaultLabel = `${now.getFullYear()}年${now.getMonth() + 1}月 賞与`;
    const label = prompt('新しいボーナスの名前を入力してください（例：2027年夏 賞与）', defaultLabel);
    if (label && label.trim()) {
      const created = {
        id: generateUUID(),
        label: label.trim(),
        date: formatDate(now),
        totalAmount: 200000,
        headline: '',
        rule: '',
        wishes: '',
        items: [],
        updatedAt: now.toISOString()
      };
      if (!Array.isArray(appData.v2Settings.bonusPlans)) appData.v2Settings.bonusPlans = [];
      appData.v2Settings.bonusPlans.unshift(created);
      bonusUiState.activePlanId = created.id;
      bonusUiState.draftWishes = '';
      syncLegacyBonusPlan();
      await saveData();
      updateView();
    }
    return;
  }

  const bonusChartViewBtn = e.target.closest('.bonus-chart-view-btn');
  if (bonusChartViewBtn) {
    bonusUiState.chartView = bonusChartViewBtn.dataset.view === 'actual' ? 'actual' : 'budget';
    updateView();
    return;
  }

  const openBonusUsageBtn = e.target.closest('.open-bonus-usage-btn');
  if (openBonusUsageBtn) {
    modalState.bonusUsage = { isOpen: true, itemId: openBonusUsageBtn.dataset.id };
    renderModals();
    setTimeout(() => document.getElementById('bonus-usage-amount')?.focus(), 80);
    return;
  }
  if (e.target.closest('#close-bonus-usage-btn') || e.target.closest('#cancel-bonus-usage-btn')) {
    modalState.bonusUsage = { isOpen: false, itemId: null };
    renderModals();
    return;
  }

  const delBonusUsageBtn = e.target.closest('.del-bonus-usage-btn');
  if (delBonusUsageBtn) {
    const plan = getActiveBonusPlan();
    const item = plan?.items?.find((i) => String(i.id) === String(delBonusUsageBtn.dataset.itemId));
    if (item && Array.isArray(item.usages)) {
      item.usages = item.usages.filter((u) => String(u.id) !== String(delBonusUsageBtn.dataset.usageId));
      const newSum = item.usages.reduce((s, u) => s + (Number(u.amount) || 0), 0);
      item.done = Number(item.amount) > 0 && newSum >= Number(item.amount);
      syncLegacyBonusPlan();
      await saveData();
      updateView();
    }
    return;
  }

  // Push Bonus Plan items as actionable tasks into KAKEIBO & Todoist!
  if (e.target.closest('#bonus-push-todoist-btn')) {
    const plan = getActiveBonusPlan();
    const targets = (plan?.items || []).filter((it) => !it.done && Number(it.amount) > 0);
    if (!targets.length) {
      showAlert('未完了の配分枠がありません。');
      return;
    }
    let createdCount = 0;
    let todoistCount = 0;
    for (const it of targets) {
      const taskText = `【ボーナス】${it.name}（${formatCurrency(it.amount)}）`;
      const exists = appData.todoList.some((t) => t.text === taskText);
      if (exists) continue;
      const newTodo = {
        id: generateUUID(),
        text: taskText,
        dueString: '',
        todoistId: '',
        tags: [SHOPPING_TAG]
      };
      appData.todoList.push(newTodo);
      createdCount++;
      if (getGasWebAppUrl(appData)) {
        try {
          const res = await todoistAddTask(appData, { content: taskText, labels: [SHOPPING_TAG] });
          if (res.todoistId) {
            newTodo.todoistId = String(res.todoistId);
            todoistCount++;
          }
        } catch {
          // Keep locally for later sync
        }
      }
    }
    if (createdCount > 0) await saveData();
    showAlert(
      createdCount > 0
        ? `リストへ ${createdCount}件の実行タスクを登録しました${todoistCount > 0 ? `（Todoistにも ${todoistCount}件連携済）` : ''}。`
        : 'すべての項目はすでにリストへ登録済みです。'
    );
    updateView();
    return;
  }

  // Apply Bonus Plan to Special Expenses & Furusato Tracker!
  if (e.target.closest('#bonus-apply-kakeibo-btn')) {
    const plan = getActiveBonusPlan();
    const items = plan?.items || [];
    if (!items.length) return;

    const now = new Date();
    const targetY = yearlyState.year;
    const targetM = now.getMonth() + 1;
    let addedSpecial = 0;
    let updatedFurusato = false;

    items.forEach((it) => {
      const amt = Number(it.amount) || 0;
      if (amt <= 0) return;
      const name = String(it.name || '');
      if (name.includes('ふるさと納税')) {
        if (!appData.v2Settings.furusatoConfig) {
          appData.v2Settings.furusatoConfig = { estimatedAnnualBonus: 0, otherDeductions: 0, donatedThisYear: 0 };
        }
        if (Number(appData.v2Settings.furusatoConfig.donatedThisYear) < amt) {
          appData.v2Settings.furusatoConfig.donatedThisYear = amt;
          updatedFurusato = true;
        }
      }
      // Register spending/allocation plans (skip pure savings transfers) as special expense plans
      if (!/貯蓄|防衛|投資|NISA|クッション/.test(name)) {
        const title = `ボーナス：${name}`;
        const dup = (appData.specialTransactions || []).some(
          (s) => Number(s.year) === targetY && s.name === title && Number(s.amount) === amt
        );
        if (!dup) {
          appData.specialTransactions.push({
            id: generateUUID(),
            year: targetY,
            month: targetM,
            type: 'expense',
            name: title,
            amount: amt,
            memo: it.note || 'ボーナス割り振りから自動登録'
          });
          addedSpecial++;
        }
      }
    });

    if (addedSpecial > 0 || updatedFurusato) await saveData();
    const msgs = [];
    if (addedSpecial > 0) msgs.push(`${targetY}年の特別支出へ ${addedSpecial}件を登録しました`);
    if (updatedFurusato) msgs.push('ふるさと納税の寄付予定額へ反映しました');
    showAlert(msgs.length ? msgs.join('\n') : 'すでに反映済みです。');
    updateView();
    return;
  }

  // Bonus Allocation Plan Item Controls
  const editBonusItemBtn = e.target.closest('.edit-bonus-item-btn');
  if (editBonusItemBtn) {
    const plan = getActiveBonusPlan();
    const item = plan?.items?.find((i) => String(i.id) === String(editBonusItemBtn.dataset.id));
    if (item) {
      const next = prompt(`「${item.name}」の割り振り金額（円）を入力してください`, String(item.amount || 0));
      if (next !== null) {
        const parsed = parseInt(next.replace(/,/g, ''), 10);
        if (!isNaN(parsed) && parsed >= 0) {
          item.amount = parsed;
          syncLegacyBonusPlan();
          await saveData();
          updateView();
        }
      }
    }
    return;
  }
  const delBonusItemBtn = e.target.closest('.del-bonus-item-btn');
  if (delBonusItemBtn) {
    const plan = getActiveBonusPlan();
    if (plan?.items) {
      plan.items = plan.items.filter((i) => String(i.id) !== String(delBonusItemBtn.dataset.id));
      syncLegacyBonusPlan();
      await saveData();
      updateView();
    }
    return;
  }

  if (e.target.id === 'ai-camera-input') {
    isFilePickerOpen = true;
    return;
  }

  // Payslip PDF Import Triggers & Apply
  if (e.target.closest('#trigger-payslip-pdf-btn')) {
    isFilePickerOpen = true;
    document.getElementById('payslip-pdf-input')?.click();
    return;
  }
  if (e.target.closest('#close-payslip-modal-btn') || e.target.closest('#cancel-payslip-modal-btn')) {
    modalState.payslipImport = { isOpen: false, items: [], updateBaseSalary: true };
    renderModals();
    return;
  }
  if (e.target.closest('#exec-payslip-import-btn')) {
    const items = modalState.payslipImport.items || [];
    const updateBase = Boolean(document.getElementById('payslip-update-base-check')?.checked);
    if (!items.length) return;

    items.forEach((p) => {
      const idx = appData.v2Settings.salaryRecords.findIndex(
        (r) => r.monthKey === p.monthKey && Boolean(r.isBonus) === Boolean(p.isBonus)
      );
      const record = {
        id: idx !== -1 ? appData.v2Settings.salaryRecords[idx].id : generateUUID(),
        monthKey: p.monthKey,
        payDate: p.payDate,
        isBonus: Boolean(p.isBonus),
        baseNet: p.baseNet,
        overtimeNet: p.overtimeNet,
        bonusNet: p.bonusNet,
        grossPay: p.grossPay,
        totalDeduction: p.totalDeduction,
        netPay: p.netPay,
        socialInsurance: p.socialInsurance,
        incomeTax: p.incomeTax,
        residentTax: p.residentTax,
        companyHousingRent: p.companyHousingRent,
        dcDeduction: p.dcDeduction,
        overtimeHours: p.overtimeHours,
        ytdGross: p.ytdGross,
        ytdTaxable: p.ytdTaxable,
        ytdSocialInsurance: p.ytdSocialInsurance,
        ytdIncomeTax: p.ytdIncomeTax,
        note: p.fileName || '給与明細PDF',
        source: 'payslip_pdf',
        createdAt: new Date().toISOString()
      };
      if (idx !== -1) appData.v2Settings.salaryRecords[idx] = record;
      else appData.v2Settings.salaryRecords.push(record);
    });

    const regularItems = items.filter((p) => !p.isBonus && p.baseNet > 0).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
    if (updateBase && regularItems.length > 0) {
      appData.v2Settings.incomeProfile.baseSalaryNet = regularItems[0].baseNet;
    }

    if (items[0]?.year) yearlyState.year = items[0].year;
    modalState.payslipImport = { isOpen: false, items: [], updateBaseSalary: true };
    await saveData();
    showAlert(`${items.length}件の給与明細を反映し、ふるさと納税の上限目安を更新しました。`);
    updateView();
    return;
  }

  // Fixed Cost Edit Modal (This Month vs Next Month)
  const editFixedBtn = e.target.closest('.edit-fixed-btn');
  if (editFixedBtn) {
    modalState.editFixed = { isOpen: true, fixedId: editFixedBtn.dataset.id };
    renderModals();
    return;
  }
  if (e.target.closest('#close-edit-fixed-btn') || e.target.closest('#cancel-edit-fixed-btn')) {
    modalState.editFixed = { isOpen: false, fixedId: null };
    renderModals();
    return;
  }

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

// --- Submit Handlers ---
document.body.addEventListener('submit', async (e) => {
  e.preventDefault();

  if (e.target.id === 'quick-add-form') {
    const amount = parseInt(document.getElementById('qa-amount').value, 10);
    const date = document.getElementById('qa-date').value || formatDate(new Date());
    const memo = document.getElementById('qa-memo').value.trim();
    if (isNaN(amount) || amount <= 0) return;
    if (!quickAddState.categoryId) { showAlert('カテゴリを選択してください。'); return; }
    const category = appData.categories.find((c) => String(c.id) === String(quickAddState.categoryId));
    const newExpId = generateUUID();
    const settlingCalId = quickAddState.settlingCalEventId;
    appData.expenses.push({
      id: newExpId,
      date,
      categoryId: category ? category.id : quickAddState.categoryId,
      amount,
      type: category ? category.type : quickAddState.type,
      paymentMethod: quickAddState.type === 'expense' ? quickAddState.paymentMethod : 'cash',
      memo,
      ...(quickAddState.type === 'expense' && quickAddState.isSmallTreat ? { isSmallTreat: true } : {})
    });
    quickAddState.isOpen = false;
    quickAddState.categoryId = null;
    quickAddState.isSmallTreat = false;
    quickAddState.settlingCalEventId = null;
    if (settlingCalId && currentUser) {
      const settledAt = new Date().toISOString();
      updateCalendarEventDoc(currentUser.uid, settlingCalId, {
        included: false,
        settledExpenseId: newExpId,
        settledAt
      }).catch((err) => console.warn('Calendar settle failed:', err));
      calendarEvents = calendarEvents.map((c) =>
        String(c.id) === String(settlingCalId)
          ? { ...c, included: false, settledExpenseId: newExpId, settledAt }
          : c
      );
    }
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
      `${monthKey} の給料を記録しました。\n基本給：${formatCurrency(baseNet)}\n残業代貯蓄：+${formatCurrency(overtimeNet + bonusNet)}`
    );
    updateView();
    return;
  }

  if (e.target.id === 'bonus-plan-gen-form') {
    const bonusAmount = parseInt(document.getElementById('bonus-plan-amount')?.value, 10) || 0;
    const wishes = document.getElementById('bonus-plan-wishes')?.value?.trim() || '';
    const mode = e.submitter?.dataset?.mode || 'quick';
    await executeBonusPlanGeneration({ bonusAmount, wishes, mode });
    return;
  }

  if (e.target.id === 'add-bonus-item-form') {
    const name = document.getElementById('new-bonus-item-name')?.value?.trim();
    const amount = parseInt(document.getElementById('new-bonus-item-amt')?.value, 10);
    if (!name || isNaN(amount) || amount < 0) return;
    let plan = getActiveBonusPlan();
    if (!plan) {
      const now = new Date();
      plan = {
        id: generateUUID(),
        label: `${now.getFullYear()}年${now.getMonth() + 1}月 賞与`,
        date: formatDate(now),
        totalAmount: amount,
        headline: '',
        rule: '',
        wishes: '',
        items: []
      };
      appData.v2Settings.bonusPlans.unshift(plan);
      bonusUiState.activePlanId = plan.id;
    }
    plan.items.push({ id: generateUUID(), name, amount, note: '', done: false, usages: [] });
    syncLegacyBonusPlan();
    await saveData();
    updateView();
    return;
  }

  if (e.target.id === 'add-bonus-usage-form') {
    const itemId = document.getElementById('bonus-usage-item-id')?.value;
    const amount = parseInt(document.getElementById('bonus-usage-amount')?.value, 10);
    const date = document.getElementById('bonus-usage-date')?.value || formatDate(new Date());
    const memo = document.getElementById('bonus-usage-memo')?.value?.trim() || '';
    const addSpecial = Boolean(document.getElementById('bonus-usage-add-special')?.checked);
    if (!itemId || isNaN(amount) || amount <= 0) return;

    const plan = getActiveBonusPlan();
    const item = plan?.items?.find((i) => String(i.id) === String(itemId));
    if (item) {
      if (!Array.isArray(item.usages)) item.usages = [];
      item.usages.push({ id: generateUUID(), date, amount, memo: memo || item.name });
      const totalUsed = item.usages.reduce((s, u) => s + (Number(u.amount) || 0), 0);
      if (Number(item.amount) > 0 && totalUsed >= Number(item.amount)) {
        item.done = true;
      }
      if (String(item.name || '').includes('ふるさと納税')) {
        if (!appData.v2Settings.furusatoConfig) {
          appData.v2Settings.furusatoConfig = { estimatedAnnualBonus: 0, otherDeductions: 0, donatedThisYear: 0 };
        }
        appData.v2Settings.furusatoConfig.donatedThisYear =
          (Number(appData.v2Settings.furusatoConfig.donatedThisYear) || 0) + amount;
      }
      if (addSpecial) {
        const dParts = date.split('-').map(Number);
        appData.specialTransactions.push({
          id: generateUUID(),
          year: dParts[0] || yearlyState.year,
          month: dParts[1] || new Date().getMonth() + 1,
          type: 'expense',
          name: `ボーナス実績：${memo || item.name}`,
          amount,
          memo: `${plan.label || '賞与'}（${item.name}）`
        });
      }
      syncLegacyBonusPlan();
      modalState.bonusUsage = { isOpen: false, itemId: null };
      await saveData();
      updateView();
    }
    return;
  }

  if (e.target.id === 'furusato-config-form') {
    appData.v2Settings.furusatoConfig = {
      estimatedAnnualBonus: Math.max(0, parseInt(document.getElementById('furu-bonus')?.value, 10) || 0),
      donatedThisYear: Math.max(0, parseInt(document.getElementById('furu-donated')?.value, 10) || 0),
      otherDeductions: Math.max(0, parseInt(document.getElementById('furu-other-ded')?.value, 10) || 0)
    };
    await saveData();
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
    showAlert('基本給オンリー防衛ラインを保存しました。');
    updateView();
    return;
  }

  if (e.target.id === 'edit-fixed-form') {
    const id = document.getElementById('edit-fixed-id').value;
    const name = document.getElementById('edit-fixed-name').value.trim();
    const newAmount = parseInt(document.getElementById('edit-fixed-amount').value, 10);
    const withdrawalDay = parseInt(document.getElementById('edit-fixed-day').value, 10);
    const timing = document.querySelector('input[name="fixed-apply-timing"]:checked')?.value || 'this_month';
    if (!name || isNaN(newAmount) || newAmount < 0 || isNaN(withdrawalDay)) return;

    const fc = (appData.fixedCosts || []).find((f) => String(f.id) === String(id));
    if (!fc) return;

    const realCycle = getCycle(new Date());
    const nextCycle = getNextCycle(realCycle);
    fc.name = name;
    fc.withdrawalDay = withdrawalDay;

    if (timing === 'this_month') {
      fc.amount = newAmount;
      delete fc.scheduledAmount;
      delete fc.scheduledFromCycle;
      // Update current cycle's auto-added fixed expense immediately (past cycles stay intact!)
      let updatedExisting = false;
      appData.expenses.forEach((exp) => {
        if (
          !exp.is_deleted &&
          exp.isAutoAdded &&
          exp.cycleKey === realCycle.v1Key &&
          String(exp.fixedCostId) === String(fc.id)
        ) {
          exp.amount = newAmount;
          exp.name = name;
          exp.memo = `${realCycle.month}月度 ${withdrawalDay === 99 ? '月末' : withdrawalDay + '日'}引き落とし`;
          updatedExisting = true;
        }
      });
      if (!updatedExisting) {
        appData.expenses.push({
          id: generateUUID(),
          date: formatDate(realCycle.startDate),
          categoryId: 'fixed_auto',
          fixedCostId: fc.id,
          name,
          amount: newAmount,
          type: 'fixed',
          memo: `${realCycle.month}月度 ${withdrawalDay === 99 ? '月末' : withdrawalDay + '日'}引き落とし`,
          isAutoAdded: true,
          cycleKey: realCycle.v1Key
        });
      }
      await saveData();
      modalState.editFixed = { isOpen: false, fixedId: null };
      showAlert(`「${name}」を当月度（${realCycle.label}）から ${formatCurrency(newAmount)} に変更しました。`);
    } else {
      // Keep current cycle at old amount; schedule new amount starting next cycle!
      fc.scheduledAmount = newAmount;
      fc.scheduledFromCycle = nextCycle.key;
      // If next cycle's auto-added fixed expense already exists, update it too
      appData.expenses.forEach((exp) => {
        if (
          !exp.is_deleted &&
          exp.isAutoAdded &&
          exp.cycleKey === nextCycle.v1Key &&
          String(exp.fixedCostId) === String(fc.id)
        ) {
          exp.amount = newAmount;
          exp.name = name;
          exp.memo = `${nextCycle.month}月度 ${withdrawalDay === 99 ? '月末' : withdrawalDay + '日'}引き落とし`;
        }
      });
      await saveData();
      modalState.editFixed = { isOpen: false, fixedId: null };
      showAlert(`「${name}」は来月度（${nextCycle.label}）から ${formatCurrency(newAmount)} に変更されます。当月度は変更されません。`);
    }
    updateView();
    return;
  }

  if (e.target.id === 'edit-cal-event-form' && currentUser) {
    const id = document.getElementById('edit-cal-id').value;
    const amount = parseInt(document.getElementById('edit-cal-amount').value, 10);
    const included = document.getElementById('edit-cal-included').checked;
    if (isNaN(amount) || amount < 0) return;
    await updateCalendarEventDoc(currentUser.uid, id, { estimatedAmount: amount, included });
    modalState.editCalEvent = { isOpen: false, eventId: null };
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
      try {
        await updateAutoExpenseDoc(currentUser.uid, id, {
          amount,
          date,
          memo,
          cycleKey: c.v1Key,
          ...(catEl ? { categoryId: catEl.value === 'unassigned' ? 'unassigned' : Number(catEl.value) || catEl.value } : {}),
          ...(treatEl ? { isSmallTreat: treatEl.checked } : {})
        });
      } catch (err) {
        console.error('VISA edit error:', err);
        showAlert('VISA明細の更新に失敗しました。');
        return;
      }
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

  if (e.target.id === 'add-todo-form') {
    const text = document.getElementById('new-todo-text').value.trim();
    const dueString = document.getElementById('new-todo-due')?.value || '';
    if (!text) return;

    const newItem = {
      id: generateUUID(),
      text,
      dueString,
      todoistId: '',
      tags: [SHOPPING_TAG]
    };
    appData.todoList.push(newItem);
    refreshMocchiComment();
    await saveData();
    updateView();

    if (getGasWebAppUrl(appData)) {
      try {
        const res = await todoistAddTask(appData, { content: text, dueString, labels: [SHOPPING_TAG] });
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
        showAlert(`リストには追加しましたが、Todoistへの送信に失敗しました。\n${err.message || ''}`);
      }
    }
  }
});

// --- Change Handlers ---
document.body.addEventListener('change', async (e) => {
  if (e.target.classList.contains('visa-review-cat-select')) {
    modalState.visaReview.categoryDrafts[e.target.dataset.id] = e.target.value;
    return;
  }

  if (e.target.id === 'ai-camera-input') {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      aiState.imagePreviewUrl = compressed.dataUrl;
      aiState.imageBase64 = compressed.base64;
      aiState.imageMimeType = compressed.mimeType;
      aiState.photoTag = '';
      aiState.result = null;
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

  if (e.target.id === 'toggle-use-reserves') {
    appData.v2Settings.useReserves = e.target.checked;
    await saveData();
    updateView();
    return;
  }

  if (e.target.id === 'toggle-mom-diff') {
    showMoMDiff = e.target.checked;
    appData.settings.showMoMDiff = showMoMDiff;
    await saveData();
    updateView();
    return;
  }

  if (e.target.classList.contains('bonus-item-done')) {
    const plan = getActiveBonusPlan();
    const item = plan?.items?.find((i) => String(i.id) === String(e.target.dataset.id));
    if (item) {
      item.done = e.target.checked;
      syncLegacyBonusPlan();
      await saveData();
      updateView();
    }
    return;
  }

  if (e.target.id === 'payslip-pdf-input') {
    isFilePickerOpen = false;
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const triggerBtn = document.getElementById('trigger-payslip-pdf-btn');
    const origBtnHTML = triggerBtn ? triggerBtn.innerHTML : '';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.innerHTML = '<span>読込中...</span>';
    }
    try {
      const parsedList = [];
      for (const f of files) {
        const parsed = await extractPayslipFromPdfFile(f);
        if (parsed.netPay > 0 || parsed.grossPay > 0) {
          parsedList.push(parsed);
        }
      }
      e.target.value = '';
      if (!parsedList.length) {
        showAlert('PDFから給与金額を読み取れませんでした。テキスト選択可能な給与明細PDFをお試しください。');
        return;
      }
      parsedList.sort((a, b) => a.monthKey.localeCompare(b.monthKey));
      modalState.payslipImport = { isOpen: true, items: parsedList, updateBaseSalary: true };
      renderModals();
    } catch (err) {
      e.target.value = '';
      showAlert(`PDFの読み取りに失敗しました: ${err.message || err}`);
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.innerHTML = origBtnHTML;
        refreshIcons();
      }
    }
    return;
  }

  if (e.target.id === 'csv-file-input') {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await readCsvFileAutoEncoding(file);
      const summary = getCurrentSummary();
      modalState.importCsv = {
        isOpen: true,
        items: parseVpassCsvText(text, appData, summary.allExpenses),
        filter: 'new'
      };
      e.target.value = '';
      renderModals();
    } catch (err) {
      showAlert(err.message || 'CSVの読み込みに失敗しました');
    }
    return;
  }

  if (e.target.classList.contains('ac-item-check')) {
    const item = modalState.autoClassify.items.find((i) => String(i.id) === String(e.target.dataset.id));
    if (item) item.selected = e.target.checked;
    const countEl = document.getElementById('ac-selected-count');
    if (countEl) {
      countEl.textContent = String(
        modalState.autoClassify.items.filter((i) => i.selected && i.suggestedCategoryId !== 'unassigned').length
      );
    }
    return;
  }
  if (e.target.id === 'ac-check-all') {
    const checked = e.target.checked;
    modalState.autoClassify.items.forEach((i) => {
      i.selected = checked && String(i.suggestedCategoryId) !== 'unassigned';
    });
    renderModals();
    return;
  }
  if (e.target.classList.contains('ac-item-cat-select')) {
    const item = modalState.autoClassify.items.find((i) => String(i.id) === String(e.target.dataset.id));
    if (item) {
      item.suggestedCategoryId = e.target.value;
      item.selected = e.target.value !== 'unassigned';
    }
    const countEl = document.getElementById('ac-selected-count');
    if (countEl) {
      countEl.textContent = String(
        modalState.autoClassify.items.filter((i) => i.selected && i.suggestedCategoryId !== 'unassigned').length
      );
    }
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

const applyPendingRouteHash = () => {
  const hash = (pendingRouteHash || '').trim().toLowerCase();
  if (!hash || !appData) return;
  pendingRouteHash = '';

  if (hash === '#add') {
    hasAutoPromptedVisaReview = true;
    modalState.quickAi.isOpen = false;
    quickAddState.isOpen = true;
    quickAddState.type = 'expense';
    quickAddState.date = formatDate(new Date());
    updateView();
    setTimeout(() => document.getElementById('qa-amount')?.focus(), 80);
  } else if (hash === '#ai') {
    hasAutoPromptedVisaReview = true;
    quickAddState.isOpen = false;
    activeTab = 'home';
    modalState.quickAi.isOpen = true;
    updateView();
  } else if (hash === '#calendar') {
    activeTab = 'calendar';
    updateView();
  } else if (hash === '#todo') {
    activeTab = 'todo';
    updateView();
    syncTodoistShoppingList({ silent: true });
  }

  if (window.location.hash) {
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      // Ignore history errors in restricted frames
    }
  }
};

window.addEventListener('hashchange', () => {
  if (!window.location.hash) return;
  pendingRouteHash = window.location.hash;
  if (appData) applyPendingRouteHash();
});

// --- Auth & Boot ---
onAuthStateChanged(auth, async (user) => {
  const loginScreen = document.getElementById('login-screen');
  const appContainer = document.getElementById('app-container');
  const loginError = document.getElementById('login-error');

  if (unsubscribeAll) { unsubscribeAll(); unsubscribeAll = null; }

  if (user) {
    if (!isAllowedUser(user)) {
      await logoutUser();
      if (loginError) {
        loginError.textContent = 'このアカウントは許可されていません。';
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
          applyPendingRouteHash();
          maybeOpenStartupVisaReview();
        } else {
          appData = JSON.parse(JSON.stringify(initialData));
          sanitizeAppData();
          updateView();
          showAlert('データが見つかりません。誤上書きを防ぐため自動保存を停止しています。');
        }
      },
      onAutoExpenses: (items) => {
        autoExpenses = items;
        if (appData) {
          updateView();
          maybeOpenStartupVisaReview();
        }
      },
      onCalendarEvents: (items) => { calendarEvents = items; if (appData) updateView(); },
      onSavedResistances: (items) => { savedResistances = items; if (appData) updateView(); },
      onError: (source, err) => {
        console.error(`Firestore [${source}] error:`, err);
        if (source === 'main') {
          appContainer.innerHTML = `
            <div class="flex flex-col items-center justify-center h-full bg-[#f3f5f8] p-6 text-center">
              <h2 class="text-lg font-bold text-slate-900 mb-2">データの読み込みに失敗しました</h2>
              <p class="text-sm text-slate-600 mb-6">データ破損を防ぐため停止しました。通信状況をご確認ください。</p>
              <button onclick="window.location.reload()" class="bg-[#0b6e4f] text-white px-6 py-3 rounded-xl text-base font-bold">再読み込み</button>
            </div>`;
        }
      }
    });
  } else {
    currentUser = null;
    appData = null;
    autoExpenses = [];
    calendarEvents = [];
    savedResistances = [];
    hasAutoPromptedVisaReview = false;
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

// Horizontal swipe inside Quick-Add sheet to switch between 支出 <-> 収入
let qaSwipeStart = null;
document.body.addEventListener(
  'touchstart',
  (e) => {
    if (!quickAddState.isOpen || !e.target.closest('#quick-add-sheet')) {
      qaSwipeStart = null;
      return;
    }
    if (e.touches.length !== 1) return;
    qaSwipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  },
  { passive: true }
);

document.body.addEventListener(
  'touchend',
  (e) => {
    if (!qaSwipeStart || !quickAddState.isOpen) return;
    const t = e.changedTouches?.[0];
    const start = qaSwipeStart;
    qaSwipeStart = null;
    if (!t) return;

    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.4) return;

    const nextType = dx < 0 ? 'income' : 'expense';
    if (nextType === quickAddState.type) return;

    const amt = document.getElementById('qa-amount')?.value || '';
    const memo = document.getElementById('qa-memo')?.value || '';
    const dateVal = document.getElementById('qa-date')?.value || quickAddState.date;
    quickAddState.type = nextType;
    quickAddState.categoryId = null;
    quickAddState.date = dateVal;
    renderModals();
    if (document.getElementById('qa-amount')) document.getElementById('qa-amount').value = amt;
    if (document.getElementById('qa-memo')) document.getElementById('qa-memo').value = memo;
  },
  { passive: true }
);

// Horizontal swipe between Main Tabs (ホーム ⇔ カレンダー ⇔ 明細 ⇔ 分析)
const MAIN_SWIPE_TABS = ['home', 'calendar', 'history', 'yearly'];
let tabSwipeStart = null;
const isAnyModalOpen = () =>
  quickAddState.isOpen ||
  Object.values(modalState).some((m) => m && m.isOpen);

document.body.addEventListener(
  'touchstart',
  (e) => {
    if (isAnyModalOpen() || !MAIN_SWIPE_TABS.includes(activeTab)) {
      tabSwipeStart = null;
      return;
    }
    if (e.touches.length !== 1) return;
    const tgt = e.target;
    if (
      tgt.closest('input, textarea, select, [data-no-tab-swipe], .overflow-x-auto, svg') ||
      !tgt.closest('#main')
    ) {
      tabSwipeStart = null;
      return;
    }
    tabSwipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  },
  { passive: true }
);

document.body.addEventListener(
  'touchend',
  (e) => {
    if (!tabSwipeStart || isAnyModalOpen()) return;
    const t = e.changedTouches?.[0];
    const start = tabSwipeStart;
    tabSwipeStart = null;
    if (!t || Date.now() - start.t > 700) return;

    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

    const curIdx = MAIN_SWIPE_TABS.indexOf(activeTab);
    if (curIdx === -1) return;
    const nextIdx = dx < 0 ? curIdx + 1 : curIdx - 1;
    if (nextIdx < 0 || nextIdx >= MAIN_SWIPE_TABS.length) return;

    activeTab = MAIN_SWIPE_TABS[nextIdx];
    if (activeTab === 'home') refreshMocchiComment();
    updateView();
    const tabEl = document.getElementById(`tab-${activeTab}`);
    if (tabEl) tabEl.scrollTop = 0;
  },
  { passive: true }
);

refreshIcons();
