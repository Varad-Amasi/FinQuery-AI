import { motion } from 'motion/react';

/**
 * Original FinQuery geometric mascot ("Fin") — a bold, cheeky rounded-coin
 * financial buddy drawn purely with crisp geometric primitives.
 */
export function FinMascot({
  size = 180,
  mood = 'happy',
}: {
  size?: number;
  mood?: 'happy' | 'thinking';
}) {
  return (
    <motion.div
      className="mascot-stage"
      initial={{ opacity: 0, scale: 0.9, rotate: -3 }}
      animate={{ opacity: 1, scale: 1, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      whileHover={{ rotate: 3, scale: 1.03 }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 220 220"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="mascot-svg"
      >
        {/* Hard offset backdrop shape */}
        <circle cx="116" cy="122" r="76" fill="#14121A" />
        {/* Floating coral mini-note behind coin */}
        <rect
          x="148"
          y="30"
          width="50"
          height="32"
          rx="8"
          transform="rotate(14 148 30)"
          fill="#FF7A59"
          stroke="#14121A"
          strokeWidth="4"
        />
        <text
          x="170"
          y="56"
          transform="rotate(14 148 30)"
          fill="#14121A"
          fontFamily="Bricolage Grotesque Variable, Bricolage Grotesque, sans-serif"
          fontWeight="800"
          fontSize="17"
        >
          ₹%
        </text>

        {/* Main coin body */}
        <circle cx="108" cy="114" r="76" fill="#D5FF3B" stroke="#14121A" strokeWidth="5" />
        {/* Inner rim ring */}
        <circle cx="108" cy="114" r="61" stroke="#14121A" strokeWidth="2.5" strokeDasharray="7 6" opacity="0.32" />

        {/* Little violet beret / chart tab */}
        <path
          d="M66 51C74 28 118 22 135 45"
          fill="#6C3BF5"
          stroke="#14121A"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Expressive eyes with subtle blink */}
        <motion.g
          animate={
            mood === 'thinking'
              ? { x: [0, 3, 0], y: [0, -2, 0] }
              : { scaleY: [1, 1, 0.12, 1] }
          }
          transition={{
            repeat: Infinity,
            repeatDelay: mood === 'thinking' ? 1.8 : 3.8,
            duration: mood === 'thinking' ? 1.6 : 0.24,
          }}
          style={{ originX: '108px', originY: '104px' }}
        >
          {/* Left spectacle lens */}
          <rect x="70" y="88" width="31" height="27" rx="10" fill="#FFFBF2" stroke="#14121A" strokeWidth="4" />
          <circle cx="88" cy="102" r="6" fill="#14121A" />
          <circle cx="90" cy="99.5" r="2" fill="#FFFFFF" />
          {/* Bridge */}
          <line x1="101" y1="101" x2="115" y2="101" stroke="#14121A" strokeWidth="4" strokeLinecap="round" />
          {/* Right spectacle lens */}
          <rect x="115" y="88" width="31" height="27" rx="10" fill="#FFFBF2" stroke="#14121A" strokeWidth="4" />
          <circle cx="133" cy="102" r="6" fill="#14121A" />
          <circle cx="135" cy="99.5" r="2" fill="#FFFFFF" />
        </motion.g>

        {/* Rosy coral cheeks */}
        <ellipse cx="72" cy="126" rx="9" ry="5.5" fill="#FF7A59" opacity="0.72" />
        <ellipse cx="144" cy="126" rx="9" ry="5.5" fill="#FF7A59" opacity="0.72" />

        {/* Cheeky confident grin */}
        <path
          d="M89 131C97 146 119 146 127 131"
          stroke="#14121A"
          strokeWidth="4.5"
          strokeLinecap="round"
        />

        {/* Mini sky-blue receipt/graph pill */}
        <g transform="rotate(-10 24 148)">
          <rect x="14" y="142" width="54" height="36" rx="9" fill="#7BD3FF" stroke="#14121A" strokeWidth="4" />
          <path
            d="M25 167L35 157L43 163L56 151"
            stroke="#14121A"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
      <div className="mascot-sticker">no jargon.</div>
    </motion.div>
  );
}

export function FinBadge({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="brand-mark"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#D5FF3B" stroke="#14121A" strokeWidth="2.6" />
      <path
        d="M14.5 29V12.5H27.5"
        stroke="#14121A"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M14.5 21H23.5" stroke="#14121A" strokeWidth="3.8" strokeLinecap="round" />
      <circle cx="27" cy="27.5" r="3" fill="#6C3BF5" />
    </svg>
  );
}

export function FinLoadingMark() {
  return (
    <span className="fq-brand-loader" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 40 40" fill="none">
        <rect x="2" y="2" width="36" height="36" rx="11" fill="#D5FF3B" stroke="#14121A" strokeWidth="2.8" />
        <path
          d="M14.5 29V12.5H27.5"
          stroke="#14121A"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M14.5 21H23.5" stroke="#14121A" strokeWidth="3.8" strokeLinecap="round" />
        <circle cx="27" cy="27.5" r="3" fill="#6C3BF5" />
      </svg>
    </span>
  );
}
