/**
 * Client-side Japanese Payslip PDF Parser (PDF.js) + 2026 (令和8年分) Furusato Nozei Calculator
 * Runs 100% locally in the browser — payslip PDFs never leave the user's device.
 */

const PDFJS_CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.min.mjs';
const PDFJS_WORKER_CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.worker.min.mjs';

let pdfjsLibPromise = null;

const loadPdfJs = async () => {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = import(PDFJS_CDN).then((lib) => {
      if (lib.GlobalWorkerOptions) {
        lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_CDN;
      }
      return lib;
    });
  }
  return pdfjsLibPromise;
};

const normalizeStr = (s) =>
  String(s || '')
    .normalize('NFKC')
    .replace(/\u3000/g, ' ')
    .trim();

const parseSignedInt = (str) => {
  const cleaned = normalizeStr(str).replace(/[,¥円\s]/g, '');
  if (!/^-?\d+$/.test(cleaned)) return null;
  return parseInt(cleaned, 10);
};

const isNumericToken = (str) => {
  const cleaned = normalizeStr(str).replace(/[,¥円\s]/g, '');
  return /^-?\d+$/.test(cleaned);
};

const isTimeToken = (str) => /^\d{1,3}:\d{2}$/.test(normalizeStr(str));

/**
 * Parse a payslip from PDF.js text items with (x, y, width) coordinates.
 * Handles multi-line headers (e.g. "子ども・子育て支援" + "金") and matches values directly below labels.
 */
