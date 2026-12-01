import { formatCurrencyForSpeech } from '../i18n/helpers.js';

export function isTtsSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined';
}

export function findBestVoice(language = 'en') {
  if (!isTtsSupported()) return { voice: null, exactMatch: false };
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return { voice: null, exactMatch: false };

  const isKn = String(language || '').toLowerCase().startsWith('kn');
  if (isKn) {
    const exactKn = voices.find(v => /^kn[-_]IN$/i.test(v.lang));
    if (exactKn) return { voice: exactKn, exactMatch: true };
    const anyKn = voices.find(v => /^kn\b/i.test(v.lang) || /kannada/i.test(v.name));
    if (anyKn) return { voice: anyKn, exactMatch: true };
    const fallbackEnIn = voices.find(v => /^en[-_]IN$/i.test(v.lang)) || voices[0];
    return { voice: fallbackEnIn || null, exactMatch: false };
  }

  const exactEnIn = voices.find(v => /^en[-_]IN$/i.test(v.lang));
  if (exactEnIn) return { voice: exactEnIn, exactMatch: true };
  const anyEn = voices.find(v => /^en\b/i.test(v.lang));
  return { voice: anyEn || voices[0] || null, exactMatch: Boolean(anyEn) };
}

export function stopSpeaking() {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {}
}

export function speakText({ text, language = 'en', onStart, onEnd, onError, onNotice }) {
  if (!isTtsSupported()) {
    onError?.('unsupported');
    return { started: false, reason: 'unsupported' };
  }

  const prepared = formatCurrencyForSpeech(text, language);
  if (!prepared) {
    onError?.('empty');
    return { started: false, reason: 'empty' };
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(prepared);
    const isKn = String(language || '').toLowerCase().startsWith('kn');
    utterance.lang = isKn ? 'kn-IN' : 'en-IN';
    utterance.rate = isKn ? 0.96 : 1.0;

    const { voice, exactMatch } = findBestVoice(language);
    if (voice) {
      utterance.voice = voice;
    }
    if (isKn && !exactMatch) {
      onNotice?.('voice_pack_missing');
    }

    utterance.onstart = () => onStart?.();
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onError?.('playback_error');

    window.speechSynthesis.speak(utterance);
    return { started: true, exactMatch };
  } catch {
    onError?.('playback_error');
    return { started: false, reason: 'playback_error' };
  }
}
