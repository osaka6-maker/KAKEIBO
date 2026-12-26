import { getGasWebAppUrl } from './config.js';
import { getIdToken } from './firebase.js';
import { formatCurrency } from './cycle.js';

/**
 * Resize and compress a captured camera photo so it uploads fast on mobile networks
 */
export const compressImageFile = (file, maxDimension = 800, quality = 0.72) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('画像の読み込みに失敗しました'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('画像の解析に失敗しました'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.split(',')[1];
        resolve({ dataUrl, base64, mimeType: 'image/jpeg' });
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
};

/**
 * Continuous voice recognition that never cuts off mid-sentence on Android/Desktop Chrome.
 * Automatically restarts browser speech segments until the user explicitly calls controller.stop().
 */
export const startVoiceRecognition = ({ onInterim, onFinished, onError }) => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    onError?.('このブラウザは音声入力に未対応です（PixelのChromeをご利用ください）');
    return null;
  }

  let committedText = '';
  let segmentFinal = '';
  let segmentInterim = '';
  let manualStop = false;
  let fatalError = false;
  let activeRec = null;
  let restartTimer = null;
  let finishSent = false;

  const getFullText = () => {
    const seg = (segmentFinal + segmentInterim).trim();
    if (committedText && seg) return `${committedText} ${seg}`;
    return (committedText || seg).trim();
  };

  const emitFinish = () => {
    if (finishSent) return;
    finishSent = true;
    if (restartTimer) clearTimeout(restartTimer);
    onFinished?.(getFullText(), fatalError);
  };

  const launchSegment = () => {
    if (manualStop || fatalError) {
      emitFinish();
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = 'ja-JP';
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 1;
    activeRec = rec;
    segmentFinal = '';
    segmentInterim = '';

    rec.onresult = (event) => {
      let finals = '';
      let interims = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const t = (res[0]?.transcript || '').trim();
        if (!t) continue;
        if (res.isFinal) {
          finals = finals ? `${finals} ${t}` : t;
        } else {
          interims = interims ? `${interims} ${t}` : t;
        }
      }
      segmentFinal = finals;
      segmentInterim = interims;
      onInterim?.(getFullText());
    };

    rec.onerror = (event) => {
      // Transient silence/abort before manual stop -> allow seamless restart
      if (!manualStop && (event.error === 'no-speech' || event.error === 'aborted')) {
        return;
      }
      fatalError = true;
      manualStop = true;
      onError?.(
        event.error === 'not-allowed'
          ? 'マイクの使用を許可してください'
          : `音声認識エラー: ${event.error}`
      );
    };

    rec.onend = () => {
      const seg = (segmentFinal || segmentInterim).trim();
      if (seg) {
        committedText = committedText ? `${committedText} ${seg}` : seg;
      }
      segmentFinal = '';
      segmentInterim = '';

      if (manualStop || fatalError) {
        emitFinish();
        return;
      }

      // User has NOT tapped stop yet -> seamlessly keep listening!
      restartTimer = setTimeout(() => {
        if (!manualStop && !fatalError) {
          try {
            launchSegment();
          } catch {
            emitFinish();
          }
        }
      }, 90);
    };

    try {
      rec.start();
    } catch {
      fatalError = true;
      onError?.('音声認識を開始できませんでした。もう一度お試しください。');
    }
  };

  launchSegment();

  return {
    stop() {
      manualStop = true;
      if (restartTimer) clearTimeout(restartTimer);
      try {
        activeRec?.stop();
      } catch {
        // Ignore if already ended
      }
      // Guarantee finish callback even if browser does not fire onend promptly
      setTimeout(() => emitFinish(), 450);
    },
    abort() {
      manualStop = true;
      fatalError = true;
      if (restartTimer) clearTimeout(restartTimer);
      try {
        activeRec?.abort();
      } catch {
        // Ignore
      }
    }
  };
};

export const speakJapanese = (text) => {
  if (!('speechSynthesis' in window) || !text) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ja-JP';
    utter.rate = 1.08;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore TTS errors
  }
};