export const parsePayslipFromItems = (items = [], fallbackFileName = '') => {
  const normalized = items
    .map((it) => ({
      str: normalizeStr(it.str),
      x: Number(it.x ?? it.transform?.[4] ?? 0),
      y: Number(it.y ?? it.transform?.[5] ?? 0),
      w: Number(it.width ?? it.w ?? 0)
    }))
    .filter((it) => it.str.length > 0);

  // Build plain text lines (top-to-bottom, left-to-right) for header metadata & fallback
  const byLine = [];
  normalized
    .slice()
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .forEach((it) => {
      const existing = byLine.find((row) => Math.abs(row.y - it.y) <= 4);
      if (existing) {
        existing.items.push(it);
      } else {
        byLine.push({ y: it.y, items: [it] });
      }
    });

  const plainLines = byLine.map((row) =>
    row.items
      .sort((a, b) => a.x - b.x)
      .map((i) => i.str)
      .join(' ')
  );
  const fullText = plainLines.join('\n');

  // Merge multi-line text labels within the same table cell (same X center, small vertical gap)
  const cells = normalized.map((it) => ({
    str: it.str,
    cx: it.x + it.w / 2,
    x: it.x,
    y: it.y,
    w: it.w,
    merged: false
  }));

  const mergedCells = [];
  cells
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .forEach((cell) => {
      if (isNumericToken(cell.str) || isTimeToken(cell.str)) {
        mergedCells.push(cell);
        return;
      }
      const parent = mergedCells.find(
        (p) =>
          !isNumericToken(p.str) &&
          !isTimeToken(p.str) &&
          Math.abs(p.cx - cell.cx) <= 26 &&
          p.y - cell.y > 2 &&
          p.y - cell.y <= 18
      );
      if (parent) {
        parent.str += cell.str;
        parent.y = (parent.y + cell.y) / 2;
      } else {
        mergedCells.push(cell);
      }
    });

  const findValueBelowLabel = (labelMatchers, { allowTime = false } = {}) => {
    const labelCell = mergedCells.find((c) => {
      const compact = c.str.replace(/\s+/g, '');
      return labelMatchers.some((m) => (m instanceof RegExp ? m.test(compact) : compact === m));
    });
    if (!labelCell) return null;

    let best = null;
    let bestScore = Infinity;
    for (const cand of mergedCells) {
      if (cand === labelCell) continue;
      if (allowTime ? !isTimeToken(cand.str) && !isNumericToken(cand.str) : !isNumericToken(cand.str)) continue;
      const dy = labelCell.y - cand.y;
      const dx = Math.abs(labelCell.cx - cand.cx);
      if (dy > 4 && dy <= 55 && dx <= 45) {
        const score = dy + dx * 1.4;
        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      }
    }
    if (!best) return null;
    return allowTime ? best.str : parseSignedInt(best.str);
  };

  // Fallback parser from plain lines if coordinates were sparse
  const textFallback = parsePayslipFromPlainText(fullText, fallbackFileName);

  const pickNum = (matchers, fallbackVal = 0) => {
    const v = findValueBelowLabel(matchers);
    return v !== null ? v : fallbackVal;
  };

  const monthMatch =
    fullText.match(/(\d{4})年\s*(\d{1,2})月分/) ||
    normalizeStr(fallbackFileName).match(/(\d{4})年\s*(\d{1,2})月/) ||
    fullText.match(/支給日\s*(\d{4})年\s*(\d{1,2})月/);
  const payDateMatch = fullText.match(/支給日\s*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
  const isBonus = /賞与/.test(fullText) || /賞与/.test(normalizeStr(fallbackFileName));

  const year = monthMatch ? Number(monthMatch[1]) : new Date().getFullYear();
  const month = monthMatch ? Number(monthMatch[2]) : new Date().getMonth() + 1;
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const payDate = payDateMatch
    ? `${payDateMatch[1]}-${String(payDateMatch[2]).padStart(2, '0')}-${String(payDateMatch[3]).padStart(2, '0')}`
    : '';

  const grossPay = pickNum(['総支給額', '支給合計'], textFallback.grossPay);
  const totalDeduction = pickNum(['控除合計', '控除計'], textFallback.totalDeduction);
  const netPay = pickNum(['差引支給額', '口座1振込額', '振込支給額', '手取額'], textFallback.netPay);

  const overtimePay =
    pickNum(['残業手当', '時間外手当', '普通残業手当'], textFallback.overtimePay) +
    pickNum(['休日出勤手当', '休日手当'], 0) +
    pickNum(['深夜手当', '深夜残業手当'], 0);

  const commuteNonTaxable = pickNum(['通勤手当/非課税', '非課税通勤費', '非課税通勤手当'], textFallback.commuteNonTaxable);
  const dcRaw = pickNum(['確定拠出年金掛金', '確定拠出年金', '選択制DC'], textFallback.dcRaw);
  const dcDeduction = Math.abs(dcRaw || 0);

  const healthIns = pickNum(['健康保険料', '健康保険'], textFallback.healthIns);
  const childSupportIns = pickNum([/^子ども.*子育て支援金?$/, '子ども子育て支援金'], textFallback.childSupportIns);
  const pensionIns = pickNum(['厚生年金保険料', '厚生年金'], textFallback.pensionIns);
  const employmentIns = pickNum(['雇用保険料', '雇用保険'], textFallback.employmentIns);
  const careIns = pickNum(['介護保険料', '介護保険'], textFallback.careIns);
  const socialInsurance = healthIns + childSupportIns + pensionIns + employmentIns + careIns;

  const incomeTax = pickNum(['所得税'], textFallback.incomeTax);
  const residentTax = pickNum(['住民税'], textFallback.residentTax);
  const companyHousingRent = pickNum(['家賃', '社宅費', '寮費'], textFallback.companyHousingRent);

  const ytdGross = pickNum(['年間総支給額'], textFallback.ytdGross);
  const ytdTaxable = pickNum(['年間源泉対象額', '年間課税支給額', '課税対象額累計'], textFallback.ytdTaxable);
  const ytdSocialInsurance = pickNum(['年間社会保険料', '社会保険料累計'], textFallback.ytdSocialInsurance);
  const ytdIncomeTax = pickNum(['年間所得税', '所得税累計'], textFallback.ytdIncomeTax);

  const overtimeHours =
    findValueBelowLabel([/^法定外時間/, '時間外時間', '残業時間'], { allowTime: true }) ||
    textFallback.overtimeHours ||
    '';

  const baseNet = isBonus ? 0 : Math.max(0, netPay - overtimePay);
  const overtimeNet = isBonus ? 0 : overtimePay;
  const bonusNet = isBonus ? netPay : 0;

  return {
    fileName: fallbackFileName,
    year,
    month,
    monthKey,
    payDate,
    isBonus,
    grossPay,
    totalDeduction,
    netPay,
    baseNet,
    overtimeNet,
    bonusNet,
    overtimePay,
    overtimeHours,
    commuteNonTaxable,
    dcDeduction,
    healthIns,
    childSupportIns,
    pensionIns,
    employmentIns,
    careIns,
    socialInsurance,
    incomeTax,
    residentTax,
    companyHousingRent,
    ytdGross,
    ytdTaxable,
    ytdSocialInsurance,
    ytdIncomeTax
  };
};

/**
 * Pure plain-text payslip table parser (works without coordinates & used in Node unit tests).
 */
export const parsePayslipFromPlainText = (rawText, fallbackFileName = '') => {
  const text = normalizeStr(rawText);
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Rejoin multi-line wrapped header "子ども・子育て支援" + "金"
  const mergedLines = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === '金' && mergedLines.length > 0 && mergedLines[mergedLines.length - 1].includes('子ども・子育て支援')) {
      mergedLines[mergedLines.length - 1] += '金';
      continue;
    }
    if (
      mergedLines.length > 0 &&
      mergedLines[mergedLines.length - 1].startsWith('控除 ') &&
      !isNumericToken(line.split(/\s+/)[0]) &&
      !line.startsWith('控除合計') &&
      !line.startsWith('支払') &&
      !line.startsWith('累計')
    ) {
      mergedLines[mergedLines.length - 1] += ' ' + line;
      continue;
    }
    mergedLines.push(line);
  }

  const kv = {};
  const rowPrefixes = new Set(['勤怠', '支給', '控除', '支払', '累計']);

  for (let i = 0; i < mergedLines.length - 1; i++) {
    const headerTokens = mergedLines[i].split(/\s+/).filter((t) => !rowPrefixes.has(t));
    const valTokens = mergedLines[i + 1].split(/\s+/);
    const allValsData = valTokens.length > 0 && valTokens.every((t) => isNumericToken(t) || isTimeToken(t));
    if (allValsData && headerTokens.length === valTokens.length) {
      headerTokens.forEach((h, idx) => {
        kv[h] = valTokens[idx];
      });
    }
  }

  const getNum = (keys) => {
    for (const k of keys) {
      for (const [hk, hv] of Object.entries(kv)) {
        if (hk === k || hk.includes(k)) {
          const parsed = parseSignedInt(hv);
          if (parsed !== null) return parsed;
        }
      }
    }
    return 0;
  };

  const getRaw = (keys) => {
    for (const k of keys) {
      for (const [hk, hv] of Object.entries(kv)) {
        if (hk === k || hk.includes(k)) return hv;
      }
    }
    return '';
  };

  const monthMatch =
    text.match(/(\d{4})年\s*(\d{1,2})月分/) ||
    normalizeStr(fallbackFileName).match(/(\d{4})年\s*(\d{1,2})月/) ||
    text.match(/支給日\s*(\d{4})年\s*(\d{1,2})月/);
  const payDateMatch = text.match(/支給日\s*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
  const isBonus = /賞与/.test(text) || /賞与/.test(normalizeStr(fallbackFileName));

  const year = monthMatch ? Number(monthMatch[1]) : new Date().getFullYear();
  const month = monthMatch ? Number(monthMatch[2]) : new Date().getMonth() + 1;
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const payDate = payDateMatch
    ? `${payDateMatch[1]}-${String(payDateMatch[2]).padStart(2, '0')}-${String(payDateMatch[3]).padStart(2, '0')}`
    : '';

  const grossPay = getNum(['総支給額', '支給合計']);
  const totalDeduction = getNum(['控除合計', '控除計']);
  const netPay = getNum(['差引支給額', '口座1振込額', '振込支給額']);
  const overtimePay = getNum(['残業手当', '時間外手当']) + getNum(['休日出勤手当', '休日手当']) + getNum(['深夜手当']);
  const commuteNonTaxable = getNum(['通勤手当/非課税', '非課税通勤']);
  const dcRaw = getNum(['確定拠出年金掛金', '確定拠出年金']);
  const dcDeduction = Math.abs(dcRaw);

  const healthIns = getNum(['健康保険料', '健康保険']);
  const childSupportIns = getNum(['子ども・子育て支援金', '子ども・子育て支援']);
  const pensionIns = getNum(['厚生年金保険料', '厚生年金']);
  const employmentIns = getNum(['雇用保険料', '雇用保険']);
  const careIns = getNum(['介護保険料', '介護保険']);
  const socialInsurance = healthIns + childSupportIns + pensionIns + employmentIns + careIns;

  const incomeTax = getNum(['所得税']);
  const residentTax = getNum(['住民税']);
  const companyHousingRent = getNum(['家賃', '社宅費', '寮費']);

  const ytdGross = getNum(['年間総支給額']);
  const ytdTaxable = getNum(['年間源泉対象額', '年間課税支給額']);
  const ytdSocialInsurance = getNum(['年間社会保険料']);
  const ytdIncomeTax = getNum(['年間所得税']);
  const overtimeHours = getRaw(['法定外時間', '残業時間']);

  return {
    fileName: fallbackFileName,
    year,
    month,
    monthKey,
    payDate,
    isBonus,
    grossPay,
    totalDeduction,
    netPay,
    baseNet: isBonus ? 0 : Math.max(0, netPay - overtimePay),
    overtimeNet: isBonus ? 0 : overtimePay,
    bonusNet: isBonus ? netPay : 0,
    overtimePay,
    overtimeHours,
    commuteNonTaxable,
    dcRaw,
    dcDeduction,
    healthIns,
    childSupportIns,
    pensionIns,
    employmentIns,
    careIns,
    socialInsurance,
    incomeTax,
    residentTax,
    companyHousingRent,
    ytdGross,
    ytdTaxable,
    ytdSocialInsurance,
    ytdIncomeTax
  };
};

