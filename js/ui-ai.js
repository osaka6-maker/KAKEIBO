import { escapeHTML, formatCurrency } from './cycle.js';

export const renderAiTabHTML = ({ summary, aiState, gasConfigured }) => {
  const {
    question,
    estimatedPrice,
    imagePreviewUrl,
    isRecording,
    isLoading,
    ttsEnabled,
    result,
    errorMsg
  } = aiState;

  const presets = [
    { label: '🏪 残業のお供コンビニ', text: '現場終わってこれから残業なので、コンビニでお菓子と飲み物買ってもいいかな？', price: 450 },
    { label: '🛒 スーパーついで買い', text: 'スーパーでお菓子とちょっといい惣菜もカゴに入れそうなんだけど買っていい？', price: 650 },
    { label: '☕ コンビニコーヒー', text: '疲れたからコンビニでカフェラテと甘いもの買いたい', price: 380 },
    { label: '🍱 外食・弁当', text: '作るのだるいし外食かコンビニ弁当にしていいかな？', price: 950 }
  ];

  let resultCardHTML = '';
  if (result) {
    const verdictStyles = {
      STOP: {
        bg: 'bg-rose-50 border-rose-200',
        badge: 'bg-rose-600 text-white',
        label: '🔴 やめとけ（撤退推奨）'
      },
      CAUTION: {
        bg: 'bg-amber-50 border-amber-200',
        badge: 'bg-amber-500 text-white',
        label: '🟡 よく考えて（黄色信号）'
      },
      OK: {
        bg: 'bg-emerald-50 border-emerald-200',
        badge: 'bg-emerald-600 text-white',
        label: '🟢 今回だけはOK'
      }
    };
    const st = verdictStyles[result.verdict] || verdictStyles.CAUTION;
    const priceForAction = Number(result.estimatedPrice) || Number(estimatedPrice) || 400;

    resultCardHTML = `
      <article class="rounded-2xl p-4 border-2 ${st.bg} shadow-sm space-y-3" aria-label="AI判定結果">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-extrabold px-3 py-1 rounded-full ${st.badge}">${st.label}</span>
          <span class="text-[10px] font-bold text-gray-500">${result.mode === 'gemini' ? 'Gemini AI判定' : 'ローカル辛口判定'}</span>
        </div>
        <h3 class="text-base font-black text-gray-900 leading-snug">${escapeHTML(result.headline)}</h3>
        <ul class="space-y-1.5 text-xs text-gray-700 leading-relaxed">
          ${(result.reasons || [])
            .map(
              (r) =>
                `<li class="flex items-start gap-1.5"><span class="text-rose-500 font-bold mt-0.5">▸</span><span>${escapeHTML(r)}</span></li>`
            )
            .join('')}
        </ul>
        ${
          result.alternative
            ? `<div class="bg-white/80 rounded-xl p-2.5 text-xs text-slate-700 border border-white">
                <strong class="text-emerald-700">💡 代わりに：</strong>${escapeHTML(result.alternative)}
              </div>`
            : ''
        }
        <div class="grid grid-cols-2 gap-2 pt-1">
          <button type="button" id="ai-resist-btn" class="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-3 px-3 rounded-xl text-xs shadow-sm flex items-center justify-center gap-1" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '衝動買い')}">
            <i data-lucide="shield-check" class="w-4 h-4"></i>
            やめた！（+${formatCurrency(priceForAction)}）
          </button>
          <button type="button" id="ai-buy-anyway-btn" class="bg-white hover:bg-gray-100 text-gray-600 border border-gray-300 font-bold py-3 px-3 rounded-xl text-xs flex items-center justify-center gap-1" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '小さな贅沢')}">
            <i data-lucide="shopping-bag" class="w-4 h-4"></i>
            やっぱり買う
          </button>
        </div>
      </article>
    `;
  }

  const recentResistancesHTML =
    summary.cycleResistances.length > 0
      ? summary.cycleResistances
          .slice()
          .sort((a, b) => String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date)))
          .slice(0, 6)
          .map(
            (r) => `
          <div class="flex items-center justify-between py-2 border-b border-gray-100 last:border-0 text-xs">
            <div class="min-w-0 pr-2">
              <div class="font-bold text-gray-800 truncate">${escapeHTML(r.itemName)}</div>
              <div class="text-[10px] text-gray-400">${escapeHTML(r.date)}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="font-extrabold text-emerald-600">+${formatCurrency(r.amount)} 撃退</span>
              <button type="button" class="del-resistance-btn text-gray-300 hover:text-red-500" data-id="${escapeHTML(r.id)}" aria-label="削除">
                <i data-lucide="x" class="w-3.5 h-3.5 pointer-events-none"></i>
              </button>
            </div>
          </div>`
          )
          .join('')
      : `<div class="text-xs text-gray-400 text-center py-3">まだ今月の撃退記録はありません。コンビニで買う前に試してみよう！</div>`;

  return `
    <!-- Live Budget Mini-Strip -->
    <section class="bg-slate-900 text-white rounded-2xl p-3.5 flex items-center justify-between gap-2 shadow-sm">
      <div>
        <div class="text-[10px] text-slate-300">現在の1日上限（残り${summary.daysInfo.daysLeft}日）</div>
        <div class="text-lg font-black text-emerald-300">${formatCurrency(summary.dailyAllowance)} <span class="text-xs font-normal text-slate-300">/ 日</span></div>
      </div>
      <div class="text-right">
        <div class="text-[10px] text-slate-300">今月の小さな贅沢</div>
        <div class="text-sm font-extrabold text-rose-300">${summary.smallTreats.cycleCount}回 / ${formatCurrency(summary.smallTreats.cycleTotal)}</div>
      </div>
    </section>

    ${
      !gasConfigured
        ? `<div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3 text-[11px] leading-relaxed">
            <strong>ローカル辛口モードで動作中：</strong>設定タブにGAS WebアプリURLを登録すると、商品写真の認識＋Googleカレンダー連動のGemini AIが有効になります。
          </div>`
        : ''
    }

    <!-- Camera + Voice Input Card -->
    <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-3" aria-label="購入相談入力">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-extrabold text-gray-800 flex items-center gap-1.5">
          <i data-lucide="bot" class="w-4 h-4 text-emerald-600"></i>これ買ってもいいかな？AI
        </h2>
        <label class="flex items-center gap-1.5 text-[11px] font-bold text-gray-500 cursor-pointer">
          <input type="checkbox" id="ai-tts-toggle" class="rounded text-emerald-600" ${ttsEnabled ? 'checked' : ''}>
          音声読み上げ
        </label>
      </div>

      <!-- Camera & Voice Big Action Buttons -->
      <div class="grid grid-cols-2 gap-2.5">
        <label class="cursor-pointer bg-slate-100 hover:bg-slate-200 border-2 border-dashed border-slate-300 rounded-2xl p-3 flex flex-col items-center justify-center text-center transition-colors">
          <i data-lucide="camera" class="w-6 h-6 text-slate-700 mb-1"></i>
          <span class="text-xs font-bold text-slate-800">${imagePreviewUrl ? '写真を撮り直す' : '商品・値札を撮る'}</span>
          <input type="file" id="ai-camera-input" accept="image/*" capture="environment" class="hidden">
        </label>
        <button type="button" id="ai-voice-btn" class="${
          isRecording
            ? 'bg-rose-600 text-white mic-recording border-rose-600'
            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
        } border-2 rounded-2xl p-3 flex flex-col items-center justify-center text-center transition-colors">
          <i data-lucide="${isRecording ? 'mic-off' : 'mic'}" class="w-6 h-6 mb-1"></i>
          <span class="text-xs font-bold">${isRecording ? '聞いています...停止' : '声で相談する'}</span>
        </button>
      </div>

      ${
        imagePreviewUrl
          ? `<div class="relative rounded-xl overflow-hidden border border-gray-200 bg-black/5">
              <img src="${imagePreviewUrl}" alt="撮影した商品" class="w-full max-h-48 object-contain mx-auto">
              <button type="button" id="ai-clear-image-btn" class="absolute top-2 right-2 bg-black/60 text-white p-1.5 rounded-full">
                <i data-lucide="x" class="w-4 h-4 pointer-events-none"></i>
              </button>
            </div>`
          : ''
      }

      <!-- Quick Scenario Chips -->
      <div class="flex flex-wrap gap-1.5">
        ${presets
          .map(
            (p) =>
              `<button type="button" class="ai-preset-btn text-[11px] font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 px-2.5 py-1.5 rounded-full transition-colors" data-text="${escapeHTML(p.text)}" data-price="${p.price}">${escapeHTML(p.label)}</button>`
          )
          .join('')}
      </div>

      <!-- Text & Optional Price -->
      <div class="space-y-2">
        <textarea id="ai-question-input" rows="2" placeholder="例：現場終わってこれから残業。コンビニでお菓子とカフェラテ買っていい？" class="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500">${escapeHTML(question)}</textarea>
        <div class="flex gap-2">
          <div class="relative w-36 shrink-0">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-sm">¥</span>
            <input type="number" id="ai-price-input" inputmode="numeric" value="${escapeHTML(estimatedPrice)}" placeholder="金額(任意)" class="w-full pl-7 pr-2 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500">
          </div>
          <button type="button" id="ai-submit-btn" ${isLoading ? 'disabled' : ''} class="flex-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-extrabold rounded-xl py-2.5 px-4 text-sm shadow-sm flex items-center justify-center gap-1.5">
            <i data-lucide="${isLoading ? 'loader-2' : 'sparkles'}" class="w-4 h-4 ${isLoading ? 'animate-spin' : 'text-amber-400'}"></i>
            ${isLoading ? '辛口査定中...' : 'AIに判定してもらう'}
          </button>
        </div>
      </div>

      ${errorMsg ? `<div class="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5">${escapeHTML(errorMsg)}</div>` : ''}
    </section>

    ${resultCardHTML}

    <!-- Resistance Log ("我慢できた！" History) -->
    <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100" aria-label="今月我慢できた記録">
      <header class="flex items-center justify-between mb-2">
        <h3 class="text-xs font-extrabold text-gray-800 flex items-center gap-1.5">
          <i data-lucide="trophy" class="w-4 h-4 text-emerald-500"></i>今月撃退した小さな贅沢
        </h3>
        <span class="text-xs font-black text-emerald-600">計 ${formatCurrency(summary.savedResistedTotal)}</span>
      </header>
      <div>${recentResistancesHTML}</div>
    </section>
  `;
};