export const buildAiContext = (summary) => {
  const upcomingEvents = (summary.calendar.activeEvents || []).slice(0, 8).map((ev) => ({
    date: ev.date,
    title: ev.title,
    estimatedAmount: ev.estimatedAmount,
    included: ev.included
  }));

  const unspentReserves = (summary.reserves.items || [])
    .filter((r) => !r.isCompleted && r.remainingReserve > 0)
    .map((r) => ({ name: r.name, remaining: r.remainingReserve }));

  return {
    cycleLabel: summary.cycle.label,
    daysLeft: summary.daysInfo.daysLeft,
    trueRemaining: summary.trueRemaining,
    dailyAllowance: summary.dailyAllowance,
    variableExpense: summary.variableExpense,
    historicalAvgMonthly: summary.historical.avgMonthlyVariable,
    targetMonthlyBudget: summary.goalBaseBudget,
    reservesRemainingTotal: summary.reserves.totalRemaining,
    unspentReserves,
    calendarUpcomingTotal: summary.calendar.inCycleTotal,
    upcomingEvents,
    smallTreatsCycleCount: summary.smallTreats.cycleCount,
    smallTreatsCycleTotal: summary.smallTreats.cycleTotal,
    smallTreatsLast7DaysCount: summary.smallTreats.last7DaysCount,
    smallTreatsLast7DaysTotal: summary.smallTreats.last7DaysTotal,
    smallTreatsProjectedMonthly: summary.smallTreats.projectedMonthlyTotal,
    savedResistedTotal: summary.savedResistedTotal,
    // Base-salary & Credit card shield context
    baseSalaryNet: summary.defense.baseSalaryNet,
    zeroOvertimeHardCeiling: summary.defense.zeroOvertimeHardCeiling,
    cardSpentTotal: summary.defense.cardSpentTotal,
    usagePctOfBaseSalaryCeiling: summary.defense.usagePctOfHardCeiling,
    shieldStatus: summary.defense.shieldStatus
  };
};

const buildLocalCriticalFallback = ({ question, estimatedPrice, context }) => {
  const price = Number(estimatedPrice) || 450;
  const afterDaily =
    context.daysLeft > 0 ? Math.floor((context.trueRemaining - price) / context.daysLeft) : context.trueRemaining - price;

  const reasons = [];
  let verdict = 'CAUTION';

  if (context.trueRemaining - price < 0 || afterDaily < 900 || context.shieldStatus === 'danger') {
    verdict = 'STOP';
  } else if (context.smallTreatsLast7DaysCount >= 2 || price >= context.dailyAllowance * 0.45) {
    verdict = 'STOP';
  } else if (price <= 200 && context.dailyAllowance >= 1500 && context.smallTreatsLast7DaysCount === 0) {
    verdict = 'OK';
  }

  reasons.push(
    `今日の1日上限は ${formatCurrency(context.dailyAllowance)}。これを買うと残り${context.daysLeft}日の上限が ${formatCurrency(afterDaily)}/日 まで削られます。`
  );

  if (context.zeroOvertimeHardCeiling > 0 && context.usagePctOfBaseSalaryCeiling >= 70) {
    reasons.push(
      `すでに基本給（残業ゼロ）防衛ラインの ${context.usagePctOfBaseSalaryCeiling}% を消化中（VISA累計 ${formatCurrency(context.cardSpentTotal)}）。「来月の残業代で払えるだろう」の見込み買いは禁物です！`
    );
  }

  if (context.upcomingEvents.length > 0) {
    const nextEv = context.upcomingEvents[0];
    reasons.push(
      `${nextEv.date}に「${nextEv.title}」（見込み ${formatCurrency(nextEv.estimatedAmount)}）が控えています。予定出費の前に細かい出費を積むと月1万円削減が遠のきます。`
    );
  }

  if (context.unspentReserves.length > 0) {
    const names = context.unspentReserves.map((r) => r.name).join('・');
    reasons.push(
      `まだ今月の確保枠（${names}：計${formatCurrency(context.reservesRemainingTotal)}）が未消化です。見かけの残高より実際は余裕がありません。`
    );
  }

  if (context.smallTreatsCycleCount > 0) {
    reasons.push(
      `今月すでに小さな贅沢が${context.smallTreatsCycleCount}回（計${formatCurrency(context.smallTreatsCycleTotal)}、月換算${formatCurrency(context.smallTreatsProjectedMonthly)}ペース）。「現場終わり＋残業のお供」が一番お金が溶けるパターンです。`
    );
  }

  const headline =
    verdict === 'STOP'
      ? 'ちょっと待って。その「小さなご褒美」、今は見送るべきです。'
      : verdict === 'CAUTION'
        ? '本当に必要？ 基本給生活＆1万円削減ルールだと黄色信号です。'
        : '予算内ではありますが、ついで買いだけは絶対にNGです。';

  const alternative =
    '代わりに家の飲み物やストックで済ませて「やめた！」を押せば、そのまま1万円削減ゲージに加算されます。';

  return {
    mode: 'local_fallback',
    verdict,
    estimatedPrice: price,
    itemName: question ? question.slice(0, 28) : 'コンビニ・スーパーの商品',
    headline,
    reasons,
    alternative,
    spokenSummary: `${headline} ${reasons[0]}`
  };
};

