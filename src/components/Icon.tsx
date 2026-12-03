import React from 'react';

export type IconName =
  | 'cursor'
  | 'text-cursor'
  | 'pencil'
  | 'pages'
  | 'ellipsis'
  | 'sidebar'
  | 'inspector'
  | 'zoom-in'
  | 'zoom-out'
  | 'undo'
  | 'redo'
  | 'search'
  | 'download'
  | 'print'
  | 'sun'
  | 'moon'
  | 'upload'
  | 'trash'
  | 'rotate-cw'
  | 'rotate-ccw'
  | 'duplicate'
  | 'plus'
  | 'minus'
  | 'close'
  | 'check'
  | 'chevron-down'
  | 'chevron-right'
  | 'chevron-left'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'squiggly'
  | 'note'
  | 'eraser'
  | 'square'
  | 'circle'
  | 'arrow-up-right'
  | 'line'
  | 'callout'
  | 'stamp'
  | 'image'
  | 'signature'
  | 'redact'
  | 'whiteout'
  | 'link'
  | 'bold'
  | 'italic'
  | 'align-left'
  | 'align-center'
  | 'align-right'
  | 'lock'
  | 'unlock'
  | 'compress'
  | 'watermark'
  | 'ocr'
  | 'forms'
  | 'merge'
  | 'split'
  | 'crop'
  | 'hash'
  | 'info'
  | 'keyboard'
  | 'diff'
  | 'layers'
  | 'bookmark'
  | 'warning'
  | 'font'
  | 'home';

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
}