export const extractPayslipFromPdfFile = async (file) => {
  const pdfjs = await loadPdfJs();
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const page = await doc.getPage(1);
  const content = await page.getTextContent();
  return parsePayslipFromItems(content.items || [], file.name || '');
};

/**
 * 2026年（令和8年分）給与所得の算出（給与所得控除 最低保障74万円対応）
 */
export const computeSalaryIncome2026 = (annualTaxableSalary) => {
  const s = Math.max(0, Math.floor(Number(annualTaxableSalary) || 0));
  if (s <= 740000) return 0;
  if (s < 2200000) return Math.max(0, s - 740000);
  if (s < 6600000) {
    // Official NTA 4,000-yen bracket rounding for salary under 6.6M
    const base = Math.floor(s / 4000) * 4000;
    if (s <= 3600000) {
      return Math.max(0, Math.floor(base * 0.7 - 80000));
    }
    return Math.max(0, Math.floor(base * 0.8 - 440000));
  }
  if (s <= 8500000) {
    return Math.max(0, Math.floor(s * 0.9 - 1100000));
  }
  return Math.max(0, s - 1950000);
};

/**
 * 2026年（令和8年分）所得税 基礎控除（合計所得金額別）
 */
const getIncomeTaxBasicDeduction2026 = (totalIncome) => {
  if (totalIncome <= 4890000) return 1040000;
  if (totalIncome <= 6550000) return 670000;
  if (totalIncome <= 23500000) return 620000;
  if (totalIncome <= 24000000) return 480000;
  if (totalIncome <= 24500000) return 320000;
  if (totalIncome <= 25000000) return 160000;
  return 0;
};

