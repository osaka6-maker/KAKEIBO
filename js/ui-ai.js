import { escapeHTML, formatCurrency } from './cycle.js';
import { renderMascotSVG } from './mascot.js';

const PHOTO_TAGS = [
  '残業前のコンビニ',
  'スーパーのついで買い',
  'カフェ・飲料',
  '自分へのご褒美',
  '外食・ランチ',
  '日用品・必要品'
];

export const renderAiTabHTML = ({ summary, aiState, gasConfigured }) => {
  const {
    question,
    photoTag,
    estimatedPrice,
    imagePreviewUrl,
    isRecording,
    isLoading,
    ttsEnabled,
    result,
    errorMsg
  } = aiState;

  // Dynamic mascot mood
  let mood = 'normal';
  let bubbleText = '買う前にちょっと僕に見せて。写真にタグをつけて送るか、声でそのまま金額と状況を話してね。';
  if (isLoading) {
    mood = 'thinking';
    bubbleText = 'うーん、今月の残り予算とカレンダーの予定を照らし合わせて考えているよ…';
  } else if (isRecording) {
    mood = 'thinking';
    bubbleText = 'うんうん、聞いているよ。商品名・金額・今の状況をそのまま話してね。';
  } else if (result) {
    mood = result.verdict === 'OK' ? 'happy' : 'strict';
    bubbleText = result.headline;
  }

  let resultCardHTML = '';
  if (result) {
    const verdictStyles = {
      STOP: {
        border: 'border-amber-300 bg-amber-50/40',
        badge: 'bg-red-600 text-white',
        label: 'やめておこう'
      },
      CAUTION: {
        border: 'border-amber-200 bg-amber-50/30',
        badge: 'bg-amber-600 text-white',
        label: 'ちょっと待って'
      },
      OK: {
        border: 'border-emerald-200 bg-emerald-50/40',
        badge: 'bg-[#0b6e4f] text-white',
        label: '今回なら大丈夫'
      }
    };
    const st = verdictStyles[result.verdict] || verdictStyles.CAUTION;
    const priceForAction = Number(result.estimatedPrice) || Number(estimatedPrice) || 400;

    resultCardHTML = `
      <article class="bg-white rounded-2xl p-5 border-2 ${st.border} shadow-sm space-y-4" aria-label="まるからの返事">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-bold px-3.5 py-1 rounded-full ${st.badge}">${st.label}</span>
          <span class="num text-xs font-bold text-slate-500">想定金額 ${formatCurrency(priceForAction)}</span>
        </div>
        <ul class="space-y-2.5 text-[15px] text-slate-800 leading-relaxed">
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
                <div class="text-xs font-bold text-emerald-800 mb-1">まるの提案</div>
                ${escapeHTML(result.alternative)}
              </div>`
            : ''
        }
        <div class="grid grid-cols-1 gap-2.5 pt-1">
          <button type="button" id="ai-resist-btn" class="w-full bg-[#0b6e4f] hover:bg-[#07503a] text-white font-bold py-3.5 px-4 rounded-xl text-base shadow-sm flex items-center justify-center gap-2" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '購入見送り')}">
            <i data-lucide="shield-check" class="w-5 h-5"></i>
            <span>今回はやめる（+${formatCurrency(priceForAction)} 記録）</span>
          </button>
          <button type="button" id="ai-buy-anyway-btn" class="w-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-bold py-3 px-4 rounded-xl text-sm flex items-center justify-center" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '小さな贅沢')}">
            やっぱり買う（支出として記録）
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
    <!-- Mascot "まる" Header Speech Card -->
    <section class="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm">
      <div class="flex items-center gap-4">
        ${renderMascotSVG(mood, 'w-20 h-20')}
        <div class="flex-1 min-w-0">
          <div class="flex items-center justify-between gap-2 mb-1">
            <span class="text-xs font-bold text-emerald-800">見守りキャラクター まる</span>
            <label class="flex items-center gap-1.5 text-xs font-medium text-slate-500 cursor-pointer">
              <input type="checkbox" id="ai-tts-toggle" class="w-4 h-4 rounded text-[#0b6e4f]" ${ttsEnabled ? 'checked' : ''}>
              <span>声で返事</span>
            </label>
          </div>
          <p class="text-[15px] font-bold text-slate-900 leading-relaxed">${escapeHTML(bubbleText)}</p>
        </div>
      </div>

      <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
        <span>今日の1日目安：<strong class="num text-slate-900 text-sm">${formatCurrency(summary.dailyAllowance)}</strong></span>
        <span>今月の小さな贅沢：<strong class="num text-slate-900 text-sm">${summary.smallTreats.cycleCount}回</strong></span>
      </div>
    </section>

    ${
      !gasConfigured
        ? `<div class="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3.5 text-sm leading-relaxed">
            設定タブにGASのURLを登録すると、まるが写真やカレンダーを読み取って返事をしてくれます。
          </div>`
        : ''
    }

    <!-- Primary Consultation Controls: Camera + Voice -->
    <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4" aria-label="まるへの相談入力">
      <div class="grid grid-cols-2 gap-3">
        <label class="cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-2xl py-4 px-3 flex flex-col items-center justify-center text-center transition-colors">
          <i data-lucide="camera" class="w-6 h-6 text-slate-700 mb-1.5"></i>
          <span class="text-sm font-bold text-slate-900">${imagePreviewUrl ? '写真を撮り直す' : '商品を撮って見せる'}</span>
          <span class="text-xs text-slate-500 mt-0.5">撮影後にタグを選択</span>
          <input type="file" id="ai-camera-input" accept="image/*" capture="environment" class="hidden">
        </label>
        <button type="button" id="ai-voice-btn" class="${
          isRecording
            ? 'bg-red-600 text-white mic-recording border-red-600'
            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border-emerald-200'
        } border rounded-2xl py-4 px-3 flex flex-col items-center justify-center text-center transition-colors">
          <i data-lucide="${isRecording ? 'mic-off' : 'mic'}" class="w-6 h-6 mb-1.5"></i>
          <span class="text-sm font-bold">${isRecording ? '話し終わったら停止' : '声でまるに話す'}</span>
          <span class="text-xs ${isRecording ? 'text-white/85' : 'text-emerald-800/80'} mt-0.5">金額も状況も口頭でOK</span>
        </button>
      </div>

      ${
        imagePreviewUrl
          ? `<div class="space-y-3">
              <div class="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                <img src="${imagePreviewUrl}" alt="撮影した商品" class="w-full max-h-56 object-contain mx-auto">
                <button type="button" id="ai-clear-image-btn" class="absolute top-2 right-2 bg-slate-900/75 text-white p-2 rounded-full" aria-label="写真を削除">
                  <i data-lucide="x" class="w-4 h-4 pointer-events-none"></i>
                </button>
              </div>
              <div>
                <div class="text-xs font-bold text-slate-700 mb-2">どんな状況の買い物？タグを選んでね</div>
                <div class="flex flex-wrap gap-2">
                  ${PHOTO_TAGS.map(
                    (tag) => `
                    <button type="button" class="ai-photo-tag-btn px-3.5 py-2 rounded-xl text-sm font-bold border transition-colors ${
                      photoTag === tag
                        ? 'bg-[#0b6e4f] text-white border-[#0b6e4f]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }" data-tag="${escapeHTML(tag)}">${escapeHTML(tag)}</button>`
                  ).join('')}
                </div>
              </div>
            </div>`
          : ''
      }

      <!-- Voice Transcript / Text Input -->
      <div class="space-y-3">
        <textarea id="ai-question-input" rows="2" placeholder="音声入力の内容がここに入ります（例：コンビニで450円のチョコとカフェラテ、これから残業だけど買っていい？）" class="w-full p-3.5 bg-slate-50 border border-slate-300 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-[#0b6e4f]">${escapeHTML(question)}</textarea>

        <div class="flex items-center gap-2.5">
          <div class="relative w-32 shrink-0">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">¥</span>
            <input type="number" id="ai-price-input" inputmode="numeric" value="${escapeHTML(estimatedPrice)}" placeholder="金額(任意)" class="num w-full pl-7 pr-2 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#0b6e4f]">
          </div>
          <button type="button" id="ai-submit-btn" ${isLoading ? 'disabled' : ''} class="flex-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl py-3.5 px-4 text-base flex items-center justify-center gap-2">
            <i data-lucide="${isLoading ? 'loader-2' : 'message-circle'}" class="w-5 h-5 ${isLoading ? 'animate-spin' : ''}"></i>
            <span>${isLoading ? 'まるが考え中...' : 'まるに聞いてみる'}</span>
          </button>
        </div>
      </div>

      ${errorMsg ? `<div class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3.5 leading-relaxed">${escapeHTML(errorMsg)}</div>` : ''}
    </section>

    ${resultCardHTML}

    <!-- Resistance Log -->
    <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm" aria-label="今月の見送り記録">
      <header class="flex items-center justify-between pb-2 border-b border-slate-100">
        <h3 class="text-base font-bold text-slate-900">今月まるのおかげで見送った分</h3>
        <span class="num text-base font-bold text-emerald-700">計 ${formatCurrency(summary.savedResistedTotal)}</span>
      </header>
      <div>${recentResistancesHTML}</div>
    </section>
  `;
};
