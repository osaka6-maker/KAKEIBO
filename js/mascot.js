/**
 * Floating animated mascot ("もっち")
 * Plump daifuku-mochi spirit floating gently in mid-air with dynamic synced shadow,
 * alternating paw wiggles, fluttering scarf tail, blinking eyes, and subtle floating motes.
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
      mote: '#a7f3d0',
      shadow: 'rgba(15,23,42,0.18)'
    },
    thinking: {
      top: '#ffffff',
      bottom: '#eef2f7',
      stroke: '#334155',
      cheek: '#f6ada1',
      scarf: '#64748b',
      scarfDark: '#475569',
      mote: '#e2e8f0',
      shadow: 'rgba(15,23,42,0.18)'
    },
    strict: {
      top: '#fffdf9',
      bottom: '#f8eadc',
      stroke: '#5b2416',
      cheek: '#f49788',
      scarf: '#e07a3f',
      scarfDark: '#b45309',
      mote: '#fde68a',
      shadow: 'rgba(91,36,22,0.22)'
    },
    happy: {
      top: '#ffffff',
      bottom: '#ebf7f1',
      stroke: '#144938',
      cheek: '#f79c8e',
      scarf: '#10b981',
      scarfDark: '#047857',
      mote: '#6ee7b7',
      shadow: 'rgba(11,110,79,0.20)'
    }
  }[mood] || {
    top: '#ffffff',
    bottom: '#f5efe2',
    stroke: '#2b3440',
    cheek: '#f7a599',
    scarf: '#34a87e',
    scarfDark: '#0b6e4f',
    mote: '#a7f3d0',
    shadow: 'rgba(15,23,42,0.18)'
  };

  let faceHTML = '';
  if (mood === 'strict') {
    faceHTML = `
      <g class="mascot-eyes">
        <path d="M34 49 L43 52.5" stroke="${theme.stroke}" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M66 49 L57 52.5" stroke="${theme.stroke}" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse cx="39" cy="57" rx="3.1" ry="3.4" fill="${theme.stroke}"/>
        <ellipse cx="61" cy="57" rx="3.1" ry="3.4" fill="${theme.stroke}"/>
        <circle cx="38" cy="55.7" r="1.1" fill="#ffffff"/>
        <circle cx="60" cy="55.7" r="1.1" fill="#ffffff"/>
      </g>
      <path d="M46.5 63.5 Q50 60.5 53.5 63.5" fill="none" stroke="${theme.stroke}" stroke-width="2.4" stroke-linecap="round"/>
    `;
  } else if (mood === 'thinking') {
    faceHTML = `
      <g class="mascot-eyes">
        <ellipse cx="40.5" cy="55" rx="3" ry="3.4" fill="${theme.stroke}"/>
        <ellipse cx="62.5" cy="55" rx="3" ry="3.4" fill="${theme.stroke}"/>
        <circle cx="41.2" cy="53.8" r="1.1" fill="#ffffff"/>
        <circle cx="63.2" cy="53.8" r="1.1" fill="#ffffff"/>
      </g>
      <circle cx="51" cy="63" r="2.2" fill="none" stroke="${theme.stroke}" stroke-width="2.2"/>
      <circle cx="82" cy="22" r="2.6" fill="#ffffff" opacity="0.88"/>
      <circle cx="89" cy="14" r="4" fill="#ffffff" opacity="0.7"/>
    `;
  } else if (mood === 'happy') {
    faceHTML = `
      <path d="M34 57 Q39 51 44 57" fill="none" stroke="${theme.stroke}" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M56 57 Q61 51 66 57" fill="none" stroke="${theme.stroke}" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M45 61.5 Q50 67.5 55 61.5" fill="none" stroke="${theme.stroke}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else {
    faceHTML = `
      <g class="mascot-eyes">
        <ellipse cx="39" cy="56.5" rx="3.2" ry="3.6" fill="${theme.stroke}"/>
        <ellipse cx="61" cy="56.5" rx="3.2" ry="3.6" fill="${theme.stroke}"/>
        <circle cx="38" cy="55.1" r="1.2" fill="#ffffff"/>
        <circle cx="60" cy="55.1" r="1.2" fill="#ffffff"/>
      </g>
      <path d="M45.5 62.5 Q47.8 65.2 50 62.8 Q52.2 65.2 54.5 62.5" fill="none" stroke="${theme.stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `;
  }

  return `
    <svg viewBox="0 0 100 116" class="${sizeClass} shrink-0 overflow-visible" role="img" aria-label="もっち">
      <defs>
        <linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${theme.top}"/>
          <stop offset="100%" stop-color="${theme.bottom}"/>
        </linearGradient>
      </defs>

      <!-- Floating ambient air motes -->
      <circle class="mascot-mote-1" cx="14" cy="30" r="2.2" fill="${theme.mote}" opacity="0.8"/>
      <circle class="mascot-mote-2" cx="87" cy="40" r="1.9" fill="${theme.mote}" opacity="0.75"/>
      <circle class="mascot-mote-3" cx="20" cy="76" r="1.6" fill="#ffffff" opacity="0.7"/>

      <!-- Dynamic ground shadow that shrinks & softens as Mocchi floats higher -->
      <ellipse class="mascot-shadow" cx="50" cy="108" rx="22" ry="4.2" fill="${theme.shadow}"/>

      <!-- Floating, gently tilting squishy body -->
      <g class="mascot-float">
        <!-- Dangling stubby little feet (clearly hovering above the ground!) -->
        <ellipse class="mascot-foot-left" cx="38" cy="92" rx="5.8" ry="3.8" fill="${theme.bottom}" stroke="${theme.stroke}" stroke-width="2.4"/>
        <ellipse class="mascot-foot-right" cx="62" cy="92" rx="5.8" ry="3.8" fill="${theme.bottom}" stroke="${theme.stroke}" stroke-width="2.4"/>

        <!-- Seamless plump squishy mochi-spirit silhouette -->
        <path d="M26 41
                 C24 26, 30 21, 37 28
                 C42 25.5, 58 25.5, 63 28
                 C70 21, 76 26, 74 41
                 C82 51, 85 67, 80 80
                 C76 90, 65 93, 50 93
                 C35 93, 24 90, 20 80
                 C15 67, 18 51, 26 41 Z"
              fill="url(#${uid})" stroke="${theme.stroke}" stroke-width="2.7" stroke-linejoin="round"/>

        <!-- Glossy mochi highlight -->
        <path d="M35 36 Q44 32 54 34" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" opacity="0.88"/>

        <!-- Rosy cheeks -->
        <ellipse cx="30" cy="62" rx="4.8" ry="2.7" fill="${theme.cheek}" opacity="0.68"/>
        <ellipse cx="70" cy="62" rx="4.8" ry="2.7" fill="${theme.cheek}" opacity="0.68"/>

        <!-- Scarf + fluttering scarf tail -->
        <path d="M30 74 Q50 80 70 74" fill="none" stroke="${theme.scarf}" stroke-width="4.4" stroke-linecap="round"/>
        <path class="mascot-scarf-tail" d="M56 77 Q61 82 62 88" fill="none" stroke="${theme.scarfDark}" stroke-width="4" stroke-linecap="round"/>

        <!-- Expressive waving paws -->
        <path class="mascot-paw-left" d="M25 69 C17 65, 16 73, 23 76 C27 77, 30 74, 29 70" fill="${theme.top}" stroke="${theme.stroke}" stroke-width="2.3" stroke-linecap="round"/>
        <path class="mascot-paw-right" d="M75 69 C83 64, 85 72, 78 76 C74 77, 70 74, 71 70" fill="${theme.top}" stroke="${theme.stroke}" stroke-width="2.3" stroke-linecap="round"/>

        <!-- Kawaii low-set expressive face -->
        ${faceHTML}
      </g>
    </svg>
  `;
};
