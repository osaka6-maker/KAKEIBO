import { formatCurrency, formatDate, generateUUID, getCycle, parseLocalDate } from './cycle.js';

const downloadBlob = (content, filename, mimeType) => {
  const bom = new Uint8Array([0xef, 0xbb, 0xbf]);
  const blob = new Blob([bom, content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const exportCycleCSV = (summary, getCategoryName) => {
  const { cycle, cycleExpenses } = summary;
  const sorted = [...cycleExpenses].sort((a, b) => parseLocalDate(b.date) - parseLocalDate(a.date));

  const header = '日付,項目,金額,種別,取り込み元,メモ\n';
  const rows = sorted
    .map((e) => {
      const d = parseLocalDate(e.date);
      const yyyymmdd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      const itemName = e.type === 'fixed' ? e.name || getCategoryName(e.categoryId) : getCategoryName(e.categoryId);
      const memo = e.memo ? `"${String(e.memo).replace(/"/g, '""')}"` : '';
      const amt = e.type === 'income' ? e.amount : -e.amount;
      const src = e.source === 'gmail_visa' ? 'VISA自動' : e.isAutoAdded ? '固定自動' : '手動';
      return `${yyyymmdd},${itemName},${amt},${e.type},${src},${memo}`;
    })
    .join('\n');

  downloadBlob(
    header + rows,
    `KAKEIBO_${cycle.year}${String(cycle.month).padStart(2, '0')}.csv`,
    'text/csv;charset=utf-8'
  );
};

export const exportCycleMarkdown = (summary, getCategoryName) => {
  const {
    cycle,
    effectiveBudget,
    variableExpense,
    fixedExpense,
    totalIncome,
    trueRemaining,
    dailyAllowance,
    daysInfo,
    historical,
    reserves,
    calendar,
    smallTreats,
    savedResistedTotal,
    cycleExpenses
  } = summary;

  const sorted = [...cycleExpenses].sort((a, b) => parseLocalDate(b.date) - parseLocalDate(a.date));

  const lines = [
    `# 家計簿レポート ${cycle.label}`,
    '',
    `- 期間: ${formatDate(cycle.startDate)} 〜 ${formatDate(cycle.endDate)}`,
    `- 出力日: ${formatDate(new Date())}`,
    '',
    '## サマリー',
    `- 実質あと使える額: ${formatCurrency(trueRemaining)}（残り${daysInfo.daysLeft}日 / 1日あたり ${formatCurrency(dailyAllowance)}）`,
    `- 基準予算: ${formatCurrency(effectiveBudget)}`,
    `- 変動費実績: ${formatCurrency(variableExpense)}`,
    `- 固定費実績: ${formatCurrency(fixedExpense)}`,
    `- 収入合計: ${formatCurrency(totalIncome)}`,
    `- 有効月平均（変動費）: ${historical.avgMonthlyVariable > 0 ? formatCurrency(historical.avgMonthlyVariable) : '集計中'}（${historical.completedMonthsCount}ヶ月平均）`,
    '',
    '## 小さな贅沢と見送り記録',
    `- 今月の小さな贅沢: ${smallTreats.cycleCount}回 / ${formatCurrency(smallTreats.cycleTotal)}`,
    `- 購入見送り累計: ${formatCurrency(savedResistedTotal)}`,
    '',
    '## 毎月の確保枠',
    '| 項目 | 月予算 | 実績 | 残り確保 | 状態 |',
    '| --- | ---: | ---: | ---: | --- |',
    ...reserves.items.map(
      (r) =>
        `| ${r.name} | ${formatCurrency(r.budget)} | ${formatCurrency(r.actualSpent)} | ${formatCurrency(r.remainingReserve)} | ${r.isCompleted ? '済' : '確保中'} |`
    ),
    '',
    '## 明細一覧',
    '| 日付 | カテゴリ | 金額 | 元 | メモ |',
    '| --- | --- | ---: | --- | --- |',
    ...sorted.map((e) => {
      const cat = e.type === 'fixed' ? e.name || getCategoryName(e.categoryId) : getCategoryName(e.categoryId);
      const sign = e.type === 'income' ? '+' : '-';
      const src = e.source === 'gmail_visa' ? 'VISA自動' : e.isAutoAdded ? '固定' : '手動';
      const memo = (e.memo || '').replace(/\|/g, '｜');
      return `| ${e.date} | ${cat} | ${sign}${formatCurrency(e.amount)} | ${src} | ${memo} |`;
    })
  ];

  downloadBlob(
    lines.join('\n'),
    `KAKEIBO_${cycle.year}-${String(cycle.month).padStart(2, '0')}.md`,
    'text/markdown;charset=utf-8'
  );
};

/**
 * Decode uploaded CSV file automatically supporting both UTF-8 (with/without BOM) and Shift_JIS (raw Vpass CSV)
 */
export const readCsvFileAutoEncoding = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('CSVファイルの読み込みに失敗しました'));
    reader.onload = (e) => {
      const buf = new Uint8Array(e.target.result);
      // UTF-8 BOM check
      if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
        resolve(new TextDecoder('utf-8').decode(buf));
        return;
      }
      // Try UTF-8 strict first; if invalid bytes found, fall back to Shift_JIS
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
        resolve(text);
      } catch {
        resolve(new TextDecoder('shift_jis').decode(buf));
      }
    };
    reader.readAsArrayBuffer(file);
  });
};

/**
 * Parse Vpass CSV (single-month or multi-month merged) with accurate billed amount,
 * utility/gasoline/merchant auto-classification, and duplicate + fixed-cost overlap detection.
 */
