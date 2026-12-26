/**
 * Redesigned minimalist animated mascot ("もっち")
 * Seamless squishy daifuku-mochi silhouette with low-set kawaii proportions,
 * glossy catchlight eyes, tiny tucked paws, and soft mochi-squish breathing animation.
 * Moods: 'normal' | 'thinking' | 'strict' | 'happy'
 */
export const renderMascotSVG = (mood = 'normal', sizeClass = 'w-16 h-16') => {
  const uid = `m_${mood}`;
  const theme = {
    normal: {
      top: '#ffffff',
      bottom: '#f5efe2',
      stroke: '#2b3440',
      cheek: '#f7a599',
      scarf: '#34a87e',
      scarfDark: '#0b6e4f',
      shadow: 'rgba(15,23,42,0.16)'
    },
    thinking: {
      top: '#ffffff',
      bottom: '#eef2f7',
      stroke: '#334155',
      cheek: '#f6ada1',
      scarf: '#64748b',
      scarfDark: '#475569',
      shadow: 'rgba(15,23,42,0.16)'
    },
    strict: {
      top: '#fffdf9',
      bottom: '#f8eadc',
      stroke: '#5b2416',
      cheek: '#f49788',
      scarf: '#e07a3f',
      scarfDark: '#b45309',
      shadow: 'rgba(91,36,22,0.20)'
    },
    happy: {
      top: '#ffffff',
      bottom: '#ebf7f1',
      stroke: '#144938',
      cheek: '#f79c8e',
      scarf: '#10b981',
      scarfDark: '#047857',
      shadow: 'rgba(11,110,79,0.18)'
    }
  }[mood] || {
    top: '#ffffff',
    bottom: '#f5efe2',
    stroke: '#2b3440',
    cheek: '#f7a599',
    scarf: '#34a87e',
    scarfDark: '#0b6e4f',
    shadow: 'rgba(15,23,42,0.16)'
  };

  let faceHTML = '';
  if (mood === 'strict') {
    faceHTML = `
      <g class="mascot-eyes">
        <path d="M34 50 L43 53.5" stroke="${theme.stroke}" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M66 50 L57 53.5" stroke="${theme.stroke}" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse cx="39" cy="58" rx="3.1" ry="3.4" fill="${theme.stroke}"/>
        <ellipse cx="61" cy="58" rx="3.1" ry="3.4" fill="${theme.stroke}"/>
        <circle cx="38" cy="56.7" r="1.1" fill="#ffffff"/>
        <circle cx="60" cy="56.7" r="1.1" fill="#ffffff"/>
      </g>
      <path d="M46.5 64.5 Q50 61.5 53.5 64.5" fill="none" stroke="${theme.stroke}" stroke-width="2.4" stroke-linecap="round"/>
    `;
  } else if (mood === 'thinking') {
    faceHTML = `
      <g class="mascot-eyes">
        <ellipse cx="40.5" cy="56" rx="3" ry="3.4" fill="${theme.stroke}"/>
        <ellipse cx="62.5" cy="56" rx="3" ry="3.4" fill="${theme.stroke}"/>
        <circle cx="41.2" cy="54.8" r="1.1" fill="#ffffff"/>
        <circle cx="63.2" cy="54.8" r="1.1" fill="#ffffff"/>
      </g>
      <circle cx="51" cy="64" r="2.2" fill="none" stroke="${theme.stroke}" stroke-width="2.2"/>
      <circle cx="80" cy="24" r="2.6" fill="#ffffff" opacity="0.85"/>
      <circle cx="88" cy="16" r="4" fill="#ffffff" opacity="0.65"/>
    `;
  } else if (mood === 'happy') {
    faceHTML = `
      <path d="M34 58 Q39 52 44 58" fill="none" stroke="${theme.stroke}" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M56 58 Q61 52 66 58" fill="none" stroke="${theme.stroke}" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M45 62.5 Q50 68.5 55 62.5" fill="none" stroke="${theme.stroke}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else {
    faceHTML = `
      <g class="mascot-eyes">
        <ellipse cx="39" cy="57.5" rx="3.2" ry="3.6" fill="${theme.stroke}"/>
        <ellipse cx="61" cy="57.5" rx="3.2" ry="3.6" fill="${theme.stroke}"/>
        <circle cx="38" cy="56.1" r="1.2" fill="#ffffff"/>
        <circle cx="60" cy="56.1" r="1.2" fill="#ffffff"/>
      </g>
      <path d="M45.5 63.5 Q47.8 66.2 50 63.8 Q52.2 66.2 54.5 63.5" fill="none" stroke="${theme.stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `;
  }

  return `
    <svg viewBox="0 0 100 108" class="${sizeClass} shrink-0" role="img" aria-label="もっち">
      <defs>
        <linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${theme.top}"/>
          <stop offset="100%" stop-color="${theme.bottom}"/>
        </linearGradient>
      </defs>
      <!-- Soft contact shadow -->
      <ellipse cx="50" cy="100" rx="28" ry="5" fill="${theme.shadow}"/>
      <g class="mascot-body">
        <!-- Tiny stubby mochi feet peeking underneath -->
        <ellipse cx="37" cy="95.5" rx="6.5" ry="4" fill="${theme.bottom}" stroke="${theme.stroke}" stroke-width="2.5"/>
        <ellipse cx="63" cy="95.5" rx="6.5" ry="4" fill="${theme.bottom}" stroke="${theme.stroke}" stroke-width="2.5"/>

        <!-- Seamless plump squishy mochi-cat/daifuku body with soft integrated ears -->
        <path d="M26 42
                 C24 27, 30 22, 37 29
                 C42 26.5, 58 26.5, 63 29
                 C70 22, 76 27, 74 42
                 C82 52, 85 69, 81 82
                 C77 93, 66 96, 50 96
                 C34 96, 23 93, 19 82
                 C15 69, 18 52, 26 42 Z"
              fill="url(#${uid})" stroke="${theme.stroke}" stroke-width="2.7" stroke-linejoin="round"/>

        <!-- Subtle glossy mochi forehead highlight -->
        <path d="M35 37 Q44 33 54 35" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" opacity="0.85"/>

        <!-- Soft blush cheeks -->
        <ellipse cx="30" cy="63" rx="4.8" ry="2.7" fill="${theme.cheek}" opacity="0.65"/>
        <ellipse cx="70" cy="63" rx="4.8" ry="2.7" fill="${theme.cheek}" opacity="0.65"/>

        <!-- Minimal cozy scarf/ribbon accent -->
        <path d="M30 76 Q50 82 70 76" fill="none" stroke="${theme.scarf}" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M56 79 L60 87" stroke="${theme.scarfDark}" stroke-width="4" stroke-linecap="round"/>

        <!-- Cute tiny tucked paws resting on belly -->
        <path class="mascot-paw-left" d="M27 72 C32 71, 35 76, 31 79 C27 81, 23 78, 24 74" fill="${theme.top}" stroke="${theme.stroke}" stroke-width="2.3" stroke-linecap="round"/>
        <path class="mascot-paw-right" d="M73 72 C68 71, 65 76, 69 79 C73 81, 77 78, 76 74" fill="${theme.top}" stroke="${theme.stroke}" stroke-width="2.3" stroke-linecap="round"/>

        <!-- Kawaii low-set expressive face -->
        ${faceHTML}
      </g>
    </svg>
  `;
};
