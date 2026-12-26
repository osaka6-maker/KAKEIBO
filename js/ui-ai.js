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
    imageBase64,
    isRecording,
    isLoading,
    ttsEnabled,
    result,
    errorMsg
  } = aiState;

  let mood = 'normal';
  let bubbleText = '買う前にちょっと見せて。写真ならタグを選ぶだけ、声なら話し終えて停止するだけですぐ返事するよ。';
  if (isLoading) {
    mood = 'thinking';
    bubbleText = 'うーん、残り予算とカレンダーの予定を見て考えているよ…';
  } else if (isRecording) {
    mood = 'thinking';
    bubbleText = '聞いているよ。商品名・金額・今の状況を話して、終わったらもう1回タップしてね。';
  } else if (result) {
    mood = result.verdict === 'OK' ? 'happy' : 'strict';
    bubbleText = result.headline;
  }

  let resultCardHTML = '';
  if (result) {
    const verdictStyles = {
      STOP: { border: 'border-amber-300 bg-amber-50/40', badge: 'bg-red-600 text-white', label: 'やめておこう' },
      CAUTION: { border: 'border-amber-200 bg-amber-50/30', badge: 'bg-amber-600 text-white', label: 'ちょっと待って' },
      OK: { border: 'border-emerald-200 bg-emerald-50/40', badge: 'bg-[#0b6e4f] text-white', label: '今回なら大丈夫' }
    };
    const st = verdictStyles[result.verdict] || verdictStyles.CAUTION;
    const priceForAction = Number(result.estimatedPrice) || Number(estimatedPrice) || 400;

    resultCardHTML = `
      <article class="bg-white rounded-2xl p-4 border-2 ${st.border} shadow-sm space-y-3" aria-label="もっちからの返事">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-bold px-3 py-1 rounded-full ${st.badge}">${st.label}</span>
          <span class="num text-xs font-bold text-slate-500">想定 ${formatCurrency(priceForAction)}</span>
        </div>
        <ul class="space-y-2 text-sm text-slate-800 leading-relaxed">
          ${(result.reasons || [])
            .map(
              (r) =>
                `<li class="flex items-start gap-2"><span class="w-1.5 h-1.5 rounded-full bg-slate-400 mt-2 shrink-0"></span><span>${escapeHTML(r)}</span></li>`
            )
            .join('')}
        </ul>
        ${
          result.alternative
            ? `<div class="bg-slate-50 rounded-xl p-3 text-sm text-slate-700 border border-slate-200">
                <span class="text-xs font-bold text-emerald-800 block mb-0.5">もっちの提案</span>
                ${escapeHTML(result.alternative)}
              </div>`
            : ''
        }
        <div class="grid grid-cols-2 gap-2 pt-1">
          <button type="button" id="ai-resist-btn" class="bg-[#0b6e4f] hover:bg-[#07503a] text-white font-bold py-3 px-3 rounded-xl text-sm shadow-sm" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '購入見送り')}">
            やめる (+${formatCurrency(priceForAction)})
          </button>
          <button type="button" id="ai-buy-anyway-btn" class="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-bold py-3 px-3 rounded-xl text-sm" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '小さな贅沢')}">
            やっぱり買う
          </button>
        </div>
      </article>
    `;
  }

  return `
    <!-- Compact Animated Mascot "もっち" Speech Card -->
    <section class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
      <div class="flex items-center gap-3.5">
        ${renderMascotSVG(mood, 'w-16 h-20')}
        <div class="flex-1 min-w-0">
          <div class="flex items-center justify-between gap-2 mb-1">
            <span class="text-xs font-bold text-emerald-800">見守り役 もっち</span>
            <label class="flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer">
              <input type="checkbox" id="ai-tts-toggle" class="w-4 h-4 rounded text-[#0b6e4f]" ${ttsEnabled ? 'checked' : ''}>
              <span>声で返事</span>
            </label>
          </div>
          <p class="text-sm font-bold text-slate-900 leading-snug">${escapeHTML(bubbleText)}</p>
        </div>
      </div>
      <div class="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
        <span>1日目安：<strong class="num text-slate-900 text-sm">${formatCurrency(summary.dailyAllowance)}</strong></span>
        <span>見送り累計：<strong class="num text-emerald-700 text-sm">${formatCurrency(summary.savedResistedTotal)}</strong></span>
      </div>
    </section>

    ${
      !gasConfigured
        ? `<div class="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 text-sm">
            設定画面にGASのURLを登録すると、もっちが写真やカレンダーを見て返事します。
          </div>`
        : ''
    }

    <!-- Camera + Voice Input Card -->
    <section class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3" aria-label="もっちへの相談入力">
      <div class="grid grid-cols-2 gap-2.5">
        <label class="cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-2xl py-3.5 px-3 flex flex-col items-center justify-center text-center ${isLoading ? 'opacity-50 pointer-events-none' : ''}">
          <i data-lucide="camera" class="w-6 h-6 text-slate-700 mb-1"></i>
          <span class="text-sm font-bold text-slate-900">${imagePreviewUrl ? '写真を撮り直す' : '写真を撮って見せる'}</span>
          <span class="text-xs text-slate-500">タグ選択で自動相談</span>
          <input type="file" id="ai-camera-input" accept="image/*" capture="environment" class="hidden" ${isLoading ? 'disabled' : ''}>
        </label>
        <button type="button" id="ai-voice-btn" ${isLoading ? 'disabled' : ''} class="${
          isRecording
            ? 'bg-red-600 text-white mic-recording border-red-600'
            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border-emerald-200'
        } disabled:opacity-50 border rounded-2xl py-3.5 px-3 flex flex-col items-center justify-center text-center">
          <i data-lucide="${isRecording ? 'square' : 'mic'}" class="w-6 h-6 mb-1"></i>
          <span class="text-sm font-bold">${isRecording ? '終了してもっちに聞く' : '声でもっちに話す'}</span>
          <span class="text-xs ${isRecording ? 'text-white/90' : 'text-emerald-800/80'}">${isRecording ? 'タップで録音を終了' : '終了すると自動相談'}</span>
        </button>
      </div>

      ${
        imagePreviewUrl
          ? `<div class="space-y-2.5">
              <div class="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                <img src="${imagePreviewUrl}" alt="撮影した商品" class="w-full max-h-40 object-contain mx-auto">
                <button type="button" id="ai-clear-image-btn" class="absolute top-2 right-2 bg-slate-900/75 text-white p-1.5 rounded-full" aria-label="写真を削除">
                  <i data-lucide="x" class="w-4 h-4 pointer-events-none"></i>
                </button>
              </div>
              <div>
                <div class="text-xs font-bold text-slate-700 mb-1.5">状況タグを選ぶと自動で相談します</div>
                <div class="flex flex-wrap gap-1.5">
                  ${PHOTO_TAGS.map(
                    (tag) => `
                    <button type="button" ${isLoading ? 'disabled' : ''} class="ai-photo-tag-btn px-3 py-2 rounded-xl text-xs font-bold border transition-colors disabled:opacity-50 ${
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

      ${
        isRecording || question
          ? `<div class="rounded-xl bg-slate-50 border ${isRecording ? 'border-red-300' : 'border-slate-200'} p-3">
              <div class="flex items-center justify-between gap-2 mb-1">
                <span class="text-xs font-bold ${isRecording ? 'text-red-600' : 'text-slate-500'}">${isRecording ? '聞き取り中…' : '話した内容'}</span>
                ${!isRecording && !isLoading ? `<button type="button" id="ai-clear-text-btn" class="text-xs text-slate-400 hover:text-slate-600">クリア</button>` : ''}
              </div>
              <p id="ai-transcript-text" class="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">${escapeHTML(question || 'そのまま話しかけてください…')}</p>
            </div>`
          : ''
      }

      ${
        isLoading
          ? `<div class="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-bold">
              <i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i>
              <span>もっちが予算と予定を確認中...</span>
            </div>`
          : ''
      }

      ${
        errorMsg
          ? `<div class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3 space-y-2 leading-relaxed">
              <div>${escapeHTML(errorMsg)}</div>
              ${
                question || imageBase64
                  ? `<button type="button" id="ai-retry-btn" class="text-xs font-bold text-red-800 bg-white border border-red-300 px-3 py-1.5 rounded-lg hover:bg-red-50">もう一度もっちに聞く</button>`
                  : ''
              }
            </div>`
          : ''
      }
    </section>

    ${resultCardHTML}
  `;
};