export const Icon: React.FC<IconProps> = ({
  name,
  size = 18,
  className = '',
  strokeWidth = 1.5,
}) => {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  };

  switch (name) {
    case 'cursor':
      return (
        <svg {...common}>
          <path d="M5.5 3.5l13 7.5-5.5 1.8-2.8 5.2-4.7-14.5z" />
        </svg>
      );
    case 'text-cursor':
      return (
        <svg {...common}>
          <path d="M9 4h6M9 20h6M12 4v16M5 9h3M16 9h3" />
        </svg>
      );
    case 'pencil':
      return (
        <svg {...common}>
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
          <path d="M13.5 6.5l4 4" />
        </svg>
      );
    case 'pages':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="11" height="14" rx="2" />
          <path d="M9 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-2" />
        </svg>
      );
    case 'ellipsis':
      return (
        <svg {...common}>
          <circle cx="5.5" cy="12" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="18.5" cy="12" r="1.25" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'sidebar':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <path d="M9 4v16" />
        </svg>
      );
    case 'inspector':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <path d="M15 4v16" />
        </svg>
      );
    case 'zoom-in':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.8-3.8M11 8v6M8 11h6" />
        </svg>
      );
    case 'zoom-out':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.8-3.8M8 11h6" />
        </svg>
      );
    case 'undo':
      return (
        <svg {...common}>
          <path d="M9 14L4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
        </svg>
      );
    case 'redo':
      return (
        <svg {...common}>
          <path d="M15 14l5-5-5-5" />
          <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
        </svg>
      );
    case 'search':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.8-3.8" />
        </svg>
      );
    case 'download':
      return (
        <svg {...common}>
          <path d="M12 3v12m0 0l-4-4m4 4l4-4" />
          <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        </svg>
      );
    case 'print':
      return (
        <svg {...common}>
          <path d="M6 9V4h12v5" />
          <rect x="4" y="9" width="16" height="8" rx="2" />
          <path d="M6 14h12v6H6z" />
        </svg>
      );
    case 'sun':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      );
    case 'moon':
      return (
        <svg {...common}>
          <path d="M20.35 15.35A8.5 8.5 0 0 1 8.65 3.65a8.5 8.5 0 1 0 11.7 11.7z" />
        </svg>
      );
    case 'upload':
      return (
        <svg {...common}>
          <path d="M12 15V3m0 0l-4 4m4-4l4 4" />
          <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        </svg>
      );
    case 'trash':
      return (
        <svg {...common}>
          <path d="M4 7h16M9 7V4h6v3M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13" />
        </svg>
      );
    case 'rotate-cw':
      return (
        <svg {...common}>
          <path d="M20 4v6h-6" />
          <path d="M20 10a8 8 0 1 0-2.34 5.66" />
        </svg>
      );
    case 'rotate-ccw':
      return (
        <svg {...common}>
          <path d="M4 4v6h6" />
          <path d="M4 10a8 8 0 1 1 2.34 5.66" />
        </svg>
      );
    case 'duplicate':
      return (
        <svg {...common}>
          <rect x="8" y="8" width="12" height="12" rx="2" />
          <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
        </svg>
      );
    case 'plus':
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case 'minus':
      return (
        <svg {...common}>
          <path d="M5 12h14" />
        </svg>
      );
    case 'close':
      return (
        <svg {...common}>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      );
    case 'check':
      return (
        <svg {...common}>
          <path d="M5 12.5l4.5 4.5 9.5-10" />
        </svg>
      );
    case 'chevron-down':
      return (
        <svg {...common}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      );
    case 'chevron-right':
      return (
        <svg {...common}>
          <path d="M9 6l6 6-6 6" />
        </svg>
      );
    case 'chevron-left':
      return (
        <svg {...common}>
          <path d="M15 6l-6 6 6 6" />
        </svg>
      );
    case 'highlight':
      return (
        <svg {...common}>
          <path d="M15.5 4.5l4 4L9 19H5v-4L15.5 4.5z" />
          <path d="M4 21h16" />
        </svg>
      );
    case 'underline':
      return (
        <svg {...common}>
          <path d="M7 5v6a5 5 0 0 0 10 0V5M5 20h14" />
        </svg>
      );
    case 'strikethrough':
      return (
        <svg {...common}>
          <path d="M4 12h16M8.5 7.5A3.5 3.5 0 0 1 12 5c2.2 0 3.5 1.2 3.5 2.8M8.5 16.5c.6 1.5 2 2.5 3.8 2.5 2 0 3.7-1.1 3.7-3" />
        </svg>
      );
    case 'squiggly':
      return (
        <svg {...common}>
          <path d="M7 5v5a5 5 0 0 0 10 0V5" />
          <path d="M4 19c1.5-1.5 2.5-1.5 4 0s2.5 1.5 4 0 2.5-1.5 4 0 2.5 1.5 4 0" />
        </svg>
      );
    case 'note':
      return (
        <svg {...common}>
          <path d="M5 4h14a1 1 0 0 1 1 1v10l-5 5H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
          <path d="M15 20v-4a1 1 0 0 1 1-1h4" />
        </svg>
      );
    case 'eraser':
      return (
        <svg {...common}>
          <path d="M19 11l-7-7-8.5 8.5a2.1 2.1 0 0 0 0 3L7 19h13" />
          <path d="M12 19l7-8" />
        </svg>
      );
    case 'square':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="2" />
        </svg>
      );
    case 'circle':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
        </svg>
      );
    case 'arrow-up-right':
      return (
        <svg {...common}>
          <path d="M6 18L18 6M9 6h9v9" />
        </svg>
      );
    case 'line':
      return (
        <svg {...common}>
          <path d="M5 19L19 5" />
        </svg>
      );
    case 'callout':
      return (
        <svg {...common}>
          <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6l-4 3v-3H6a2 2 0 0 1-2-2V6z" />
        </svg>
      );
    case 'stamp':
      return (
        <svg {...common}>
          <path d="M5 17h14v3H5zM7 17v-3a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3" />
          <path d="M10 12V8a2 2 0 1 1 4 0v4" />
        </svg>
      );
    case 'image':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="M21 16l-5-5-6 6-2.5-2.5L3 19" />
        </svg>
      );
    case 'signature':
      return (
        <svg {...common}>
          <path d="M3 17c2-4 3.5-8 5-8s1 7 2.5 7 3-5 4.5-5 1.5 4 3 4 2-1.5 3-2.5" />
          <path d="M3 20h18" />
        </svg>
      );
    case 'redact':
      return (
        <svg {...common}>
          <rect x="3" y="6" width="18" height="12" rx="2" />
          <path d="M7 10h10M7 14h6" />
        </svg>
      );
    case 'whiteout':
      return (
        <svg {...common}>
          <rect x="4" y="7" width="16" height="10" rx="2" fill="currentColor" fillOpacity="0.12" />
          <path d="M4 17l16-10" />
        </svg>
      );
    case 'link':
      return (
        <svg {...common}>
          <path d="M10 13a5 5 0 0 0 7.54.54l2-2a5 5 0 0 0-7.07-7.07l-1.15 1.15" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-2 2a5 5 0 0 0 7.07 7.07l1.15-1.15" />
        </svg>
      );
    case 'bold':
      return (
        <svg {...common}>
          <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7V5zM7 12h7a3.5 3.5 0 0 1 0 7H7v-7z" />
        </svg>
      );
    case 'italic':
      return (
        <svg {...common}>
          <path d="M11 5h6M7 19h6M14 5l-4 14" />
        </svg>
      );
    case 'align-left':
      return (
        <svg {...common}>
          <path d="M4 6h16M4 10h10M4 14h14M4 18h8" />
        </svg>
      );
    case 'align-center':
      return (
        <svg {...common}>
          <path d="M4 6h16M7 10h10M5 14h14M8 18h8" />
        </svg>
      );
    case 'align-right':
      return (
        <svg {...common}>
          <path d="M4 6h16M10 10h10M6 14h14M12 18h8" />
        </svg>
      );
    case 'lock':
      return (
        <svg {...common}>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      );
    case 'unlock':
      return (
        <svg {...common}>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
        </svg>
      );
    case 'compress':
      return (
        <svg {...common}>
          <path d="M4 14h6v6M20 10h-6V4M14 10l6-6M10 14l-6 6" />
        </svg>
      );
    case 'watermark':
      return (
        <svg {...common}>
          <path d="M12 3l6 7.5a6 6 0 1 1-12 0L12 3z" />
        </svg>
      );
    case 'ocr':
      return (
        <svg {...common}>
          <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
          <path d="M8 10h8M8 14h5" />
        </svg>
      );
    case 'forms':
      return (
        <svg {...common}>
          <rect x="4" y="5" width="16" height="5" rx="1.5" />
          <rect x="4" y="14" width="5" height="5" rx="1" />
          <path d="M12 16.5h8" />
        </svg>
      );
    case 'merge':
      return (
        <svg {...common}>
          <path d="M6 4v6a4 4 0 0 0 4 4h4a4 4 0 0 0 4-4V4M12 14v6M9 17l3 3 3-3" />
        </svg>
      );
    case 'split':
      return (
        <svg {...common}>
          <path d="M12 20v-6M6 4h5v5M18 4h-5v5M6 4l6 6 6-6" />
        </svg>
      );
    case 'crop':
      return (
        <svg {...common}>
          <path d="M6 2v14a2 2 0 0 0 2 2h14" />
          <path d="M2 6h14a2 2 0 0 1 2 2v14" />
        </svg>
      );
    case 'hash':
      return (
        <svg {...common}>
          <path d="M5 9h14M5 15h14M10 4L8 20M16 4l-2 16" />
        </svg>
      );
    case 'info':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
      );
    case 'keyboard':
      return (
        <svg {...common}>
          <rect x="3" y="6" width="18" height="12" rx="2.5" />
          <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
        </svg>
      );
    case 'diff':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="8" height="14" rx="1.5" />
          <rect x="13" y="5" width="8" height="14" rx="1.5" />
        </svg>
      );
    case 'layers':
      return (
        <svg {...common}>
          <path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z" />
          <path d="M3 12l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5" />
        </svg>
      );
    case 'bookmark':
      return (
        <svg {...common}>
          <path d="M6 4h12v16l-6-4-6 4V4z" />
        </svg>
      );
    case 'warning':
      return (
        <svg {...common}>
          <path d="M12 4L3 19h18L12 4z" />
          <path d="M12 10v4M12 17h.01" />
        </svg>
      );
    case 'font':
      return (
        <svg {...common}>
          <path d="M4 19L10.5 5 17 19M6.5 14h8M19 10v9M19 14c-1.5 0-3 1-3 2.5S17.5 19 19 19" />
        </svg>
      );
    case 'home':
      return (
        <svg {...common}>
          <path d="M4 10.5L12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-4V14h-5v6.5h-4A1.5 1.5 0 0 1 4 19v-8.5z" />
        </svg>
      );
  }
};
