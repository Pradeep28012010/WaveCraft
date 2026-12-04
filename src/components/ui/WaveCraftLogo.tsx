import { useId } from 'react';

interface WaveCraftLogoProps {
  className?: string;
  size?: number;
}

/**
 * Unified WaveCraft Pro Liquid Glass Emblem ("W" Sonic Wave Crest).
 * Shared across Sidebar, Mobile Drawer, Windows TitleBar, Favicon, and Native Icons.
 */
export function WaveCraftLogo({ className = 'w-9 h-9', size }: WaveCraftLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `wc-bg-${uid}`;
  const glow1Id = `wc-g1-${uid}`;
  const glow2Id = `wc-g2-${uid}`;
  const rimId = `wc-rim-${uid}`;
  const waveId = `wc-wave-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#090B16" />
          <stop offset="55%" stopColor="#121428" />
          <stop offset="100%" stopColor="#1B1026" />
        </linearGradient>
        <radialGradient id={glow1Id} cx="24%" cy="22%" r="65%">
          <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#6366F1" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={glow2Id} cx="78%" cy="80%" r="68%">
          <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.6" />
          <stop offset="55%" stopColor="#A855F7" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#A855F7" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={rimId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.52" />
          <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id={waveId} x1="15%" y1="30%" x2="85%" y2="75%">
          <stop offset="0%" stopColor="#E0F2FE" />
          <stop offset="50%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#FFE4E6" />
        </linearGradient>
      </defs>

      {/* Deep Obsidian Squircle */}
      <rect x="2" y="2" width="96" height="96" rx="24" fill={`url(#${bgId})`} />
      {/* Iridescent Liquid Glass Aurora */}
      <rect x="2" y="2" width="96" height="96" rx="24" fill={`url(#${glow1Id})`} />
      <rect x="2" y="2" width="96" height="96" rx="24" fill={`url(#${glow2Id})`} />
      {/* Specular Glass Rim */}
      <rect
        x="2.75"
        y="2.75"
        width="94.5"
        height="94.5"
        rx="23.25"
        fill="none"
        stroke={`url(#${rimId})`}
        strokeWidth="1.5"
      />

      {/* Sculpted "W" Acoustic Wave Crest */}
      <path
        d="M19 48 C23 58, 26 72, 33.5 72 C41 72, 43.5 32, 50 32 C56.5 32, 59 72, 66.5 72 C74 72, 77 58, 81 48"
        fill="none"
        stroke={`url(#${waveId})`}
        strokeWidth="8.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Luminous Harmonic Crest Orb */}
      <circle cx="50" cy="19.5" r="4.5" fill="#FFFFFF" />
    </svg>
  );
}

export default WaveCraftLogo;