const getMarginalIncomeTaxRate = (taxableIncome) => {
  if (taxableIncome <= 0) return 0;
  if (taxableIncome <= 1950000) return 0.05;
  if (taxableIncome <= 3300000) return 0.10;
  if (taxableIncome <= 6950000) return 0.20;
  if (taxableIncome <= 9000000) return 0.23;
  if (taxableIncome <= 18000000) return 0.33;
  if (taxableIncome <= 40000000) return 0.40;
  return 0.45;
};

/**
 * 生命保険料控除（新制度・1区分）の正確な算出
 * 所得税（上限40,000円）と住民税（上限28,000円）で計算式が異なる
 */
export const computeLifeInsuranceDeduction = (annualPaid) => {
  const p = Math.max(0, Math.floor(Number(annualPaid) || 0));
  if (p <= 0) return { incomeTax: 0, residentTax: 0 };

  let incomeTax = 0;
  if (p <= 20000) incomeTax = p;
  else if (p <= 40000) incomeTax = Math.floor(p / 2) + 10000;
  else if (p <= 80000) incomeTax = Math.floor(p / 4) + 20000;
  else incomeTax = 40000;

  let residentTax = 0;
  if (p <= 12000) residentTax = p;
  else if (p <= 32000) residentTax = Math.floor(p / 2) + 6000;
  else if (p <= 56000) residentTax = Math.floor(p / 4) + 14000;
  else residentTax = 28000;

  return { incomeTax, residentTax };
};

const LIFE_INS_KEYWORDS = [
  '富国生命', '富国', 'フコク生命', 'フコクセイメイ', 'フコク',
  '日本生命', '明治安田', '第一生命', '住友生命', 'かんぽ生命',
  'アフラック', 'AFLAC', 'メットライフ', 'METLIFE', 'ソニー生命',
  'オリックス生命', 'アクサ生命', 'プルデンシャル', 'ライフネット',
  '県民共済', '都民共済', '府民共済', 'コープ共済', '全労済', 'こくみん共済',
  '生命保険', '医療保険', 'がん保険', '個人年金'
];

const EXCLUDE_INS_KEYWORDS = ['自動車保険', '車両保険', '自賠責', '火災保険', '自転車保険', 'ペット保険', '社会保険', '健康保険', '雇用保険', '厚生年金'];

const IDECO_KEYWORDS = ['IDECO', 'イデコ', '個人型確定拠出', '国民年金基金'];

const isLifeInsuranceName = (text) => {
  const norm = normalizeStr(text).toUpperCase();
  if (!norm) return false;
  if (EXCLUDE_INS_KEYWORDS.some((ex) => norm.includes(ex.toUpperCase()))) return false;
  return LIFE_INS_KEYWORDS.some((kw) => norm.includes(kw.toUpperCase()));
};

const isIdecoName = (text) => {
  const norm = normalizeStr(text).toUpperCase();
  if (!norm) return false;
  return IDECO_KEYWORDS.some((kw) => norm.includes(kw.toUpperCase()));
};

