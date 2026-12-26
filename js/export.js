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

/**
 * Export a clean Markdown (.md) monthly review report for AI reflection / Obsidian backup
 */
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
    '## サマリー（あと使えるお金）',
    `- **実質あと使える枠**: ${formatCurrency(trueRemaining)}（残り${daysInfo.daysLeft}日 / 1日あたり ${formatCurrency(dailyAllowance)}）`,
    `- 基準予算（収入込み）: ${formatCurrency(effectiveBudget)}`,
    `- 変動費実績: ${formatCurrency(variableExpense)}`,
    `- 固定費実績: ${formatCurrency(fixedExpense)}`,
    `- 収入合計: ${formatCurrency(totalIncome)}`,
    `- 過去月平均（変動費）: ${historical.avgMonthlyVariable > 0 ? formatCurrency(historical.avgMonthlyVariable) : '集計中'}（目標: -¥10,000）`,
    '',
    '## 小さな贅沢 & 我慢できた記録',
    `- 今月の小さな贅沢: ${smallTreats.cycleCount}回 / ${formatCurrency(smallTreats.cycleTotal)}`,
    `- 衝動買い撃退（我慢できた！）: ${formatCurrency(savedResistedTotal)}`,
    '',
    '## 毎月あるが日付未定の確保枠',
    '| 項目 | 月予算 | 実績 | 残り引当 | 状態 |',
    '| --- | ---: | ---: | ---: | --- |',
    ...reserves.items.map(
      (r) =>
        `| ${r.name} | ${formatCurrency(r.budget)} | ${formatCurrency(r.actualSpent)} | ${formatCurrency(r.remainingReserve)} | ${r.isCompleted ? '済' : '確保中'} |`
    ),
    '',
    '## カレンダー予定出費（期間内）',
    ...(calendar.inCycleEvents.length
      ? [
          '| 日付 | 予定 | 見込み金額 | 対象 |',
          '| --- | --- | ---: | --- |',
          ...calendar.inCycleEvents.map(
            (ev) => `| ${ev.date} | ${ev.title} | ${formatCurrency(ev.estimatedAmount)} | ${ev.included ? '控除中' : '除外'} |`
          )
        ]
      : ['- 予定出費なし']),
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
 * Parse Vpass Shift_JIS CSV (backwards compatible with v1)
 */
export const parseVpassCsvText = (csvText, appData, allExpenses) => {
  const lines = csvText.split(/\r?\n/);
  const newItems = [];

  const guessCategory = (name) => {
    const n = name || '';
    const findCat = (kw) => appData.categories.find((c) => c.type === 'variable' && c.name.includes(kw));
    if (n.includes('ガス') || n.includes('でんき') || n.includes('電気') || n.includes('水道') || n.includes('関西電力'))
      return findCat('光熱')?.id || 'unassigned';
    if (n.includes('ＥＴＣ') || n.includes('ETC') || n.includes('ＰＡＳＭＯ') || n.includes('Ｓｕｉｃａ'))
      return findCat('交通')?.id || findCat('車')?.id || 'unassigned';
    if (n.includes('セブン') || n.includes('ローソン') || n.includes('ファミマ') || n.includes('コンビニ'))
      return findCat('コンビニ')?.id || findCat('食費')?.id || 'unassigned';
    if (n.includes('オークワ') || n.includes('イオン') || n.includes('スーパー') || n.includes('ウエルシア') || n.includes('薬局'))
      return findCat('スーパー')?.id || findCat('日用品')?.id || findCat('食費')?.id || 'unassigned';
    if (n.includes('マクドナルド') || n.includes('すき家') || n.includes('カフェ') || n.includes('スタバ'))
      return findCat('外食')?.id || findCat('食費')?.id || 'unassigned';
    if (n.includes('給油') || n.includes('エネオス') || n.includes('ＥＮＥＯＳ') || n.includes('出光'))
      return findCat('車')?.id || 'unassigned';
    return 'unassigned';
  };

  lines.forEach((line) => {
    const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
    if (cols.length >= 6 && /^\d{4}\/\d{2}\/\d{2}$/.test(cols[0])) {
      const date = cols[0].replace(/\//g, '-');
      const name = cols[1];
      const amount = parseInt((cols[2] || '').replace(/,/g, ''), 10);
      const memo = cols[6] || '';
      if (!isNaN(amount) && amount > 0) {
        const isDuplicate =
          allExpenses.some((exp) => {
            if (exp.is_deleted) return false;
            if (Number(exp.amount) !== amount) return false;
            const d1 = parseLocalDate(date).getTime();
            const d2 = parseLocalDate(exp.date).getTime();
            return Math.abs(d1 - d2) / 86400000 <= 3;
          }) || newItems.some((item) => item.amount === amount && item.name === name && item.date === date);

        newItems.push({
          id: generateUUID(),
          date,
          name,
          amount,
          memo,
          cycleKey: getCycle(date).v1Key,
          isDuplicate,
          selected: !isDuplicate,
          categoryId: guessCategory(name)
        });
      }
    }
  });

  return newItems;
};
