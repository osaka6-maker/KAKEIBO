/**
 * Custom minimalist rounded mascot character ("まる")
 * Warm, approachable, slightly cheeky household budget companion (pure SVG, zero emojis).
 * Moods: 'normal' | 'thinking' | 'strict' | 'happy'
 */
export const renderMascotSVG = (mood = 'normal', sizeClass = 'w-16 h-16') => {
  const palette = {
    normal: { body: '#e6f4ee', stroke: '#0b6e4f', cheek: '#f7b2a6', accent: '#34a87e' },
    thinking: { body: '#eef2f6', stroke: '#334155', cheek: '#f7b2a6', accent: '#64748b' },
    strict: { body: '#fef3e7', stroke: '#b45309', cheek: '#f5a593', accent: '#d97706' },
    happy: { body: '#e3f5ec', stroke: '#0b6e4f', cheek: '#f79d8e', accent: '#10b981' }
  }[mood] || { body: '#e6f4ee', stroke: '#0b6e4f', cheek: '#f7b2a6', accent: '#34a87e' };

  let faceSVG = '';
  if (mood === 'strict') {
    // Slightly furrowed cute brows + determined little "むっ" mouth
    faceSVG = `
      <path d="M35 45 L43 48" stroke="${palette.stroke}" stroke-width="3" stroke-linecap="round"/>
      <path d="M65 45 L57 48" stroke="${palette.stroke}" stroke-width="3" stroke-linecap="round"/>
      <circle cx="40" cy="54" r="3.4" fill="${palette.stroke}"/>
      <circle cx="60" cy="54" r="3.4" fill="${palette.stroke}"/>
      <path d="M46 64 Q50 61 54 64" fill="none" stroke="${palette.stroke}" stroke-width="3" stroke-linecap="round"/>
    `;
  } else if (mood === 'thinking') {
    // Looking up-right thoughtfully with tiny "o" mouth
    faceSVG = `
      <circle cx="42" cy="51" r="3.3" fill="${palette.stroke}"/>
      <circle cx="62" cy="51" r="3.3" fill="${palette.stroke}"/>
      <circle cx="51" cy="63" r="2.6" fill="none" stroke="${palette.stroke}" stroke-width="2.6"/>
      <circle cx="80" cy="24" r="3" fill="${palette.accent}" opacity="0.65"/>
      <circle cx="87" cy="17" r="4.5" fill="${palette.accent}" opacity="0.45"/>
    `;
  } else if (mood === 'happy') {
    // Joyful curved smiling eyes + happy open smile
    faceSVG = `
      <path d="M35 53 Q40 47 45 53" fill="none" stroke="${palette.stroke}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M55 53 Q60 47 65 53" fill="none" stroke="${palette.stroke}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M44 61 Q50 69 56 61" fill="none" stroke="${palette.stroke}" stroke-width="3" stroke-linecap="round"/>
    `;
  } else {
    // Warm gentle default expression
    faceSVG = `
      <circle cx="40" cy="52" r="3.5" fill="${palette.stroke}"/>
      <circle cx="60" cy="52" r="3.5" fill="${palette.stroke}"/>
      <circle cx="39" cy="50.8" r="1.1" fill="#ffffff"/>
      <circle cx="59" cy="50.8" r="1.1" fill="#ffffff"/>
      <path d="M45 62 Q50 66 55 62" fill="none" stroke="${palette.stroke}" stroke-width="2.8" stroke-linecap="round"/>
    `;
  }

  return `
    <svg viewBox="0 0 100 100" class="${sizeClass} shrink-0" role="img" aria-label="見守りキャラクター まる">
      <!-- Tiny round ears -->
      <circle cx="27" cy="30" r="9.5" fill="${palette.body}" stroke="${palette.stroke}" stroke-width="3.2"/>
      <circle cx="73" cy="30" r="9.5" fill="${palette.body}" stroke="${palette.stroke}" stroke-width="3.2"/>
      <!-- Soft chubby round body -->
      <path d="M18 58 C18 32, 32 21, 50 21 C68 21, 82 32, 82 58 C82 78, 70 86, 50 86 C30 86, 18 78, 18 58 Z"
            fill="${palette.body}" stroke="${palette.stroke}" stroke-width="3.4" stroke-linejoin="round"/>
      <!-- Tiny sprout on top (symbol of saving & growing) -->
      <path d="M50 21 C50 14, 55 10, 61 11 C59 17, 54 19, 50 21 Z" fill="${palette.accent}" stroke="${palette.stroke}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Rosy warm cheeks -->
      <ellipse cx="31" cy="59" rx="5" ry="3.2" fill="${palette.cheek}" opacity="0.7"/>
      <ellipse cx="69" cy="59" rx="5" ry="3.2" fill="${palette.cheek}" opacity="0.7"/>
      <!-- Expression -->
      ${faceSVG}
    </svg>
  `;
};
