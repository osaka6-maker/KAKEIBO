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
    { label: '残業前のコンビニ', text: '現場が終わってこれから残業なので、コンビニでお菓子と飲み物を買ってもいいでしょうか？', price: 450 },
    { label: 'スーパーついで買い', text: 'スーパーでお菓子や少し高めの惣菜も買おうか迷っています。', price: 650 },
    { label: 'カフェ・飲料', text: '疲れたのでカフェラテと甘いものを買いたいです。', price: 420 },
    { label: '外食・弁当', text: '自炊が大変なので外食か弁当にしてもよいでしょうか？', price: 950 }
  ];

  let resultCardHTML = '';
  if (result) {
    const verdictStyles = {
      STOP: {
        border: 'border-red-200 bg-red-50/40',
        badge: 'bg-red-600 text-white',
        label: '見送り推奨'
      },
      CAUTION: {
        border: 'border-amber-200 bg-amber-50/40',
        badge: 'bg-amber-600 text-white',
        label: '要検討'
      },
      OK: {
        border: 'border-emerald-200 bg-emerald-50/40',
        badge: 'bg-[#0b6e4f] text-white',
        label: '購入可'
      }
    };
    const st = verdictStyles[result.verdict] || verdictStyles.CAUTION;
    const priceForAction = Number(result.estimatedPrice) || Number(estimatedPrice) || 400;

    resultCardHTML = `
      <article class="bg-white rounded-2xl p-5 border-2 ${st.border} shadow-sm space-y-4" aria-label="AI判定結果">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-bold px-3.5 py-1 rounded-full ${st.badge}">${st.label}</span>
          <span class="text-xs font-medium text-slate-500">${result.mode === 'gemini' ? 'Gemini AI 分析' : 'ローカル判定'}</span>
        </div>
        <h3 class="text-lg font-bold text-slate-900 leading-snug">${escapeHTML(result.headline)}</h3>
        <ul class="space-y-2.5 text-[15px] text-slate-700 leading-relaxed">
          ${(result.reasons || [])
            .map(
              (r) =>
                `<li class="flex items-start gap-2.5"><span class="w-1.5 h-1.5 rounded-full bg-slate-400 mt-2 shrink-0"></span><span>${escapeHTML(r)}</span></li>`
            )
            .join('')}
        </ul>
        ${
          result.alternative
            ? `<div class="bg-slate-50 rounded-xl p-3.5 text-sm text-slate-700 border border-slate-200 leading-relaxed">
                <div class="text-xs font-bold text-emerald-800 mb-1">代替案</div>
                ${escapeHTML(result.alternative)}
              </div>`
            : ''
        }
        <div class="grid grid-cols-1 gap-2.5 pt-1">
          <button type="button" id="ai-resist-btn" class="w-full bg-[#0b6e4f] hover:bg-[#07503a] text-white font-bold py-3.5 px-4 rounded-xl text-base shadow-sm flex items-center justify-center gap-2" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '購入見送り')}">
            <i data-lucide="shield-check" class="w-5 h-5"></i>
            <span>購入を見送る（+${formatCurrency(priceForAction)} 記録）</span>
          </button>
          <button type="button" id="ai-buy-anyway-btn" class="w-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-bold py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '小さな贅沢')}">
            <span>購入して支出に記録する</span>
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
          <div class="flex items-center justify-between py-3 border-b border-slate-100 last:border-0 gap-3">
            <div class="min-w-0">
              <div class="text-[15px] font-bold text-slate-900 truncate">${escapeHTML(r.itemName)}</div>
              <div class="text-xs text-slate-500 mt-0.5">${escapeHTML(r.date)}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="num text-[15px] font-bold text-emerald-700">+${formatCurrency(r.amount)}</span>
              <button type="button" class="del-resistance-btn text-slate-400 hover:text-red-600 p-1.5" data-id="${escapeHTML(r.id)}" aria-label="削除">
                <i data-lucide="x" class="w-4 h-4 pointer-events-none"></i>
              </button>
            </div>
          </div>`
          )
          .join('')
      : `<div class="text-sm text-slate-500 text-center py-4">今月の見送り記録はまだありません</div>`;

  return `
    <!-- Slim Context Header -->
    <section class="bg-slate-900 text-white rounded-2xl p-4 flex items-center justify-between gap-3">
      <div>
        <div class="text-xs text-slate-300">1日あたりの目安（残り${summary.daysInfo.daysLeft}日）</div>
        <div class="num text-xl font-bold text-white mt-0.5">${formatCurrency(summary.dailyAllowance)} <span class="text-xs font-normal text-slate-300">/ 日</span></div>
      </div>
      <div class="text-right">
        <div class="text-xs text-slate-300">今月の小さな贅沢</div>
        <div class="num text-base font-bold text-amber-300 mt-0.5">${summary.smallTreats.cycleCount}回 / ${formatCurrency(summary.smallTreats.cycleTotal)}</div>
      </div>
    </section>

    ${
      !gasConfigured
        ? `<div class="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3.5 text-sm leading-relaxed">
            GAS連携URLが未設定のためローカル判定で動作中です。設定タブでURLを登録すると商品写真認識とGemini詳細判定が有効になります。
          </div>`
        : ''
    }

    <!-- Consultation Input Card -->
    <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4" aria-label="購入相談入力">
      <div class="flex items-center justify-between">
        <h2 class="text-base font-bold text-slate-900">購入前チェック</h2>
        <label class="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
          <input type="checkbox" id="ai-tts-toggle" class="w-4 h-4 rounded text-emerald-700" ${ttsEnabled ? 'checked' : ''}>
          <span>音声で回答</span>
        </label>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <label class="cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-2xl py-4 px-3 flex flex-col items-center justify-center text-center transition-colors">
          <i data-lucide="camera" class="w-6 h-6 text-slate-700 mb-1.5"></i>
          <span class="text-sm font-bold text-slate-800">${imagePreviewUrl ? '写真を撮り直す' : '商品・値札を撮る'}</span>
          <input type="file" id="ai-camera-input" accept="image/*" capture="environment" class="hidden">
        </label>
        <button type="button" id="ai-voice-btn" class="${
          isRecording
            ? 'bg-red-600 text-white mic-recording border-red-600'
            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-200'
        } border rounded-2xl py-4 px-3 flex flex-col items-center justify-center text-center transition-colors">
          <i data-lucide="${isRecording ? 'mic-off' : 'mic'}" class="w-6 h-6 mb-1.5"></i>
          <span class="text-sm font-bold">${isRecording ? '聞き取り中・停止' : '音声で相談する'}</span>
        </button>
      </div>

      ${
        imagePreviewUrl
          ? `<div class="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
              <img src="${imagePreviewUrl}" alt="撮影した商品" class="w-full max-h-56 object-contain mx-auto">
              <button type="button" id="ai-clear-image-btn" class="absolute top-2 right-2 bg-slate-900/75 text-white p-2 rounded-full" aria-label="写真を削除">
                <i data-lucide="x" class="w-4 h-4 pointer-events-none"></i>
              </button>
            </div>`
          : ''
      }

      <div class="flex flex-wrap gap-2">
        ${presets
          .map(
            (p) =>
              `<button type="button" class="ai-preset-btn text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-lg transition-colors" data-text="${escapeHTML(p.text)}" data-price="${p.price}">${escapeHTML(p.label)}</button>`
          )
          .join('')}
      </div>

      <div class="space-y-3">
        <textarea id="ai-question-input" rows="2" placeholder="例：これから残業なのでコンビニでお菓子と飲み物を買おうか迷っています" class="w-full p-3.5 bg-slate-50 border border-slate-300 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-[#0b6e4f]">${escapeHTML(question)}</textarea>
        <div class="grid grid-cols-12 gap-2.5">
          <div class="col-span-5 relative">
            <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">¥</span>
            <input type="number" id="ai-price-input" inputmode="numeric" value="${escapeHTML(estimatedPrice)}" placeholder="金額(任意)" class="num w-full pl-8 pr-3 py-3 bg-slate-50 border border-slate-300 rounded-xl text-base font-bold focus:outline-none focus:ring-2 focus:ring-[#0b6e4f]">
          </div>
          <button type="button" id="ai-submit-btn" ${isLoading ? 'disabled' : ''} class="col-span-7 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl py-3 px-4 text-base flex items-center justify-center gap-2">
            <i data-lucide="${isLoading ? 'loader-2' : 'send'}" class="w-4 h-4 ${isLoading ? 'animate-spin' : ''}"></i>
            <span>${isLoading ? '判定中...' : 'AIに判定してもらう'}</span>
          </button>
        </div>
      </div>

      ${errorMsg ? `<div class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">${escapeHTML(errorMsg)}</div>` : ''}
    </section>

    ${resultCardHTML}

    <!-- Resistance Log -->
    <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm" aria-label="今月の見送り記録">
      <header class="flex items-center justify-between pb-2 border-b border-slate-100">
        <h3 class="text-base font-bold text-slate-900">今月見送った買い物</h3>
        <span class="num text-base font-bold text-emerald-700">計 ${formatCurrency(summary.savedResistedTotal)}</span>
      </header>
      <div>${recentResistancesHTML}</div>
    </section>
  `;
};
