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

export const formatDateJapanese = (dateStr) => {
  const d = parseLocalDate(dateStr);
  const wdays = ['日', '月', '火', '水', '木', '金', '土'];
  return `${d.getMonth() + 1}月${d.getDate()}日 (${wdays[d.getDay()]})`;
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

export const hasManualDuplicateForAuto = (manualExpenses = [], autoExp) => {
  if (!autoExp || !autoExp.date) return false;
  const targetMs = parseLocalDate(autoExp.date).getTime();
  const targetAmt = Number(autoExp.amount) || 0;
  return (manualExpenses || []).some((m) => {
    if (!m || m.is_deleted || m.type === 'income' || m.type === 'fixed' || !m.date) return false;
    if (Number(m.amount) !== targetAmt) return false;
    const dMs = parseLocalDate(m.date).getTime();
    return Math.abs(dMs - targetMs) <= 86400000; // same day or +-1 day
  });
};

export const getPendingAutoReviews = (manualExpenses = [], autoExpenses = [], reviewedMap = {}) => {
  const pending = [];
  let autoSkippedDuplicateCount = 0;

  (autoExpenses || []).forEach((e) => {
    if (!e || e.is_deleted) return;
    if (e.reviewStatus === 'confirmed' || e.reviewStatus === 'duplicate_ignored') return;
    if (reviewedMap[e.id] || (e.gmailMessageId && reviewedMap[e.gmailMessageId])) return;
    if (hasManualDuplicateForAuto(manualExpenses, e)) {
      autoSkippedDuplicateCount += 1;
      return;
    }
    pending.push(e);
  });

  pending.sort((a, b) => parseLocalDate(b.date) - parseLocalDate(a.date));
  return { pending, autoSkippedDuplicateCount };
};

export const mergeExpenses = (manualExpenses = [], autoExpenses = []) => {
  const activeManual = (manualExpenses || [])
    .filter((e) => !e.is_deleted)
    .map((e) => ({ ...e, source: e.source || (e.isAutoAdded ? 'fixed_auto' : 'manual') }));

  // Exclude VISA auto-entries that already match a user's manual entry on the same day (+-1 day) & amount
  const activeAuto = (autoExpenses || [])
    .filter((e) => {
      if (!e || e.is_deleted) return false;
      if (e.reviewStatus === 'duplicate_ignored') return false;
      if (hasManualDuplicateForAuto(activeManual, e)) return false;
      return true;
    })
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

const computeMedian = (nums) => {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
};

/**
 * Accurate Statistical Monthly & Category Average Engine
 * - Always excludes the in-progress current cycle (never divides by partial current month)
 * - Automatically excludes sparse/incomplete onboarding cycles (e.g., < 8 variable entries OR < 45% of median)
 * - Supports explicit user overrides (manualExcludeCycles / manualIncludeCycles)
 * - Uses the EXACT same denominator for total monthly average and every category average so sums always match
 */
export const computeHistoricalVariableAverage = (
  allExpenses,
  referenceCycle,
  { manualExcludeCycles = [], manualIncludeCycles = [], yearFilter = null } = {}
) => {
  const realCurrentCycle = getCycle(new Date());
  const cutoffKey = referenceCycle.key > realCurrentCycle.key ? realCurrentCycle.key : referenceCycle.key;
  const excludeSet = new Set(manualExcludeCycles || []);
  const includeSet = new Set(manualIncludeCycles || []);

  const byCycle = {};

  allExpenses.forEach((e) => {
    if (e.is_deleted || !e.date) return;
    if (e.type !== 'variable' && e.type !== 'expense') return;
    const c = getCycle(e.date);
    if (yearFilter && c.year !== yearFilter) return;

    if (!byCycle[c.key]) {
      byCycle[c.key] = {
        key: c.key,
        year: c.year,
        month: c.month,
        label: c.label,
        total: 0,
        txCount: 0,
        byCategory: {}
      };
    }
    const amt = Number(e.amount) || 0;
    byCycle[c.key].total += amt;
    byCycle[c.key].txCount += 1;
    const catKey = String(e.categoryId ?? 'unassigned');
    byCycle[c.key].byCategory[catKey] = (byCycle[c.key].byCategory[catKey] || 0) + amt;
  });

  const allCycleList = Object.values(byCycle).sort((a, b) => a.key.localeCompare(b.key));
  const completedCycles = allCycleList.filter((c) => c.key < cutoffKey && c.total > 0);
  const inProgressCycles = allCycleList.filter((c) => c.key >= cutoffKey);

  // Median of completed cycles to detect sparse/onboarding months accurately
  const totalsForMedian = completedCycles.map((c) => c.total);
  const medianTotal = computeMedian(totalsForMedian);
  const canDetectOutliers = completedCycles.length >= 3;

  const validCycles = [];
  const excludedCycles = [];

  completedCycles.forEach((c) => {
    if (excludeSet.has(c.key)) {
      excludedCycles.push({ ...c, reason: '手動除外', autoExcluded: false });
      return;
    }
    if (includeSet.has(c.key)) {
      validCycles.push({ ...c, autoExcluded: false });
      return;
    }
    // Auto-detect incomplete early/sparse month: too few records OR far below typical monthly volume
    const isSparseByCount = canDetectOutliers && c.txCount < 8;
    const isSparseByAmount = canDetectOutliers && medianTotal > 0 && c.total < medianTotal * 0.45;
    if (isSparseByCount || isSparseByAmount) {
      const reason = isSparseByCount ? `記録不足 (${c.txCount}件)` : '金額が極端に少ない不完全月';
      excludedCycles.push({ ...c, reason, autoExcluded: true });
      return;
    }
    validCycles.push({ ...c, autoExcluded: false });
  });

  inProgressCycles.forEach((c) => {
    excludedCycles.push({ ...c, reason: '進行中のため除外', autoExcluded: true, isInProgress: true });
  });

  // Fallback if every completed cycle got auto-excluded (very small dataset)
  const effectiveValid = validCycles.length > 0 ? validCycles : completedCycles;
  const completedMonthsCount = effectiveValid.length;

  const sumTotal = effectiveValid.reduce((s, c) => s + c.total, 0);
  const avgMonthlyVariable = completedMonthsCount > 0 ? Math.round(sumTotal / completedMonthsCount) : 0;

  // Per-category averages over the EXACT SAME effectiveValid denominator
  const categorySums = {};
  effectiveValid.forEach((c) => {
    Object.entries(c.byCategory).forEach(([catId, amt]) => {
      categorySums[catId] = (categorySums[catId] || 0) + amt;
    });
  });

  const categoryAvgMap = {};
  Object.entries(categorySums).forEach(([catId, total]) => {
    categoryAvgMap[catId] = completedMonthsCount > 0 ? Math.round(total / completedMonthsCount) : 0;
  });

  return {
    avgMonthlyVariable,
    completedMonthsCount,
    targetMonthlyBudget:
      avgMonthlyVariable > 0 ? Math.max(0, avgMonthlyVariable - MONTHLY_REDUCTION_GOAL) : 0,
    validCycles: effectiveValid,
    excludedCycles,
    categoryAvgMap,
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

export const computeCalendarRadar = (
  calendarEvents = [],
  cycle,
  todayInput = new Date(),
  cycleExpenses = []
) => {
  const today = parseLocalDate(todayInput);
  const todayKey = formatDate(today);
  const cycleEnd = parseLocalDate(cycle.endDate);
  const in30Days = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);

  // Sum actual variable spending already recorded on each date (to prevent double counting on event day!)
  const spentByDate = {};
  (cycleExpenses || []).forEach((e) => {
    if (!e || e.is_deleted || !e.date) return;
    if (e.type !== 'expense' && e.type !== 'variable') return;
    const k = formatDate(e.date);
    spentByDate[k] = (spentByDate[k] || 0) + (Number(e.amount) || 0);
  });

  const rawActive = (calendarEvents || [])
    .filter((ev) => ev && ev.date && !ev.is_deleted)
    .map((ev) => {
      const dateKey = formatDate(ev.date);
      const isSettled = Boolean(ev.settledExpenseId);
      const estimatedAmount = Number(ev.estimatedAmount) || 0;
      return {
        ...ev,
        dateKey,
        parsedDate: parseLocalDate(ev.date),
        estimatedAmount,
        isSettled,
        included: !isSettled && ev.included !== false
      };
    })
    .filter((ev) => ev.parsedDate >= today && ev.parsedDate <= in30Days)
    .sort((a, b) => a.parsedDate - b.parsedDate);

  // For events occurring TODAY (or dates with actual variable spend already recorded),
  // automatically offset planned amounts by the actual variable spend recorded on that day
  // so recording the real expense (manual or VISA auto) never double-counts!
  const remainingOffsetByDate = { ...spentByDate };
  const activeEvents = rawActive.map((ev) => {
    if (!ev.included || ev.estimatedAmount <= 0) {
      return {
        ...ev,
        autoOffsetAmount: 0,
        effectiveAmount: 0
      };
    }
    const availableActual = ev.dateKey === todayKey ? remainingOffsetByDate[ev.dateKey] || 0 : 0;
    const offset = Math.min(ev.estimatedAmount, availableActual);
    if (offset > 0) {
      remainingOffsetByDate[ev.dateKey] = Math.max(0, availableActual - offset);
    }
    return {
      ...ev,
      autoOffsetAmount: offset,
      effectiveAmount: Math.max(0, ev.estimatedAmount - offset)
    };
  });

  const inCycleEvents = activeEvents.filter((ev) => ev.parsedDate <= cycleEnd);
  const nextCycleEvents = activeEvents.filter((ev) => ev.parsedDate > cycleEnd);

  return {
    activeEvents,
    inCycleEvents,
    nextCycleEvents,
    inCycleTotal: inCycleEvents.reduce((s, ev) => s + (ev.effectiveAmount || 0), 0),
    next30DaysTotal: activeEvents.reduce((s, ev) => s + (ev.effectiveAmount || 0), 0)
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

  const configuredFixedTotal = (appData?.fixedCosts || []).reduce((s, fc) => s + (Number(fc.amount) || 0), 0);
  const effectiveFixed = Math.max(configuredFixedTotal, fixedExpense);

  const baseSalaryLivingCap = Math.max(0, baseSalaryNet - effectiveFixed - preemptiveSavings);
  const zeroOvertimeHardCeiling = Math.max(0, baseSalaryNet - effectiveFixed);

  const cardExpenses = cycleExpenses.filter(
    (e) => !e.is_deleted && e.type !== 'income' && (e.source === 'gmail_visa' || e.paymentMethod === 'card')
  );
  const cardSpentTotal = cardExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const totalCommittedVariable = variableExpense + reservesRemaining + calendarUpcoming;
  const remainingBeforeOvertimeTrap = zeroOvertimeHardCeiling - totalCommittedVariable;
  const usagePctOfHardCeiling =
    zeroOvertimeHardCeiling > 0 ? Math.round((totalCommittedVariable / zeroOvertimeHardCeiling) * 100) : 0;

  let shieldStatus = 'safe';
  let shieldLabel = '基本給内';
  let shieldMessage = '残業ゼロの基本給範囲内で翌月クレカ引き落としまで支払えます。';

  if (zeroOvertimeHardCeiling <= 0) {
    shieldStatus = 'unconfigured';
    shieldLabel = '未設定';
    shieldMessage = '分析タブの「収入・固定費」から基本給手取りを設定してください。';
  } else if (remainingBeforeOvertimeTrap < 0) {
    shieldStatus = 'danger';
    shieldLabel = '見込み買い警報';
    shieldMessage = `基本給ラインを ${formatCurrency(Math.abs(remainingBeforeOvertimeTrap))} 超過しています。`;
  } else if (totalCommittedVariable > baseSalaryLivingCap || usagePctOfHardCeiling >= 85) {
    shieldStatus = 'warn';
    shieldLabel = '残業頼み接近';
    shieldMessage = `基本給防衛ラインの ${usagePctOfHardCeiling}% を消化中です。`;
  }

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

  const avgConfig = appData?.v2Settings?.averageConfig || {};
  const historical = computeHistoricalVariableAverage(allExpenses, cycle, {
    manualExcludeCycles: avgConfig.excludeCycles || [],
    manualIncludeCycles: avgConfig.includeCycles || []
  });

  const configuredMonthly = Number(appData?.budget?.monthly) || 0;

  const useReserves = appData?.v2Settings?.useReserves === true;
  const reservesConfig = useReserves ? appData?.v2Settings?.monthlyReserves || [] : [];
  const cycleOverrides = appData?.v2Settings?.reserveOverridesByCycle?.[cycle.key] || {};
  const reserves = computeReservesStatus(reservesConfig, cycleExpenses, cycleOverrides, appData.categories);
  const calendar = computeCalendarRadar(calendarEvents, cycle, today, cycleExpenses);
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
  let statusMessage = '順調なペースです。この水準を維持しましょう。';
  if (trueRemaining < 0 || defense.shieldStatus === 'danger') {
    status = 'danger';
    statusMessage = '安全枠を超過しています。コンビニ・ついで買いを控えてください。';
  } else if (ratio < 0.2 || dailyAllowance < 1000) {
    status = 'danger';
    statusMessage = `残りわずかです（1日あたり目安 ${formatCurrency(Math.max(0, dailyAllowance))}）。`;
  } else if (ratio < 0.45) {
    status = 'warn';
    statusMessage = '折り返し注意ラインです。確保枠と予定出費を守って進めましょう。';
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
    useReserves,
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

/**
 * Deterministic distinct color styling per category (unassigned = completely colorless in ledger!)
 */
const CATEGORY_PALETTE = [
  { pill: 'bg-emerald-50 text-emerald-800 border-emerald-200', bar: '#059669', chartColor: '#059669' }, // 0: スーパー
  { pill: 'bg-orange-50 text-orange-800 border-orange-200', bar: '#ea580c', chartColor: '#ea580c' },   // 1: コンビニ
  { pill: 'bg-amber-50 text-amber-800 border-amber-200', bar: '#d97706', chartColor: '#d97706' },      // 2: 外食・食費
  { pill: 'bg-sky-50 text-sky-800 border-sky-200', bar: '#0284c7', chartColor: '#0284c7' },            // 3: 日用品
  { pill: 'bg-indigo-50 text-indigo-800 border-indigo-200', bar: '#4f46e5', chartColor: '#4f46e5' },   // 4: 車
  { pill: 'bg-cyan-50 text-cyan-800 border-cyan-200', bar: '#0891b2', chartColor: '#0891b2' },         // 5: 光熱費
  { pill: 'bg-rose-50 text-rose-800 border-rose-200', bar: '#e11d48', chartColor: '#e11d48' },         // 6: 交際費
  { pill: 'bg-violet-50 text-violet-800 border-violet-200', bar: '#7c3aed', chartColor: '#7c3aed' },   // 7: Amazon
  { pill: 'bg-blue-50 text-blue-800 border-blue-200', bar: '#2563eb', chartColor: '#2563eb' },         // 8: 交通費
  { pill: 'bg-teal-50 text-teal-800 border-teal-200', bar: '#0d9488', chartColor: '#0d9488' },         // 9: PL
  { pill: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200', bar: '#c026d3', chartColor: '#c026d3' },// 10: バドミントン・趣味
  { pill: 'bg-pink-50 text-pink-800 border-pink-200', bar: '#db2777', chartColor: '#db2777' },         // 11: 被服・理美容・健康
  { pill: 'bg-stone-100 text-stone-700 border-stone-200', bar: '#78716c', chartColor: '#78716c' }      // 12: その他
];

export const getCategoryStyle = (categoryId, categoryName = '', type = 'variable') => {
  if (type === 'income') {
    return { isUnassigned: false, pill: 'bg-blue-50 text-blue-700 border-blue-200', bar: '#2563eb', chartColor: '#2563eb' };
  }
  if (type === 'fixed' || String(categoryId) === 'fixed_auto') {
    return { isUnassigned: false, pill: 'bg-slate-100 text-slate-600 border-slate-200', bar: '#64748b', chartColor: '#94a3b8' };
  }
  const name = String(categoryName || '').trim();
  if (!categoryId || String(categoryId) === 'unassigned' || name === '' || name === '未分類') {
    return { isUnassigned: true, pill: '', bar: 'transparent', chartColor: '#cbd5e1' };
  }

  const upper = name.toUpperCase();
  if (name.includes('スーパー')) return { isUnassigned: false, ...CATEGORY_PALETTE[0] };
  if (name.includes('コンビニ')) return { isUnassigned: false, ...CATEGORY_PALETTE[1] };
  if (name.includes('食費') || name.includes('外食') || name.includes('カフェ')) return { isUnassigned: false, ...CATEGORY_PALETTE[2] };
  if (name.includes('日用品') || name.includes('ドラッグ')) return { isUnassigned: false, ...CATEGORY_PALETTE[3] };
  if (name.includes('交通')) return { isUnassigned: false, ...CATEGORY_PALETTE[8] };
  if (name.includes('車') || name.includes('ガソリン')) return { isUnassigned: false, ...CATEGORY_PALETTE[4] };
  if (name.includes('光熱') || name.includes('電気') || name.includes('ガス') || name.includes('水道')) return { isUnassigned: false, ...CATEGORY_PALETTE[5] };
  if (name.includes('交際') || name.includes('飲み')) return { isUnassigned: false, ...CATEGORY_PALETTE[6] };
  if (upper.includes('AMAZON')) return { isUnassigned: false, ...CATEGORY_PALETTE[7] };
  if (upper === 'PL' || name.includes('PL')) return { isUnassigned: false, ...CATEGORY_PALETTE[9] };
  if (name.includes('バドミントン') || name.includes('趣味') || name.includes('娯楽')) return { isUnassigned: false, ...CATEGORY_PALETTE[10] };
  if (name.includes('被服') || name.includes('理美容') || name.includes('健康') || name.includes('医療') || name.includes('美容')) return { isUnassigned: false, ...CATEGORY_PALETTE[11] };
  if (name.includes('その他')) return { isUnassigned: false, ...CATEGORY_PALETTE[12] };

  let hash = 0;
  const key = `${categoryId}_${name}`;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return { isUnassigned: false, ...CATEGORY_PALETTE[hash % (CATEGORY_PALETTE.length - 1)] };
};

/**
 * Daily spend & No-Spend Day (NMD) streak stats for a 16th-15th billing cycle
 */
export const computeCycleCalendarData = ({ cycle, cycleExpenses = [], calendarEvents = [], todayInput = new Date() }) => {
  const today = parseLocalDate(todayInput);
  const start = parseLocalDate(cycle.startDate);
  const end = parseLocalDate(cycle.endDate);

  const dayMap = {};
  (cycleExpenses || []).forEach((e) => {
    if (!e || e.is_deleted || !e.date) return;
    const key = formatDate(e.date);
    if (!dayMap[key]) dayMap[key] = { variableTotal: 0, fixedTotal: 0, incomeTotal: 0, items: [] };
    dayMap[key].items.push(e);
    const amt = Number(e.amount) || 0;
    if (e.type === 'income') dayMap[key].incomeTotal += amt;
    else if (e.type === 'fixed') dayMap[key].fixedTotal += amt;
    else dayMap[key].variableTotal += amt;
  });

  const upcomingMap = {};
  (calendarEvents || []).forEach((ev) => {
    if (!ev || ev.is_deleted || !ev.date) return;
    const key = formatDate(ev.date);
    if (!upcomingMap[key]) upcomingMap[key] = [];
    upcomingMap[key].push(ev);
  });

  const days = [];
  let noSpendCount = 0;
  let longestStreak = 0;
  let runningStreak = 0;

  for (let cur = new Date(start.getTime()); cur <= end; cur.setDate(cur.getDate() + 1)) {
    const key = formatDate(cur);
    const isFuture = cur > today;
    const isToday = cur.getTime() === today.getTime();
    const rec = dayMap[key] || { variableTotal: 0, fixedTotal: 0, incomeTotal: 0, items: [] };
    const isNoSpend = !isFuture && rec.variableTotal === 0;

    if (!isFuture) {
      if (isNoSpend) {
        noSpendCount += 1;
        runningStreak += 1;
        if (runningStreak > longestStreak) longestStreak = runningStreak;
      } else {
        runningStreak = 0;
      }
    }

    days.push({
      dateKey: key,
      year: cur.getFullYear(),
      month: cur.getMonth() + 1,
      day: cur.getDate(),
      dow: cur.getDay(),
      isFuture,
      isToday,
      isNoSpend,
      variableTotal: rec.variableTotal,
      fixedTotal: rec.fixedTotal,
      incomeTotal: rec.incomeTotal,
      items: rec.items,
      upcomingEvents: upcomingMap[key] || []
    });
  }

  return {
    days,
    noSpendCount,
    currentStreak: runningStreak,
    longestStreak
  };
};

/**
 * History-Learning Auto-Categorization Engine
 * Learns from user's already-categorized expenses (exact merchant, brand token, bigram similarity)
 * and falls back to built-in merchant keyword rules to classify unassigned expenses automatically.
 */
const normalizeMerchantKey = (str) => {
  return String(str || '')
    .normalize('NFKC')
    .replace(/\s*\(VISA自動\)\s*/gi, '')
    .replace(/\/NFC$/i, '')
    .replace(/[\s　・\-_()/]+/g, '')
    .toUpperCase()
    .trim();
};

const toBigrams = (str) => {
  const s = normalizeMerchantKey(str);
  const set = new Set();
  for (let i = 0; i < s.length - 1; i++) {
    set.add(s.slice(i, i + 2));
  }
  return set;
};

const bigramSimilarity = (a, b) => {
  const setA = toBigrams(a);
  const setB = toBigrams(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  setA.forEach((bg) => {
    if (setB.has(bg)) inter += 1;
  });
  return (2 * inter) / (setA.size + setB.size);
};

const guessCategoryByBuiltinRules = (rawText, variableCategories) => {
  const upper = normalizeMerchantKey(rawText);
  if (!upper) return null;

  const findCat = (kws) => {
    for (const kw of kws) {
      const hit = variableCategories.find((c) => String(c.name).toUpperCase().includes(kw.toUpperCase()));
      if (hit) return hit;
    }
    return null;
  };

  const rules = [
    { match: ['AMAZON', 'アマゾン', 'AMZN'], cats: ['Amazon', '日用品', 'その他'] },
    { match: ['SEVEN', 'セブン', 'LAWSON', 'ローソン', 'FAMILYMART', 'ファミマ', 'ファミリーマート', 'MINISTOP', 'ミニストップ'], cats: ['コンビニ', '食費'] },
    { match: ['AEON', 'イオン', 'OKUWA', 'オークワ', 'ラムー', 'LAMU', 'MAXVALU', 'マックスバリュ', 'サンシ', 'SANSHI', 'ギユ', 'Aコープ', 'スーパー', 'SUPER', '業務スーパー', '霜ふり'], cats: ['スーパー', '食費'] },
    { match: ['ENEOS', 'エネオス', 'IDEMITSU', '出光', 'COSMO', 'コスモ', '給油', '松阪立田', '御浜SS', 'ETC', 'イエローハット', 'オートバックス', 'ガソリン'], cats: ['車', '交通'] },
    { match: ['スマートEX', '近鉄', 'PASMO', 'SUICA', 'タッチ決済交通', 'WILLER', 'JR東日本', 'JR東海', '新幹線', '切符', '駐車場'], cats: ['交通', '車'] },
    { match: ['東邦ガス', '東邦液化ガス', '中部電力', 'ガス', 'デンキ', '電気', '電力', '水道', '上下水道', 'ジヨウゲスイドウ'], cats: ['光熱', '水道'] },
    { match: ['WELCIA', 'ウエルシア', 'DAISO', 'ダイソー', 'セリア', 'コメリ', 'スギ薬局', 'SUGI', '薬局', 'DRUG', 'ドラッグ', 'カインズ', 'ニトリ', '無印'], cats: ['日用品', 'スーパー'] },
    { match: ['ワークマン', 'ユニクロ', 'UNIQLO', 'ジーユー', 'GU', '散髪', '理容', '美容', 'カット', '病院', 'クリニック', '歯科', '薬'], cats: ['被服', '理美容', '健康', '医療', '日用品'] },
    { match: ['バドミントン', 'ヨネックス', 'YONEX', '体育館', 'シャトル', 'スポーツ'], cats: ['バドミントン', '趣味'] },
    { match: ['STARBUCKS', 'スターバックス', 'DOUTOR', 'ドトール', 'コメダ', 'MCDONALD', 'マクドナルド', 'モスバーガー', 'SUKIYA', 'すき家', '松屋', '吉野家', 'なか卯', '丸亀製麺', 'バーガーキング', 'しゃぶ葉', 'RYOURI', '嘉興飯店', 'TSUKINOSAGI', '月のうさぎ', 'CAFE', 'カフェ', 'ラーメン', 'らーめん', '食堂', 'うどん', 'そば', '寿司', 'スシロー', 'くら寿司'], cats: ['外食', '食費'] },
    { match: ['居酒屋', '飲み会', '笑和', '恵比寿', '鳥貴族', '焼き鳥', '焼肉'], cats: ['交際', '外食'] }
  ];

  for (const r of rules) {
    if (r.match.some((m) => upper.includes(normalizeMerchantKey(m)))) {
      const cat = findCat(r.cats);
      if (cat) return { categoryId: cat.id, categoryName: cat.name, reason: '店舗名から推測', confidence: 0.72 };
    }
  }
  return null;
};

export const buildAutoClassifySuggestions = ({
  allExpenses = [],
  categories = [],
  targetCycle = null
}) => {
  const variableCategories = (categories || []).filter((c) => c.type === 'variable');
  const validCatMap = new Map(variableCategories.map((c) => [String(c.id), c]));

  // 1. Learn from all already-categorized variable expenses
  const exactVotes = new Map(); // normName -> Map(catId -> { count, sampleLabel })
  const historySamples = []; // [{ norm, rawLabel, catId }]

  (allExpenses || []).forEach((e) => {
    if (!e || e.is_deleted || e.type === 'fixed' || e.type === 'income') return;
    const cid = String(e.categoryId ?? 'unassigned');
    if (cid === 'unassigned' || !validCatMap.has(cid)) return;
    const raw = String(e.merchant || e.memo || '').replace(/\s*\(VISA自動\)\s*/g, '').trim();
    const norm = normalizeMerchantKey(raw);
    if (norm.length < 2) return;

    if (!exactVotes.has(norm)) exactVotes.set(norm, new Map());
    const vMap = exactVotes.get(norm);
    const prev = vMap.get(cid) || { count: 0, sampleLabel: raw };
    vMap.set(cid, { count: prev.count + 1, sampleLabel: raw });
    historySamples.push({ norm, rawLabel: raw, catId: cid });
  });

  // Deduplicate history samples per (norm, catId) keeping frequency weight
  const uniqueHistory = [];
  exactVotes.forEach((vMap, norm) => {
    let bestCid = null;
    let bestCount = 0;
    let bestLabel = '';
    vMap.forEach((info, cid) => {
      if (info.count > bestCount) {
        bestCount = info.count;
        bestCid = cid;
        bestLabel = info.sampleLabel;
      }
    });
    if (bestCid) uniqueHistory.push({ norm, catId: bestCid, count: bestCount, sampleLabel: bestLabel });
  });

  const predictFor = (exp) => {
    const raw = String(exp.merchant || exp.memo || '').replace(/\s*\(VISA自動\)\s*/g, '').trim();
    const norm = normalizeMerchantKey(raw);
    if (!norm) return null;

    // Step A: Exact normalized match from user's own categorized history
    if (exactVotes.has(norm)) {
      let bestCid = null;
      let bestCount = 0;
      let sampleLabel = '';
      exactVotes.get(norm).forEach((info, cid) => {
        if (info.count > bestCount) {
          bestCount = info.count;
          bestCid = cid;
          sampleLabel = info.sampleLabel;
        }
      });
      if (bestCid && validCatMap.has(bestCid)) {
        const cat = validCatMap.get(bestCid);
        return {
          categoryId: cat.id,
          categoryName: cat.name,
          reason: `過去履歴と一致（${sampleLabel.slice(0, 12)}）`,
          confidence: 0.98
        };
      }
    }

    // Step B: Containment / brand prefix match OR bigram similarity against categorized history
    let bestMatch = null;
    let bestScore = 0;
    for (const h of uniqueHistory) {
      let score = 0;
      if (norm.length >= 3 && h.norm.length >= 3) {
        if (norm.includes(h.norm) || h.norm.includes(norm)) {
          const shorter = Math.min(norm.length, h.norm.length);
          const longer = Math.max(norm.length, h.norm.length);
          score = 0.78 + 0.16 * (shorter / longer);
        } else {
          score = bigramSimilarity(norm, h.norm);
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestMatch = h;
      }
    }

    if (bestMatch && bestScore >= 0.45 && validCatMap.has(bestMatch.catId)) {
      const cat = validCatMap.get(bestMatch.catId);
      return {
        categoryId: cat.id,
        categoryName: cat.name,
        reason: `類似履歴から予測（${bestMatch.sampleLabel.slice(0, 12)}）`,
        confidence: Math.round(bestScore * 100) / 100
      };
    }

    // Step C: Built-in merchant keyword rules
    return guessCategoryByBuiltinRules(raw, variableCategories);
  };

  // 2. Collect unassigned variable expenses
  const targetList = (allExpenses || []).filter((e) => {
    if (!e || e.is_deleted || e.type === 'fixed' || e.type === 'income') return false;
    const cid = String(e.categoryId ?? 'unassigned');
    if (cid !== 'unassigned' && validCatMap.has(cid)) return false;
    if (targetCycle && e.date) {
      const c = getCycle(e.date);
      if (c.key !== targetCycle.key) return false;
    }
    return true;
  });

  return targetList
    .sort((a, b) => parseLocalDate(b.date) - parseLocalDate(a.date))
    .map((exp) => {
      const pred = predictFor(exp);
      return {
        id: exp.id,
        source: exp.source || 'manual',
        date: exp.date,
        label: String(exp.memo || exp.merchant || '未入力').replace(/\s*\(VISA自動\)\s*/g, '').replace(/／ＮＦＣ$/g, '').trim(),
        amount: Number(exp.amount) || 0,
        suggestedCategoryId: pred ? pred.categoryId : 'unassigned',
        reason: pred ? pred.reason : '一致候補なし（手動選択）',
        selected: Boolean(pred)
      };
    });
};

export const SHOPPING_TAG = '買い物リスト';

export const isShoppingListTodo = (todo) => {
  if (!todo) return false;
  if (Array.isArray(todo.tags)) return todo.tags.includes(SHOPPING_TAG);
  return false;
};

/**
 * Cross-checks shopping list items against past non-dining purchases so Mocchi avoids
 * confusing eating out ("外食でパスタ") with buying groceries ("パスタを買う").
 */
export const analyzeTodoAgainstHistory = (todoList = [], allExpenses = [], categories = []) => {
  const shoppingTodos = (todoList || []).filter((t) => t && t.text && isShoppingListTodo(t));
  if (shoppingTodos.length === 0) return [];

  const diningCatIds = new Set(
    (categories || [])
      .filter((c) => /外食|コンビニ|交際|カフェ/.test(String(c.name || '')))
      .map((c) => String(c.id))
  );

  const pastExpenses = (allExpenses || [])
    .filter((e) => {
      if (!e || e.is_deleted || e.type === 'fixed' || e.type === 'income' || !e.date) return false;
      // Exclude restaurant/cafe/convenience-store dining from grocery/item duplicate checks
      if (diningCatIds.has(String(e.categoryId ?? ''))) return false;
      return true;
    })
    .sort((a, b) => parseLocalDate(b.date) - parseLocalDate(a.date));

  const cleanLabel = (str) =>
    String(str || '').replace(/\s*\(VISA自動\)\s*/g, '').replace(/／ＮＦＣ$/g, '').trim();

  const insights = [];

  shoppingTodos.forEach((todo) => {
    const todoText = String(todo.text || '').trim();
    const normTodo = normalizeMerchantKey(todoText);
    if (!normTodo) return;

    let bestExp = null;
    let bestScore = 0;

    for (const exp of pastExpenses) {
      const expText = cleanLabel(exp.memo || exp.merchant || '');
      const normExp = normalizeMerchantKey(expText);
      if (normExp.length < 3) continue;

      let score = 0;
      if (normTodo === normExp) {
        score = 1.0;
      } else if (normTodo.length >= 3 && (normExp.includes(normTodo) || normTodo.includes(normExp))) {
        score = 0.85;
      } else if (normTodo.length >= 4 && normExp.length >= 4) {
        score = bigramSimilarity(normTodo, normExp);
      }

      if (score > bestScore) {
        bestScore = score;
        bestExp = { exp, expText };
        if (score >= 0.99) break;
      }
    }

    if (bestExp && bestScore >= 0.72) {
      const d = parseLocalDate(bestExp.exp.date);
      const shopPart = bestExp.expText && bestExp.expText !== todoText ? `「${bestExp.expText.slice(0, 14)}」で` : '';
      insights.push({
        type: 'duplicate',
        todoId: todo.id,
        todoText,
        matchDate: bestExp.exp.date,
        matchShop: bestExp.expText,
        matchAmount: Number(bestExp.exp.amount) || 0,
        message: `「${todoText}」は${d.getMonth() + 1}月${d.getDate()}日に${shopPart}買ってるけど重複してない？`
      });
    } else {
      insights.push({
        type: 'question',
        todoId: todo.id,
        todoText,
        message: `「${todoText}」って本当に今必要かな？`
      });
    }
  });

  return insights;
};

/**
 * Builds a rich, varied pool of live situational remarks for Mocchi so every reload/open feels fresh.
 */
export const buildMocchiRemarkPool = ({ summary, calData, todoList = [], categories = [], now = new Date() }) => {
  const pool = [];
  const {
    daysInfo,
    trueRemaining,
    dailyAllowance,
    status,
    calendar,
    smallTreats,
    savedResistedTotal,
    allExpenses
  } = summary;

  // 1. Shopping list duplicate & gentle checks (at most 1-2 entries so it doesn't dominate)
  const todoInsights = analyzeTodoAgainstHistory(todoList, allExpenses, categories);
  todoInsights.slice(0, 2).forEach((ins) => {
    pool.push({
      mood: ins.type === 'duplicate' ? 'thinking' : 'normal',
      text: ins.message
    });
  });
  const shoppingTodos = (todoList || []).filter((t) => t && t.text && isShoppingListTodo(t));
  if (shoppingTodos.length >= 2) {
    const pick = shoppingTodos[Math.floor(Math.random() * shoppingTodos.length)];
    pool.push({
      mood: 'thinking',
      text: `買い物リストに${shoppingTodos.length}件あるよ。「${pick.text}」は本当に急ぎ？`
    });
  }

  // 2. Budget & remaining balance lines
  if (trueRemaining < 0) {
    pool.push({ mood: 'strict', text: '予算オーバー中だよ…今日はお財布しまっておこう' });
    pool.push({ mood: 'strict', text: `あと${daysInfo.daysLeft}日、ノーマネーデーを増やして巻き返そう！` });
  } else if (status === 'danger') {
    pool.push({ mood: 'strict', text: `1日${formatCurrency(Math.max(0, dailyAllowance))}ペース。コンビニだけ気をつけてね` });
    pool.push({ mood: 'strict', text: `残り${daysInfo.daysLeft}日！小さな贅沢を1回見送るだけでかなり楽になるよ` });
  } else {
    pool.push({ mood: 'normal', text: `1日${formatCurrency(Math.max(0, dailyAllowance))}まで使えるよ。いいペース！` });
    pool.push({ mood: 'happy', text: `残り${daysInfo.daysLeft}日、このまま月1万円うかせちゃおう` });
  }

  // 3. Calendar upcoming events
  const upcoming = calendar?.inCycleEvents || [];
  upcoming.slice(0, 2).forEach((ev) => {
    const md = ev.date.slice(5).replace('-', '/');
    pool.push({
      mood: 'thinking',
      text: `${md}に「${ev.title}」（${formatCurrency(ev.estimatedAmount)}見込）があるよ。今のうち温存しよ`
    });
  });

  // 4. No-Spend Day streak
  if (calData) {
    if (calData.currentStreak >= 2) {
      pool.push({ mood: 'happy', text: `${calData.currentStreak}日連続で支出ゼロ！すごいよ、この調子！` });
    } else if (calData.noSpendCount >= 1) {
      pool.push({ mood: 'normal', text: `今月すでにお金を使わなかった日が${calData.noSpendCount}日あるよ！` });
    }
  }

  // 5. Small treats & saved resistances
  if (smallTreats?.last7DaysCount >= 2) {
    pool.push({
      mood: 'strict',
      text: `今週おやつ・コンビニ系が${smallTreats.last7DaysCount}回。今日はお茶だけで乗り切ろ`
    });
  }
  if (savedResistedTotal > 0) {
    pool.push({
      mood: 'happy',
      text: `今月すでに見送りで${formatCurrency(savedResistedTotal)}も守れてるよ！`
    });
  }

  // 6. Time-of-day lifestyle nudges
  const hour = now.getHours();
  if (hour >= 15 && hour <= 21) {
    pool.push({ mood: 'thinking', text: '現場おつかれさま！帰りのコンビニ、寄らずに帰れたら大勝利だよ' });
    pool.push({ mood: 'normal', text: '残業のお供、買う前に一回だけ深呼吸してみよ' });
  } else if (hour >= 6 && hour <= 11) {
    pool.push({ mood: 'happy', text: 'おはよう！今日もノーマネーデー狙っていこう' });
  } else if (hour >= 22 || hour <= 4) {
    pool.push({ mood: 'strict', text: '夜のネット買いは危険だよ。カートに入れて明日もう一度見よ' });
  } else {
    pool.push({ mood: 'normal', text: 'スーパーのついで買いに気をつけてね。リストのものだけ！' });
  }

  // Deduplicate by text
  const seen = new Set();
  return pool.filter((item) => {
    if (!item.text || seen.has(item.text)) return false;
    seen.add(item.text);
    return true;
  });
};

export const pickFreshMocchiRemark = ({ pool = [], previousLine = '' }) => {
  if (!pool.length) return { mood: 'normal', text: '今日もムリなく1万円うかせていこう' };
  const fresh = pool.filter((item) => item.text !== previousLine);
  const candidates = fresh.length > 0 ? fresh : pool;
  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx];
};
