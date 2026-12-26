/**
 * Full-body minimalist animated mascot ("もっち")
 * Warm, chubby, lovable budget companion with gentle breathing, blinking, and waving animations.
 * Moods: 'normal' | 'thinking' | 'strict' | 'happy'
 */
export const renderMascotSVG = (mood = 'normal', sizeClass = 'w-16 h-16') => {
  const palette = {
    normal: { body: '#f7f3eb', belly: '#ffffff', stroke: '#1e3a34', cheek: '#f4a896', accent: '#34a87e', shadow: 'rgba(15,23,42,0.12)' },
    thinking: { body: '#f1f4f8', belly: '#ffffff', stroke: '#334155', cheek: '#f4a896', accent: '#64748b', shadow: 'rgba(15,23,42,0.12)' },
    strict: { body: '#fef3e6', belly: '#ffffff', stroke: '#7c2d12', cheek: '#f29b88', accent: '#d97706', shadow: 'rgba(124,45,18,0.15)' },
    happy: { body: '#eef8f3', belly: '#ffffff', stroke: '#0b6e4f', cheek: '#f49a89', accent: '#10b981', shadow: 'rgba(11,110,79,0.15)' }
  }[mood] || { body: '#f7f3eb', belly: '#ffffff', stroke: '#1e3a34', cheek: '#f4a896', accent: '#34a87e', shadow: 'rgba(15,23,42,0.12)' };

  let eyesAndMouth = '';
  if (mood === 'strict') {
    eyesAndMouth = `
      <g class="mascot-eyes">
        <path d="M36 42 L44 45" stroke="${palette.stroke}" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M64 42 L56 45" stroke="${palette.stroke}" stroke-width="2.8" stroke-linecap="round"/>
        <circle cx="41" cy="49" r="3" fill="${palette.stroke}"/>
        <circle cx="59" cy="49" r="3" fill="${palette.stroke}"/>
      </g>
      <path d="M46 57 Q50 54 54 57" fill="none" stroke="${palette.stroke}" stroke-width="2.8" stroke-linecap="round"/>
    `;
  } else if (mood === 'thinking') {
    eyesAndMouth = `
      <g class="mascot-eyes">
        <circle cx="43" cy="47" r="3" fill="${palette.stroke}"/>
        <circle cx="61" cy="47" r="3" fill="${palette.stroke}"/>
      </g>
      <circle cx="51" cy="56" r="2.3" fill="none" stroke="${palette.stroke}" stroke-width="2.4"/>
      <circle cx="80" cy="20" r="2.8" fill="${palette.accent}" opacity="0.7"/>
      <circle cx="87" cy="13" r="4" fill="${palette.accent}" opacity="0.45"/>
    `;
  } else if (mood === 'happy') {
    eyesAndMouth = `
      <path d="M36 49 Q41 43 46 49" fill="none" stroke="${palette.stroke}" stroke-width="3" stroke-linecap="round"/>
      <path d="M54 49 Q59 43 64 49" fill="none" stroke="${palette.stroke}" stroke-width="3" stroke-linecap="round"/>
      <path d="M44 55 Q50 62 56 55" fill="none" stroke="${palette.stroke}" stroke-width="2.8" stroke-linecap="round"/>
    `;
  } else {
    eyesAndMouth = `
      <g class="mascot-eyes">
        <circle cx="41" cy="48" r="3.2" fill="${palette.stroke}"/>
        <circle cx="59" cy="48" r="3.2" fill="${palette.stroke}"/>
        <circle cx="40" cy="46.8" r="1" fill="#ffffff"/>
        <circle cx="58" cy="46.8" r="1" fill="#ffffff"/>
      </g>
      <path d="M46 56 Q50 60 54 56" fill="none" stroke="${palette.stroke}" stroke-width="2.6" stroke-linecap="round"/>
    `;
  }

  return `
    <svg viewBox="0 0 100 120" class="${sizeClass} shrink-0" role="img" aria-label="見守りキャラクター もっち">
      <!-- Ground shadow -->
      <ellipse cx="50" cy="112" rx="22" ry="4.5" fill="${palette.shadow}"/>
      <g class="mascot-body">
        <!-- Little round feet -->
        <ellipse cx="38" cy="105" rx="8" ry="5.5" fill="${palette.body}" stroke="${palette.stroke}" stroke-width="2.8"/>
        <ellipse cx="62" cy="105" rx="8" ry="5.5" fill="${palette.body}" stroke="${palette.stroke}" stroke-width="2.8"/>
        <!-- Left arm (relaxed) -->
        <path d="M26 75 C17 77, 15 86, 23 89 C28 90, 31 85, 31 80" fill="${palette.body}" stroke="${palette.stroke}" stroke-width="2.8" stroke-linecap="round"/>
        <!-- Right arm (gentle waving animation) -->
        <g class="mascot-arm-right">
          <path d="M74 75 C83 70, 88 76, 83 83 C79 87, 73 84, 71 80" fill="${palette.body}" stroke="${palette.stroke}" stroke-width="2.8" stroke-linecap="round"/>
        </g>
        <!-- Chubby round torso -->
        <path d="M25 78 C25 58, 34 52, 50 52 C66 52, 75 58, 75 78 C75 96, 66 105, 50 105 C34 105, 25 96, 25 78 Z"
              fill="${palette.body}" stroke="${palette.stroke}" stroke-width="3"/>
        <!-- Soft belly patch -->
        <ellipse cx="50" cy="83" rx="14" ry="13" fill="${palette.belly}" opacity="0.85"/>
        <!-- Tiny ears -->
        <circle cx="29" cy="27" r="7.5" fill="${palette.body}" stroke="${palette.stroke}" stroke-width="2.8"/>
        <circle cx="71" cy="27" r="7.5" fill="${palette.body}" stroke="${palette.stroke}" stroke-width="2.8"/>
        <!-- Round head -->
        <ellipse cx="50" cy="46" rx="26" ry="22" fill="${palette.body}" stroke="${palette.stroke}" stroke-width="3"/>
        <!-- Little sprout on head -->
        <path d="M50 24 C50 16, 56 12, 62 13 C60 19, 54 22, 50 24 Z" fill="${palette.accent}" stroke="${palette.stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <!-- Warm cheeks -->
        <ellipse cx="33" cy="53" rx="4.5" ry="2.8" fill="${palette.cheek}" opacity="0.72"/>
        <ellipse cx="67" cy="53" rx="4.5" ry="2.8" fill="${palette.cheek}" opacity="0.72"/>
        <!-- Animated expression -->
        ${eyesAndMouth}
      </g>
    </svg>
  `;
};