/**
 * 固定費・明細・特別収支から生命保険料（富国生命など）やiDeCoを自動抽出して控除額を算出
 */
export const extractAutoTaxDeductions = ({
  fixedCosts = [],
  allExpenses = [],
  specialTransactions = [],
  targetYear = new Date().getFullYear()
}) => {
  const detectedItems = [];
  const coveredFixedNames = new Set();
  let totalLifePaid = 0;
  let totalIdecoPaid = 0;

  // 1. 毎月の固定費から抽出（月額 × 12ヶ月）
  (fixedCosts || []).forEach((fc) => {
    if (!fc || !fc.name) return;
    const amt = Number(fc.amount) || 0;
    if (amt <= 0) return;
    if (isLifeInsuranceName(fc.name)) {
      const annual = amt * 12;
      totalLifePaid += annual;
      coveredFixedNames.add(normalizeStr(fc.name).toUpperCase());
      detectedItems.push({
        type: 'life_insurance',
        name: fc.name,
        annualPaid: annual,
        detail: `固定費 ${amt.toLocaleString('ja-JP')}円 × 12ヶ月`
      });
    } else if (isIdecoName(fc.name)) {
      const annual = amt * 12;
      totalIdecoPaid += annual;
      coveredFixedNames.add(normalizeStr(fc.name).toUpperCase());
      detectedItems.push({
        type: 'ideco',
        name: fc.name,
        annualPaid: annual,
        detail: `固定費 ${amt.toLocaleString('ja-JP')}円 × 12ヶ月`
      });
    }
  });

  // 2. 対象年の明細（固定費自動計上以外）から保険・iDeCoの支払いを抽出
  const expByName = new Map();
  (allExpenses || []).forEach((e) => {
    if (!e || e.is_deleted || e.type === 'income' || e.isAutoAdded || !e.date) return;
    if (!String(e.date).startsWith(`${targetYear}-`)) return;
    const rawName = String(e.merchant || e.memo || e.name || '').replace(/\s*\(VISA自動\)\s*/g, '').trim();
    if (!rawName) return;
    const norm = normalizeStr(rawName).toUpperCase();
    // Skip if already counted via fixedCosts
    let alreadyCovered = false;
    coveredFixedNames.forEach((fn) => {
      if (norm.includes(fn) || fn.includes(norm)) alreadyCovered = true;
    });
    if (alreadyCovered) return;

    const isLife = isLifeInsuranceName(rawName);
    const isIdeco = !isLife && isIdecoName(rawName);
    if (!isLife && !isIdeco) return;

    const key = `${isLife ? 'life' : 'ideco'}:${norm}`;
    const prev = expByName.get(key) || { type: isLife ? 'life_insurance' : 'ideco', name: rawName, sum: 0, months: new Set() };
    prev.sum += Number(e.amount) || 0;
    prev.months.add(String(e.date).slice(0, 7));
    expByName.set(key, prev);
  });

  expByName.forEach((entry) => {
    const mCount = entry.months.size;
    // Monthly recurring payments detected across 2..11 months -> annualize cleanly
    const annual = mCount >= 2 && mCount < 12 ? Math.round((entry.sum / mCount) * 12) : entry.sum;
    if (entry.type === 'life_insurance') totalLifePaid += annual;
    else totalIdecoPaid += annual;
    detectedItems.push({
      type: entry.type,
      name: entry.name,
      annualPaid: annual,
      detail: mCount >= 2 && mCount < 12 ? `明細${mCount}ヶ月分から年換算` : `明細実績（${mCount}回）`
    });
  });

  // 3. 特別収支（年払い保険料など）
  (specialTransactions || []).forEach((st) => {
    if (!st || st.type === 'income' || Number(st.year) !== Number(targetYear)) return;
    const amt = Number(st.amount) || 0;
    if (amt <= 0) return;
    const label = `${st.name || ''} ${st.memo || ''}`.trim();
    if (isLifeInsuranceName(label)) {
      totalLifePaid += amt;
      detectedItems.push({
        type: 'life_insurance',
        name: st.name || '生命保険',
        annualPaid: amt,
        detail: `${st.month}月 特別支出`
      });
    }
  });

  const lifeDed = computeLifeInsuranceDeduction(totalLifePaid);

  return {
    detectedItems,
    totalLifePaid,
    lifeInsIncomeTax: lifeDed.incomeTax,
    lifeInsResidentTax: lifeDed.residentTax,
    idecoDeduction: totalIdecoPaid,
    totalAutoIncomeTax: lifeDed.incomeTax + totalIdecoPaid,
    totalAutoResidentTax: lifeDed.residentTax + totalIdecoPaid
  };
};