export const parseVpassCsvText = (csvText, appData, allExpenses) => {
  const lines = csvText.split(/\r?\n/);
  const newItems = [];
  const seenInBatch = new Set();

  const normalize = (s) => (s || '').normalize('NFKC').toUpperCase();

  const fixedCostNames = (appData.fixedCosts || []).map((fc) => normalize(fc.name));
  const fixedCostAmounts = (appData.fixedCosts || []).map((fc) => Number(fc.amount) || 0);

  const isLikelyFixedSubscription = (nameNorm, amount) => {
    const subKeywords = ['富国生命', 'SBI証券投信積立', 'ラクテンモバイル', 'ソフトバンクM', 'NOTION'];
    if (subKeywords.some((kw) => nameNorm.includes(normalize(kw)))) return true;
    return fixedCostNames.some((fn, i) => fn && (nameNorm.includes(fn) || Math.abs(fixedCostAmounts[i] - amount) <= 100));
  };

  const guessCategory = (rawName) => {
    const n = normalize(rawName);
    const findCat = (kws) => {
      for (const kw of kws) {
        const hit = appData.categories.find((c) => c.type === 'variable' && normalize(c.name).includes(normalize(kw)));
        if (hit) return hit.id;
      }
      return null;
    };

    if (['東邦ガス', '東邦液化ガス', 'ガス', 'デンキ', '電気', 'ジヨウゲスイドウ', '水道'].some((k) => n.includes(normalize(k)))) {
      return findCat(['光熱', '水道', 'ガス', '電気', 'その他']) || 'unassigned';
    }
    if (['給油', 'ENEOS', 'エネオス', '御浜SS', 'ETC', 'イエローハット', 'タイムズパーキング'].some((k) => n.includes(normalize(k)))) {
      return findCat(['車', 'ガソリン', '交通']) || 'unassigned';
    }
    if (['スマートEX', '近鉄', 'PASMO', 'SUICA', 'タッチ決済交通', 'WILLER', 'JR東日本', 'GO(タクシー'].some((k) => n.includes(normalize(k)))) {
      return findCat(['交通', '車', '出張', 'その他']) || 'unassigned';
    }
    if (['セブン', 'ローソン', 'ファミリーマート', 'ファミマ', 'ミニストップ'].some((k) => n.includes(normalize(k)))) {
      return findCat(['コンビニ', '食費']) || 'unassigned';
    }
    if (['オークワ', 'ラ・ムー', 'マックスバリュ', 'ギユ', 'サンシ', 'Aコープ', 'コープ', '霜ふり本舗'].some((k) => n.includes(normalize(k)))) {
      return findCat(['スーパー', '食費']) || 'unassigned';
    }
    if (['ウエルシア', 'ダイソー', 'コメリ', 'イオンリテール', 'ワークマン', 'ユニクロ', 'ジーユー'].some((k) => n.includes(normalize(k)))) {
      return findCat(['日用品', 'スーパー', '衣服']) || 'unassigned';
    }
    if (['マクドナルド', 'モスバーガー', '松屋', 'なか卯', '丸亀製麺', 'バーガーキング', 'すき家', 'しゃぶ葉', 'COCO壱', '嘉興飯店', 'スターバックス', 'ドトール', 'コメダ', 'はなまる', 'パスタ', 'らーめん', 'ラーメン', '食堂', '笑和', '月のうさぎ', '来来亭', 'あじへい', '讃岐や', 'や台ずし', 'トラットリア', 'ゼッテリア', 'フードコート', 'ほっかほっか亭'].some((k) => n.includes(normalize(k)))) {
      return findCat(['外食', '食費']) || 'unassigned';
    }
    return 'unassigned';
  };

  lines.forEach((line) => {
    const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
    if (cols.length >= 6 && /^\d{4}\/\d{2}\/\d{2}$/.test(cols[0])) {
      const date = cols[0].replace(/\//g, '-');
      const name = cols[1];
      // Use col[5] (今回請求額) so installment charges match actual monthly payment
      const amountRaw = (cols[5] || cols[2] || '').replace(/,/g, '');
      const amount = parseInt(amountRaw, 10);
      const memo = cols[6] || '';
      if (isNaN(amount) || amount <= 0) return;

      const batchKey = `${date}|${name}|${amount}`;
      if (seenInBatch.has(batchKey)) return;
      seenInBatch.add(batchKey);

      const nName = normalize(name);
      const isUtilityOrGas = ['東邦ガス', '東邦液化ガス', 'ジヨウゲスイドウ', '給油', 'ENEOS', '御浜SS'].some((k) =>
        nName.includes(normalize(k))
      );

      const matchedExisting = allExpenses.some((exp) => {
        if (exp.is_deleted || exp.type === 'income') return false;
        if (Number(exp.amount) !== amount) return false;
        const d1 = parseLocalDate(date).getTime();
        const d2 = parseLocalDate(exp.date).getTime();
        return Math.abs(d1 - d2) / 86400000 <= 3;
      });

      const isFixedOverlap = !isUtilityOrGas && isLikelyFixedSubscription(nName, amount);
      const isDuplicate = matchedExisting || isFixedOverlap;

      newItems.push({
        id: generateUUID(),
        date,
        name,
        amount,
        memo,
        cycleKey: getCycle(date).v1Key,
        isDuplicate,
        dupReason: matchedExisting ? '登録済' : isFixedOverlap ? '固定費/積立候補' : '',
        isUtilityOrGas,
        selected: !isDuplicate,
        categoryId: guessCategory(name)
      });
    }
  });

  return newItems;
};
