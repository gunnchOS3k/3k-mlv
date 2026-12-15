import { useEffect, useRef, useState } from 'react';
import {
  accessibleInteractionName,
  announcementForDestination,
  controllerPromptGlyph,
} from './interactionFocus.mjs';

type Props = {
  verb: string;
  label: string;
  visible: boolean;
  targetId?: string;
  gamepadConnected?: boolean;
  onActivate?: () => void;
};

export default function InteractionPrompt({
  verb,
  label,
  visible,
  targetId,
  gamepadConnected = false,
  onActivate,
}: Props) {
  const announcedId = useRef('');
  const [liveText, setLiveText] = useState('');
  const [liveCount, setLiveCount] = useState(0);

  useEffect(() => {
    if (!visible || !targetId) {
      announcedId.current = '';
      return;
    }
    const next = announcementForDestination(announcedId.current, targetId, label);
    if (!next.text) return;
    announcedId.current = next.id;
    setLiveText(next.text);
    setLiveCount((count) => count + 1);
  }, [visible, targetId, label]);

  if (!visible) return null;
  const glyph = controllerPromptGlyph(gamepadConnected);
  const name = glyph ? `Press ${glyph} to ${label}` : accessibleInteractionName(verb, label);
  return (
    <div
      data-interact-prompt={targetId || ''}
      data-autofocus="false"
      data-controller-prompt={glyph}
      style={{
        position: 'absolute', left: '50%', bottom: 28, transform: 'translateX(-50%)',
        background: 'rgba(0,0,0,0.82)', color: '#fff', borderRadius: 8,
        borderLeft: '4px solid #f6c445', zIndex: 6, fontSize: 14,
      }}
    >
      <p
        className="mlv-interact-live"
        role="status"
        aria-live="polite"
        data-interact-announcement={targetId || ''}
        data-announcement-count={liveCount}
      >
        {liveText}
      </p>
      <button
        type="button"
        aria-label={name}
        onClick={onActivate}
        style={{
          background: 'transparent', border: 0, color: 'inherit', cursor: 'pointer', font: 'inherit',
          minWidth: 44, minHeight: 44, padding: '10px 16px',
        }}
      >
        {glyph ? `${glyph} — ${label}` : (<><strong>{verb}</strong> — {label}</>)}
      </button>
    </div>
  );
}