const postToGas = async (appData, payload) => {
  const gasUrl = getGasWebAppUrl(appData);
  if (!gasUrl) throw new Error('設定タブでGAS WebアプリURLを登録してください');
  const idToken = await getIdToken();
  const response = await fetch(gasUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, idToken })
  });
  if (!response.ok) throw new Error(`サーバー通信エラー (${response.status})`);
  const result = await response.json();
  if (result.status !== 'success') throw new Error(result.message || '処理に失敗しました');
  return result;
};

export const askAiGatekeeper = async ({
  appData,
  summary,
  question,
  photoTag,
  estimatedPrice,
  imageBase64,
  imageMimeType
}) => {
  const context = buildAiContext(summary);
  // Include active Bonus Allocation Plan so Mocchi knows the user's guilt-free reward cap & savings plan!
  const bPlan = appData?.v2Settings?.bonusPlan;
  if (bPlan && Array.isArray(bPlan.items) && bPlan.items.length > 0) {
    context.bonusPlan = {
      totalAmount: bPlan.totalAmount,
      items: bPlan.items.map((it) => ({ name: it.name, amount: it.amount, done: Boolean(it.done) }))
    };
  }
  if (!getGasWebAppUrl(appData)) {
    return buildLocalCriticalFallback({
      question: photoTag ? `[${photoTag}] ${question}` : question,
      estimatedPrice,
      context
    });
  }

  const result = await postToGas(appData, {
    action: 'ai_judge',
    question: question || (photoTag ? `${photoTag}で買おうか迷っています` : 'これ買ってもいいかな？'),
    photoTag: photoTag || '',
    estimatedPrice: estimatedPrice ? Number(estimatedPrice) : null,
    imageBase64: imageBase64 || null,
    imageMimeType: imageMimeType || null,
    context
  });
  return { mode: 'gemini', ...result.judgment };
};

export const triggerGasSync = async (appData, syncType = 'all') => {
  return postToGas(appData, { action: 'sync', syncType });
};

// --- Todoist Integration via Secure GAS Proxy ---
export const todoistAddTask = async (appData, { content, dueString = '' }) => {
  return postToGas(appData, { action: 'todoist_add', content, dueString });
};

export const todoistCloseTask = async (appData, todoistId) => {
  return postToGas(appData, { action: 'todoist_close', todoistId });
};

export const todoistPullTasks = async (appData) => {
  return postToGas(appData, { action: 'todoist_pull' });
};

export const askMocchiBonusPlan = async ({ appData, summary, furusato, bonusAmount, wishes = '' }) => {
  const context = buildAiContext(summary);
  const shoppingList = (appData.todoList || []).map((t) => t.text).filter(Boolean).slice(0, 12);
  const result = await postToGas(appData, {
    action: 'bonus_plan',
    bonusAmount: Number(bonusAmount) || 0,
    wishes: String(wishes || '').trim(),
    furusatoRemaining: Number(furusato?.remainingSafeLimit) || 0,
    shoppingList,
    context
  });
  return result.plan;
};