/**
 * 2026年（令和8年分）独身・会社員向け ふるさと納税 控除上限額（自己負担2,000円）算出
 * - 給与明細＋賞与明細が混在していても、年間累計（最大値）と各月・賞与の社保合計から正確に集計
 * - 固定費・明細から富国生命などの生命保険料控除を自動抽出して反映
 */
export const computeFurusatoLimit2026 = ({
  salaryRecords = [],
  targetYear = new Date().getFullYear(),
  furusatoConfig = {},
  fixedCosts = [],
  allExpenses = [],
  specialTransactions = []
}) => {
  const extraBonus = Math.max(0, Number(furusatoConfig.estimatedAnnualBonus) || 0);
  const manualOtherDeductions = Math.max(0, Number(furusatoConfig.otherDeductions) || 0);
  const donatedThisYear = Math.max(0, Number(furusatoConfig.donatedThisYear) || 0);

  const autoDed = extractAutoTaxDeductions({
    fixedCosts,
    allExpenses,
    specialTransactions,
    targetYear
  });

  const yearRecords = (salaryRecords || []).filter((r) =>
    String(r.monthKey || '').startsWith(`${targetYear}-`)
  );

  // Extract month number & separate regular vs bonus records cleanly
  const enriched = yearRecords.map((r) => ({
    ...r,
    monthNum: Number(String(r.monthKey || '').split('-')[1]) || 0
  }));

  const regularRecs = enriched.filter((r) => !r.isBonus);
  const bonusRecs = enriched.filter((r) => r.isBonus);

  const ytdTaxableCandidates = enriched.filter((r) => Number(r.ytdTaxable) > 0 || Number(r.ytdGross) > 0);
  const ytdSocCandidates = enriched.filter((r) => Number(r.ytdSocialInsurance) > 0);

  // Sum of individual payslip social insurance across all uploaded salary + bonus PDFs
  const sumIndivSocialIns = enriched.reduce((s, r) => s + (Number(r.socialInsurance) || 0), 0);
  // Sum of individual taxable gross across uploaded salary + bonus PDFs
  const sumIndivGross = enriched.reduce(
    (s, r) => s + Math.max(0, (Number(r.grossPay) || 0) - (Number(r.commuteNonTaxable) || 0)),
    0
  );

  let annualTaxableSalary = 0;
  let annualSocialInsurance = 0;
  let socialInsEstimated = false;
  let basisLabel = '給与明細PDF未登録';
  let isProjected = true;
  let hasPayslipData = false;
  let hasDcInPayslip = enriched.some((r) => Number(r.dcDeduction) > 0);
  let monthsCovered = 0;

  if (ytdTaxableCandidates.length > 0) {
    hasPayslipData = true;
    // YTD cumulative monotonically increases -> pick the maximum YTD taxable across all records (immune to bonus/salary order!)
    const maxYtdTaxRec = ytdTaxableCandidates
      .slice()
      .sort((a, b) => (Number(b.ytdTaxable) || Number(b.ytdGross)) - (Number(a.ytdTaxable) || Number(a.ytdGross)))[0];
    const maxYtdTaxVal = Number(maxYtdTaxRec.ytdTaxable) || Number(maxYtdTaxRec.ytdGross) || 0;
    const maxMonthNum = Math.max(...enriched.map((r) => r.monthNum), 1);
    monthsCovered = maxMonthNum;

    // Pick maximum YTD social insurance across ALL records (so a bonus PDF missing YTD social ins never zeroes it out!)
    const maxYtdSocRec = ytdSocCandidates
      .slice()
      .sort((a, b) => (Number(b.ytdSocialInsurance) || 0) - (Number(a.ytdSocialInsurance) || 0))[0];
    const maxYtdSocVal = maxYtdSocRec ? Number(maxYtdSocRec.ytdSocialInsurance) || 0 : 0;
    const maxYtdSocMonth = maxYtdSocRec ? maxYtdSocRec.monthNum : 0;

    // Check if bonus payslips exist whose gross wasn't already inside maxYtdTaxVal (if maxYtdTaxRec is regular & sumIndivGross > maxYtdTaxVal)
    const effectiveYtdTax = Math.max(maxYtdTaxVal, sumIndivGross);

    if (maxMonthNum === 12) {
      isProjected = false;
      annualTaxableSalary = effectiveYtdTax + extraBonus;
      // If Dec bonus had ytdSocialInsurance=0, maxYtdSocVal grabs Dec regular salary's YTD, and sumIndivSocialIns adds all bonuses too!
      const bestFullYearSoc = Math.max(maxYtdSocVal, sumIndivSocialIns);
      if (bestFullYearSoc > 0) {
        // If maxYtdSocRec was e.g. 11月 or 12月 regular without Dec bonus social ins, check if bonus social ins needs adding
        const decBonusSoc = bonusRecs
          .filter((b) => b.monthNum >= maxYtdSocMonth && Number(b.ytdSocialInsurance) === 0)
          .reduce((s, b) => s + (Number(b.socialInsurance) || 0), 0);
        const adjustedYtdSoc = maxYtdSocVal > 0 ? maxYtdSocVal + decBonusSoc : 0;
        annualSocialInsurance = Math.max(bestFullYearSoc, adjustedYtdSoc) + Math.round(extraBonus * 0.145);
      } else {
        annualSocialInsurance = Math.round(annualTaxableSalary * 0.145);
        socialInsEstimated = true;
      }
      basisLabel = bonusRecs.length > 0
        ? `${targetYear}年12月累計＋賞与${bonusRecs.length}回（年間確定）`
        : `${targetYear}年12月累計（年間確定）`;
    } else {
      isProjected = true;
      annualTaxableSalary = Math.round(maxYtdTaxVal * (12 / maxMonthNum)) + extraBonus;
      if (maxYtdSocVal > 0 && maxYtdSocMonth > 0) {
        annualSocialInsurance = Math.round(maxYtdSocVal * (12 / maxYtdSocMonth)) + Math.round(extraBonus * 0.145);
      } else if (sumIndivSocialIns > 0 && regularRecs.length > 0) {
        annualSocialInsurance = Math.round((sumIndivSocialIns / regularRecs.length) * 12) + Math.round(extraBonus * 0.145);
      } else {
        annualSocialInsurance = Math.round(annualTaxableSalary * 0.145);
        socialInsEstimated = true;
      }
      basisLabel = `${maxMonthNum}月分までの累計から12ヶ月換算`;
    }
  } else if (regularRecs.length > 0 || bonusRecs.length > 0) {
    hasPayslipData = true;
    const regCount = regularRecs.length;
    monthsCovered = regCount;
    const avgMonthlyGross =
      regCount > 0
        ? regularRecs.reduce(
            (s, r) => s + (Number(r.grossPay) || (Number(r.baseNet) + Number(r.overtimeNet)) * 1.28),
            0
          ) / regCount
        : 0;
    const recordedBonusGross = bonusRecs.reduce(
      (s, r) => s + (Number(r.grossPay) || Number(r.bonusNet) * 1.25),
      0
    );
    annualTaxableSalary = Math.round(avgMonthlyGross * 12 + recordedBonusGross + extraBonus);

    if (sumIndivSocialIns > 0 && regCount > 0) {
      const regSoc = regularRecs.reduce((s, r) => s + (Number(r.socialInsurance) || 0), 0);
      const bonusSoc = bonusRecs.reduce((s, r) => s + (Number(r.socialInsurance) || 0), 0);
      annualSocialInsurance = Math.round((regSoc / regCount) * 12 + bonusSoc + extraBonus * 0.145);
    } else {
      annualSocialInsurance = Math.round(annualTaxableSalary * 0.145);
      socialInsEstimated = true;
    }
    isProjected = regCount < 12;
    basisLabel = `${regCount}ヶ月分${bonusRecs.length ? `＋賞与${bonusRecs.length}回` : ''}から算出`;
  }

  if (!hasPayslipData || annualTaxableSalary <= 0) {
    return {
      hasPayslipData: false,
      isProjected: true,
      monthsCovered: 0,
      basisLabel,
      annualTaxableSalary: 0,
      salaryIncome: 0,
      annualSocialInsurance: 0,
      socialInsEstimated: false,
      incomeTaxRatePct: 0,
      residentIncomeLevy: 0,
      theoreticalMax: 0,
      safeLimit: 0,
      donatedThisYear,
      remainingSafeLimit: 0,
      hasDcInPayslip,
      autoDed
    };
  }

  const salaryIncome = computeSalaryIncome2026(annualTaxableSalary);
  const basicDedIncome = getIncomeTaxBasicDeduction2026(salaryIncome);
  const basicDedResident = 430000;

  const totalDedIncomeTax =
    basicDedIncome + annualSocialInsurance + autoDed.totalAutoIncomeTax + manualOtherDeductions;
  const totalDedResidentTax =
    basicDedResident + annualSocialInsurance + autoDed.totalAutoResidentTax + manualOtherDeductions;

  const taxableIncomeTax = Math.max(0, Math.floor((salaryIncome - totalDedIncomeTax) / 1000) * 1000);
  const incomeTaxRate = getMarginalIncomeTaxRate(taxableIncomeTax);

  const taxableResidentTax = Math.max(0, Math.floor((salaryIncome - totalDedResidentTax) / 1000) * 1000);
  const adjustmentDeduction = taxableResidentTax > 0 ? 2500 : 0;
  const residentIncomeLevy = Math.max(0, Math.round(taxableResidentTax * 0.10) - adjustmentDeduction);

  const denominator = 0.90 - incomeTaxRate * 1.021;
  const theoreticalMax =
    residentIncomeLevy > 0 && denominator > 0
      ? Math.floor((residentIncomeLevy * 0.20) / denominator) + 2000
      : 0;

  const safeLimit = theoreticalMax >= 4000 ? Math.floor((theoreticalMax - 2000) / 1000) * 1000 : 0;
  const remainingSafeLimit = Math.max(0, safeLimit - donatedThisYear);

  return {
    hasPayslipData: true,
    isProjected,
    monthsCovered,
    basisLabel,
    annualTaxableSalary,
    salaryIncome,
    annualSocialInsurance,
    socialInsEstimated,
    incomeTaxRatePct: Math.round(incomeTaxRate * 100),
    residentIncomeLevy,
    theoreticalMax,
    safeLimit,
    donatedThisYear,
    remainingSafeLimit,
    hasDcInPayslip,
    autoDed
  };
};

