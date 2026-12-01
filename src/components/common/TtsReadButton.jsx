import React, { useEffect, useState, useCallback } from 'react';
import { Volume2, Square } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isTtsSupported, speakText, stopSpeaking } from '../../services/ttsService.js';

export function TtsReadButton({
  text,
  language,
  label,
  stopLabel,
  compact = false,
  className = ''
}) {
  const { t, i18n } = useTranslation();
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState('');

  const activeLang = language || i18n.language || 'en';
  const supported = isTtsSupported();

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const handleToggle = useCallback(() => {
    if (!supported) {
      setNotice(t('tts.unsupportedBrowser'));
      return;
    }
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setNotice('');
    speakText({
      text,
      language: activeLang,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: (reason) => {
        setSpeaking(false);
        if (reason === 'unsupported') {
          setNotice(t('tts.unsupportedBrowser'));
        }
      },
      onNotice: (code) => {
        if (code === 'voice_pack_missing') {
          setNotice(t('tts.voiceUnavailableNotice', { lang: activeLang.startsWith('kn') ? t('voice.kannadaLabel') : t('voice.englishLabel') }));
        }
      }
    });
  }, [supported, speaking, text, activeLang, t]);

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
      <button
        type="button"
        className={`tts-action-btn ${speaking ? 'speaking' : ''} ${className}`.trim()}
        onClick={handleToggle}
        disabled={!text || !supported}
        title={supported ? (speaking ? t('tts.stopSpeaking') : t('tts.playSummary')) : t('tts.unsupportedBrowser')}
      >
        {speaking ? <Square size={compact ? 12 : 14} /> : <Volume2 size={compact ? 12 : 14} />}
        <span>
          {speaking
            ? (stopLabel || t('tts.stopResponse'))
            : (label || (compact ? t('tts.playResponse') : t('tts.playSummary')))}
        </span>
      </button>
      {notice && (
        <span style={{ fontSize: 11, color: 'var(--color-warning-text, #B45309)', maxWidth: 280 }}>
          {notice}
        </span>
      )}
    </div>
  );
}
