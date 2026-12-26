import { DEFAULT_INCOME_PROFILE, MONTHLY_REDUCTION_GOAL, SMALL_TREAT_KEYWORDS } from './config.js';

export const escapeHTML = (str) => {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

export const parseLocalDate = (input) => {
  if (input instanceof Date) {
    return new Date(input.getFullYear(), input.getMonth(), input.getDate());
  }
  if (typeof input === 'string') {
    const m = input.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (m) {
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
  }
  const d = new Date(input);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

export const formatDate = (date) => {
  const d = parseLocalDate(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const formatCurrency = (amount) => {
  const val = Math.round(Number(amount) || 0);
  return new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' }).format(val);
};

export const generateUUID = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
};

/**
 * 16th-to-15th billing cycle (100% compatible with KAKEIBO v1)
 */
export const getCycle = (dateInput) => {
  const d = parseLocalDate(dateInput);
  let year = d.getFullYear();
  let month = d.getMonth() + 1;
  const day = d.getDate();

  if (day >= 16) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  let startYear = year;
  let startMonth = month - 2;
  if (startMonth < 0) {
    startMonth += 12;
    startYear -= 1;
  }

  let endYear = year;
  let endMonth = month - 1;
  if (endMonth < 0) {
    endMonth += 12;
    endYear -= 1;
  }

  const startDate = new Date(startYear, startMonth, 16);
  const endDate = new Date(endYear, endMonth, 15);
  return {
    year,
    month,
    key: `${year}-${String(month).padStart(2, '0')}`,
    v1Key: `${year}-${month}`,
    label: `${year}年${month}月度`,
    startDate,
    endDate
  };
};

export const getCycleFromYearMonth = (year, month) => {
  let startYear = year;
  let startMonth = month - 2;
  if (startMonth < 0) {
    startMonth += 12;
    startYear -= 1;
  }
  return new Date(startYear, startMonth, 16);
};

export const getCycleDaysInfo = (cycle, todayInput = new Date()) => {
  const today = parseLocalDate(todayInput);
  const start = parseLocalDate(cycle.startDate);
  const end = parseLocalDate(cycle.endDate);
  const msPerDay = 86400000;

  const totalDays = Math.round((end - start) / msPerDay) + 1;
  const isCurrentCycle = today >= start && today <= end;
  const isPastCycle = today > end;

  let daysLeft = 0;
  let daysElapsed = 0;
  if (isCurrentCycle) {
    daysLeft = Math.round((end - today) / msPerDay) + 1;
    daysElapsed = Math.round((today - start) / msPerDay) + 1;
  } else if (isPastCycle) {
    daysLeft = 0;
    daysElapsed = totalDays;
  } else {
    daysLeft = totalDays;
    daysElapsed = 0;
  }

  return { totalDays, daysLeft, daysElapsed, isCurrentCycle, isPastCycle };
};

export const mergeExpenses = (manualExpenses = [], autoExpenses = []) => {
  const activeManual = (manualExpenses || [])
    .filter((e) => !e.is_deleted)
    .map((e) => ({ ...e, source: e.source || (e.isAutoAdded ? 'fixed_auto' : 'manual') }));

  const activeAuto = (autoExpenses || [])
    .filter((e) => !e.is_deleted)
    .map((e) => ({
      ...e,
      type: e.type || 'variable',
      paymentMethod: e.paymentMethod || 'card',
      source: 'gmail_visa'
    }));

  return [...activeManual, ...activeAuto];
};

export const filterCycleExpenses = (allExpenses, cycle) => {
  const start = parseLocalDate(cycle.startDate);
  const end = parseLocalDate(cycle.endDate);
  return allExpenses.filter((e) => {
    if (e.is_deleted || !e.date) return false;
    const d = parseLocalDate(e.date);
    return d >= start && d <= end;
  });
};

export const isSmallTreatExpense = (exp, categories = []) => {
  if (exp.isSmallTreat === true) return true;
  if (exp.isSmallTreat === false) return false;
  if (exp.type === 'fixed' || exp.type === 'income') return false;

  const cat = categories.find((c) => String(c.id) === String(exp.categoryId));
  const catName = cat ? cat.name : '';
  const text = `${catName} ${exp.merchant || ''} ${exp.name || ''} ${exp.memo || ''}`.toUpperCase();

  if (catName.includes('コンビニ') || catName.includes('お菓子') || catName.includes('カフェ')) {
    return true;
  }
  return SMALL_TREAT_KEYWORDS.some((kw) => text.includes(kw.toUpperCase()));
};

export const computeHistoricalVariableAverage = (allExpenses, currentCycle) => {
  const currentKey = currentCycle.key;
  const byCycle = {};

  allExpenses.forEach((e) => {
    if (e.is_deleted || !e.date) return;
    if (e.type !== 'variable' && e.type !== 'expense') return;
    const c = getCycle(e.date);
    if (c.key >= currentKey) return;
    byCycle[c.key] = (byCycle[c.key] || 0) + (Number(e.amount) || 0);
  });

  const totals = Object.values(byCycle).filter((v) => v > 0);
  const completedMonthsCount = totals.length;
  const avgMonthlyVariable =
    completedMonthsCount > 0
      ? Math.round(totals.reduce((s, v) => s + v, 0) / completedMonthsCount)
      : 0;

  return {
    avgMonthlyVariable,
    completedMonthsCount,
    targetMonthlyBudget:
      avgMonthlyVariable > 0 ? Math.max(0, avgMonthlyVariable - MONTHLY_REDUCTION_GOAL) : 0,
    byCycle
  };
};

export const computeReservesStatus = (reserves = [], cycleExpenses = [], cycleReserveOverrides = {}, categories = []) => {
  const varAndFixedExpenses = cycleExpenses.filter((e) => !e.is_deleted && e.type !== 'income');

  const items = reserves
    .filter((r) => r.enabled !== false)
    .map((reserve) => {
      const override = cycleReserveOverrides[reserve.id] || {};
      const keywords = (reserve.keywords || []).map((k) => k.toUpperCase()).filter(Boolean);

      const matchedExpenses = varAndFixedExpenses.filter((exp) => {
        if (exp.reserveId && exp.reserveId === reserve.id) return true;
        const cat = categories.find((c) => String(c.id) === String(exp.categoryId));
        const haystack = `${exp.merchant || ''} ${exp.name || ''} ${exp.memo || ''} ${cat?.name || ''}`.toUpperCase();
        return keywords.some((kw) => haystack.includes(kw));
      });

      const autoMatchedAmount = matchedExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const actualSpent =
        override.manualSpent !== undefined && override.manualSpent !== null
          ? Number(override.manualSpent)
          : autoMatchedAmount;

      const budget = Number(reserve.budget) || 0;
      const isCompleted = override.completed === true || actualSpent >= budget;
      const remainingReserve = override.completed === true ? 0 : Math.max(0, budget - actualSpent);

      return {
        ...reserve,
        budget,
        actualSpent,
        matchedCount: matchedExpenses.length,
        isCompleted,
        manualCompleted: override.completed === true,
        remainingReserve
      };
    });

  return {
    items,
    totalBudget: items.reduce((s, r) => s + r.budget, 0),
    totalActualSpent: items.reduce((s, r) => s + r.actualSpent, 0),
    totalRemaining: items.reduce((s, r) => s + r.remainingReserve, 0)
  };
};

export const computeCalendarRadar = (calendarEvents = [], cycle, todayInput = new Date()) => {
  const today = parseLocalDate(todayInput);
  const cycleEnd = parseLocalDate(cycle.endDate);
  const in30Days = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);

  const activeEvents = (calendarEvents || [])
    .filter((ev) => ev && ev.date && !ev.is_deleted)
    .map((ev) => ({
      ...ev,
      parsedDate: parseLocalDate(ev.date),
      estimatedAmount: Number(ev.estimatedAmount) || 0,
      included: ev.included !== false
    }))
    .filter((ev) => ev.parsedDate >= today && ev.parsedDate <= in30Days)
    .sort((a, b) => a.parsedDate - b.parsedDate);

  const inCycleEvents = activeEvents.filter((ev) => ev.parsedDate <= cycleEnd);
  const nextCycleEvents = activeEvents.filter((ev) => ev.parsedDate > cycleEnd);

  return {
    activeEvents,
    inCycleEvents,
    nextCycleEvents,
    inCycleTotal: inCycleEvents.filter((ev) => ev.included).reduce((s, ev) => s + ev.estimatedAmount, 0),
    next30DaysTotal: activeEvents.filter((ev) => ev.included).reduce((s, ev) => s + ev.estimatedAmount, 0)
  };
};

export const computeSmallTreatsStats = (cycleExpenses = [], categories = [], todayInput = new Date(), daysElapsed = 1, totalDays = 30) => {
  const today = parseLocalDate(todayInput);
  const sevenDaysAgo = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);

  const treatExpenses = cycleExpenses.filter((e) => isSmallTreatExpense(e, categories));
  const last7Days = treatExpenses.filter((e) => {
    const d = parseLocalDate(e.date);
    return d >= sevenDaysAgo && d <= today;
  });

  const cycleCount = treatExpenses.length;
  const cycleTotal = treatExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const last7DaysCount = last7Days.length;
  const last7DaysTotal = last7Days.reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const safeElapsed = Math.max(1, daysElapsed);
  const projectedMonthlyTotal = Math.round((cycleTotal / safeElapsed) * Math.max(28, totalDays));

  return {
    treatExpenses,
    cycleCount,
    cycleTotal,
    last7DaysCount,
    last7DaysTotal,
    projectedMonthlyTotal
  };
};

/**
 * Base-Salary-Only Defense & Credit Card Shield (脱・残業代見込み買いシステム)
 * Ensures spending NEVER relies on uncertain next-month overtime pay.
 */
export const computeBaseSalaryDefense = ({
  appData,
  cycleExpenses,
  variableExpense,
  fixedExpense,
  reservesRemaining,
  calendarUpcoming
}) => {
  const profile = {
    ...DEFAULT_INCOME_PROFILE,
    ...(appData?.v2Settings?.incomeProfile || {})
  };
  const baseSalaryNet = Number(profile.baseSalaryNet) || 0;
  const preemptiveSavings = Number(profile.preemptiveSavings) || 0;
  const overtimeBufferTarget = Number(profile.overtimeBufferTarget) || Math.max(100000, baseSalaryNet);

  // Configured fixed costs baseline (use higher of configured fixedCosts or actual cycle fixed)
  const configuredFixedTotal = (appData?.fixedCosts || []).reduce((s, fc) => s + (Number(fc.amount) || 0), 0);
  const effectiveFixed = Math.max(configuredFixedTotal, fixedExpense);

  // Maximum variable spending possible on ZERO overtime (基本給手取り − 固定費 − 先取り貯蓄)
  const baseSalaryLivingCap = Math.max(0, baseSalaryNet - effectiveFixed - preemptiveSavings);
  // Hard zero-overtime ceiling without preemptive savings (残業ゼロで赤字にならない絶対防衛ライン)
  const zeroOvertimeHardCeiling = Math.max(0, baseSalaryNet - effectiveFixed);

  // Credit card spending in this cycle (VISA auto-imported + card-tagged manual entries)
  const cardExpenses = cycleExpenses.filter(
    (e) => !e.is_deleted && e.type !== 'income' && (e.source === 'gmail_visa' || e.paymentMethod === 'card')
  );
  const cardSpentTotal = cardExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

  // Total variable commitment including reserves & calendar
  const totalCommittedVariable = variableExpense + reservesRemaining + calendarUpcoming;
  const remainingBeforeOvertimeTrap = zeroOvertimeHardCeiling - totalCommittedVariable;
  const usagePctOfHardCeiling =
    zeroOvertimeHardCeiling > 0 ? Math.round((totalCommittedVariable / zeroOvertimeHardCeiling) * 100) : 0;

  let shieldStatus = 'safe';
  let shieldLabel = '残業0でも支払OK';
  let shieldMessage = `基本給（残業ゼロ）だけで翌月クレカ引き落としまで安全に払えます。`;

  if (zeroOvertimeHardCeiling <= 0) {
    shieldStatus = 'unconfigured';
    shieldLabel = '基本給を設定';
    shieldMessage = '設定画面または年次タブで「基本給手取り（残業ゼロ時）」を入力すると防衛ラインが有効になります。';
  } else if (remainingBeforeOvertimeTrap < 0) {
    shieldStatus = 'danger';
    shieldLabel = '見込み買い警報';
    shieldMessage = `基本給ラインを ${formatCurrency(Math.abs(remainingBeforeOvertimeTrap))} 超過！「来月の残業代で払えるだろう」状態に入っています。`;
  } else if (totalCommittedVariable > baseSalaryLivingCap || usagePctOfHardCeiling >= 85) {
    shieldStatus = 'warn';
    shieldLabel = '残業頼み接近';
    shieldMessage = `基本給ラインの ${usagePctOfHardCeiling}% を消化中。先取り貯蓄を守るため細かい買い物を止めましょう。`;
  }

  // Overtime Sanctuary Buffer (残業代を生活費に混ぜず貯蓄クッションとして隔離)
  const salaryRecords = Array.isArray(appData?.v2Settings?.salaryRecords) ? appData.v2Settings.salaryRecords : [];
  const totalOvertimeSaved = salaryRecords.reduce(
    (s, r) => s + (Number(r.overtimeNet) || 0) + (Number(r.bonusNet) || 0),
    0
  );
  const bufferProgressPct =
    overtimeBufferTarget > 0 ? Math.min(100, Math.round((totalOvertimeSaved / overtimeBufferTarget) * 100)) : 0;

  return {
    baseSalaryNet,
    preemptiveSavings,
    overtimeBufferTarget,
    effectiveFixed,
    baseSalaryLivingCap,
    zeroOvertimeHardCeiling,
    cardSpentTotal,
    cardCount: cardExpenses.length,
    totalCommittedVariable,
    remainingBeforeOvertimeTrap,
    usagePctOfHardCeiling,
    shieldStatus,
    shieldLabel,
    shieldMessage,
    salaryRecords,
    totalOvertimeSaved,
    bufferProgressPct
  };
};

/**
 * Master Cockpit Summary: Home Screen, Yearly View, AI Gatekeeper, and Pixel Widget
 */
export const computeCockpitSummary = ({
  appData,
  autoExpenses = [],
  calendarEvents = [],
  savedResistances = [],
  cycle,
  today = new Date()
}) => {
  const allExpenses = mergeExpenses(appData.expenses, autoExpenses);
  const cycleExpenses = filterCycleExpenses(allExpenses, cycle);
  const daysInfo = getCycleDaysInfo(cycle, today);

  const variableExpense = cycleExpenses
    .filter((e) => e.type === 'expense' || e.type === 'variable')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const fixedExpense = cycleExpenses
    .filter((e) => e.type === 'fixed')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const totalIncome = cycleExpenses
    .filter((e) => e.type === 'income')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const historical = computeHistoricalVariableAverage(allExpenses, cycle);
  const configuredMonthly = Number(appData?.budget?.monthly) || 0;

  const reservesConfig = appData?.v2Settings?.monthlyReserves || [];
  const cycleOverrides = appData?.v2Settings?.reserveOverridesByCycle?.[cycle.key] || {};
  const reserves = computeReservesStatus(reservesConfig, cycleExpenses, cycleOverrides, appData.categories);
  const calendar = computeCalendarRadar(calendarEvents, cycle, today);
  const smallTreats = computeSmallTreatsStats(
    cycleExpenses,
    appData.categories,
    today,
    daysInfo.daysElapsed,
    daysInfo.totalDays
  );

  const defense = computeBaseSalaryDefense({
    appData,
    cycleExpenses,
    variableExpense,
    fixedExpense,
    reservesRemaining: reserves.totalRemaining,
    calendarUpcoming: calendar.inCycleTotal
  });

  // 3 Budget Modes: 'base_salary' (基本給オンリー), 'goal' (-1万円目標), 'configured' (設定予算)
  const budgetMode = appData?.v2Settings?.budgetMode || 'base_salary';
  const goalBaseBudget =
    historical.avgMonthlyVariable > 0
      ? historical.targetMonthlyBudget
      : Math.max(0, configuredMonthly - MONTHLY_REDUCTION_GOAL);

  let activeBaseBudget = configuredMonthly;
  if (budgetMode === 'goal') {
    activeBaseBudget = goalBaseBudget;
  } else if (budgetMode === 'base_salary') {
    activeBaseBudget = defense.baseSalaryLivingCap > 0 ? defense.baseSalaryLivingCap : goalBaseBudget;
  }

  // NOTE: In 'base_salary' mode, extra variable income/overtime is NOT added to spending cap so you live strictly on base salary!
  const effectiveBudget = budgetMode === 'base_salary' ? activeBaseBudget : activeBaseBudget + totalIncome;

  const cycleResistances = (savedResistances || []).filter((r) => {
    if (!r || !r.date || r.is_deleted) return false;
    const d = parseLocalDate(r.date);
    return d >= parseLocalDate(cycle.startDate) && d <= parseLocalDate(cycle.endDate);
  });
  const savedResistedTotal = cycleResistances.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  const rawRemaining = effectiveBudget - variableExpense;
  const trueRemaining = rawRemaining - reserves.totalRemaining - calendar.inCycleTotal;
  const dailyAllowance =
    daysInfo.daysLeft > 0 ? Math.floor(trueRemaining / daysInfo.daysLeft) : trueRemaining;

  const ratio = effectiveBudget > 0 ? trueRemaining / effectiveBudget : 0;
  let status = 'good';
  let statusMessage = '順調！基本給の範囲＆−1万円削減ペースを守れています。';
  if (trueRemaining < 0 || defense.shieldStatus === 'danger') {
    status = 'danger';
    statusMessage = '安全枠を超過中！残業代当て込み＆コンビニつい買いを即ストップ。';
  } else if (ratio < 0.2 || dailyAllowance < 1000) {
    status = 'danger';
    statusMessage = `残りわずか（1日あたり${formatCurrency(Math.max(0, dailyAllowance))}）。残業のお供は家で用意しよう。`;
  } else if (ratio < 0.45) {
    status = 'warn';
    statusMessage = '折り返し注意ライン。確保枠と予定出費を守って進めよう。';
  }

  const projectedVariableEnd =
    daysInfo.isCurrentCycle && daysInfo.daysElapsed >= 3
      ? Math.round((variableExpense / daysInfo.daysElapsed) * daysInfo.totalDays)
      : variableExpense + reserves.totalRemaining + calendar.inCycleTotal;

  return {
    cycle,
    daysInfo,
    budgetMode,
    configuredMonthly,
    goalBaseBudget,
    activeBaseBudget,
    effectiveBudget,
    variableExpense,
    fixedExpense,
    totalIncome,
    rawRemaining,
    trueRemaining,
    dailyAllowance,
    ratio,
    status,
    statusMessage,
    historical,
    reserves,
    calendar,
    smallTreats,
    defense,
    cycleResistances,
    savedResistedTotal,
    projectedVariableEnd,
    cycleExpenses,
    allExpenses
  };
};