/**
 * Generates an instant, disciplined bonus allocation plan totaling 100% of net bonus
 * so there is zero unallocated "成り行き発射" cash left lying around.
 */
export const buildDefaultBonusPlan = ({
  bonusAmount = 200000,
  summary = null,
  furusato = null
}) => {
  const total = Math.max(0, Math.round(Number(bonusAmount) || 0));
  if (total <= 0) {
    return { totalAmount: 0, headline: 'ボーナスの手取り額を入力してね。', rule: '', items: [] };
  }

  const items = [];
  let left = total;

  // 1. 1-month advance cushion (if not yet 100% full) or Savings / Investment (NISA)
  const defense = summary?.defense;
  const cushionGap = defense
    ? Math.max(0, (Number(defense.overtimeBufferTarget) || 0) - (Number(defense.totalOvertimeSaved) || 0))
    : 0;
  const savingsTarget = Math.min(left, Math.round((total * 0.45) / 1000) * 1000);
  if (cushionGap > 0 && savingsTarget > 0) {
    const cushionAmt = Math.min(savingsTarget, Math.round(cushionGap / 1000) * 1000);
    if (cushionAmt > 0) {
      items.push({ id: 'bp_cushion', name: '1ヶ月前払いクッション補填', amount: cushionAmt, done: false, note: 'クレカ見込み買い脱却用' });
      left -= cushionAmt;
    }
    const investAmt = savingsTarget - cushionAmt;
    if (investAmt >= 5000) {
      items.push({ id: 'bp_invest', name: '先取り貯蓄・投資（NISA等）', amount: investAmt, done: false, note: '支給翌日に別口座へ移動' });
      left -= investAmt;
    }
  } else if (savingsTarget > 0) {
    items.push({ id: 'bp_invest', name: '先取り貯蓄・投資（NISA等）', amount: savingsTarget, done: false, note: '支給翌日に別口座へ移動' });
    left -= savingsTarget;
  }

  // 2. Remaining Furusato Nozei limit for this year
  const furuRem = Number(furusato?.remainingSafeLimit) || 0;
  if (furuRem >= 5000 && left >= 5000) {
    const furuAmt = Math.min(left, Math.round(furuRem / 1000) * 1000, Math.round((total * 0.25) / 1000) * 1000);
    if (furuAmt >= 5000) {
      items.push({ id: 'bp_furusato', name: 'ふるさと納税（今年残り枠）', amount: furuAmt, done: false, note: '食費・日用品の返礼品で節約効果UP' });
      left -= furuAmt;
    }
  }

  // 3. Special / irregular expenses buffer (car inspection, travel, appliances, gifts)
  if (left >= 10000) {
    const specialAmt = Math.min(left, Math.round((total * 0.20) / 1000) * 1000);
    if (specialAmt > 0) {
      items.push({ id: 'bp_special', name: '特別支出の取り置き（車・旅行・家電）', amount: specialAmt, done: false, note: '突発出費で月次家計を崩さないため' });
      left -= specialAmt;
    }
  }

  // 4. Intentional guilt-free reward cap (everything remaining -> 100% allocated!)
  if (left > 0) {
    items.push({
      id: 'bp_reward',
      name: '計画的なご褒美枠（上限）',
      amount: left,
      done: false,
      note: 'この金額だけは罪悪感ゼロで楽しんでOK'
    });
    left = 0;
  }

  return {
    totalAmount: total,
    headline: '入る前に全額の行き先を決めれば、成り行き出費はゼロにできるよ。',
    rule: '振り込まれた翌営業日までに「貯蓄・取り置き枠」を先に別口座へ移して、残ったご褒美枠だけを使うのがコツだよ。',
    items
  };
};
