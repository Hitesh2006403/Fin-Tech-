import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Sparkles, CheckCircle2, RotateCcw, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiService } from '../../services/apiService.js';
import { localizeCategory } from '../../i18n/helpers.js';
import { TtsReadButton } from './TtsReadButton.jsx';

const EXPENSE_CATEGORIES = [
  'Food',
  'Groceries',
  'Rent',
  'Utilities',
  'Transport',
  'Shopping',
  'Insurance',
  'EMI or loan',
  'Medical',
  'Subscriptions',
  'Education',
  'Other'
];

export function VoiceExpensePanel({
  userId,
  defaultLanguage = 'en',
  currentDateStr,
  onSaveConfirmed,
  onCancel
}) {
  const { t, i18n } = useTranslation();
  const initialSpeechLang = String(defaultLanguage || i18n.language || 'en').startsWith('kn') ? 'kn-IN' : 'en-IN';

  const [speechLang, setSpeechLang] = useState(initialSpeechLang);

  useEffect(() => {
    setSpeechLang(String(defaultLanguage || i18n.language || 'en').startsWith('kn') ? 'kn-IN' : 'en-IN');
  }, [defaultLanguage, i18n.language]);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [speechError, setSpeechError] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saveError, setSaveError] = useState('');
  const recognitionRef = useRef(null);

  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition || null)
      : null;
  const speechSupported = Boolean(SpeechRecognitionCtor);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
    };
  }, []);

  const handleStartListening = () => {
    setSpeechError('');
    setSaveError('');
    if (!SpeechRecognitionCtor) {
      setSpeechError(t('voice.unsupportedBrowser'));
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = speechLang;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i][0]?.transcript || '';
        }
        setTranscript(combined.trim());
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        const code = event?.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setSpeechError(t('voice.permissionDenied'));
        } else if (code === 'network') {
          setSpeechError(t('voice.networkError'));
        } else if (code === 'no-speech') {
          setSpeechError(t('voice.noSpeechDetected'));
        } else {
          setSpeechError(t('voice.unsupportedBrowser'));
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setSpeechError(t('voice.unsupportedBrowser'));
    }
  };

  const handleStopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    setIsListening(false);
  };

  const handleExtract = async (overrideText = null) => {
    const rawText = (overrideText !== null ? overrideText : transcript).trim();
    setSpeechError('');
    setSaveError('');
    if (!rawText) {
      setSpeechError(t('voice.missingAmountError'));
      return;
    }

    setIsParsing(true);
    try {
      const langCode = speechLang.startsWith('kn') ? 'kn' : 'en';
      const parsed = await apiService.parseVoiceExpense({
        userId,
        transcript: rawText,
        language: langCode
      });

      if (!parsed || parsed.amount === null || parsed.amount === undefined || Number(parsed.amount) <= 0) {
        setSaveError(t('voice.missingAmountError'));
        setDraft({
          amount: '',
          currency: parsed?.currency || 'INR',
          title: parsed?.title || rawText.slice(0, 60),
          category: parsed?.category || 'Other',
          dueDate: parsed?.txDate || currentDateStr || new Date().toISOString().slice(0, 10),
          status: 'paid',
          isEssential: parsed?.isEssential ?? false,
          languageUsed: parsed?.languageUsed || speechLang,
          rawTranscript: rawText
        });
        return;
      }

      setDraft({
        amount: String(parsed.amount),
        currency: parsed.currency || 'INR',
        title: parsed.title || t('expenses.defaultTitle', 'Expense'),
        category: EXPENSE_CATEGORIES.includes(parsed.category) ? parsed.category : 'Other',
        dueDate: parsed.txDate || currentDateStr || new Date().toISOString().slice(0, 10),
        status: 'paid',
        isEssential: Boolean(parsed.isEssential),
        languageUsed: parsed.languageUsed || speechLang,
        rawTranscript: rawText
      });
    } catch (err) {
      setSaveError(err?.message || t('errors.generic'));
    } finally {
      setIsParsing(false);
    }
  };

  const handleConfirmSave = (e) => {
    e.preventDefault();
    setSaveError('');
    if (!draft) return;

    const numAmt = Number(draft.amount);
    if (!draft.title?.trim() || !Number.isFinite(numAmt) || numAmt <= 0 || !draft.dueDate) {
      setSaveError(t('voice.missingAmountError'));
      return;
    }

    const langShort = String(defaultLanguage || i18n.language || 'en').startsWith('kn') ? 'kn' : 'en';
    const noteTag = draft.languageUsed ? `[Voice ${draft.languageUsed}]` : '[Voice]';

    onSaveConfirmed({
      title: draft.title.trim(),
      category: draft.category || 'Other',
      amount: numAmt,
      dueDate: draft.dueDate,
      paidDate: draft.status === 'paid' ? draft.dueDate : null,
      status: draft.status || 'paid',
      isEssential: Boolean(draft.isEssential),
      priority: draft.isEssential ? 'high' : 'medium',
      recurring: 'one-time',
      lateFee: 0,
      gracePeriod: 0,
      notes: `${noteTag} ${draft.rawTranscript || ''}`.trim()
    }, langShort);
  };

  const confirmationSummaryText = draft
    ? (String(defaultLanguage || i18n.language).startsWith('kn')
        ? `ಖರ್ಚು ವಿವರ: ${draft.title}, ಮೊತ್ತ ₹${draft.amount || 0}, ವರ್ಗ ${localizeCategory(t, draft.category)}, ದಿನಾಂಕ ${draft.dueDate}.`
        : `Extracted expense: ${draft.title}, amount ₹${draft.amount || 0}, category ${draft.category}, date ${draft.dueDate}.`)
    : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
          {t('voice.title')}
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: 0 }}>
          {t('voice.subtitle')}
        </p>
      </div>

      {/* Speech Language Selection */}
      <div>
        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
          {t('voice.selectSpeechLang')}
        </label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn-secondary ${speechLang === 'en-IN' ? 'active-chip' : ''}`}
            style={speechLang === 'en-IN' ? { borderColor: 'var(--accent-primary)', background: 'var(--bg-soft-accent)', color: 'var(--accent-hover)' } : {}}
            onClick={() => setSpeechLang('en-IN')}
          >
            {t('voice.englishIN')}
          </button>
          <button
            type="button"
            className={`btn-secondary ${speechLang === 'kn-IN' ? 'active-chip' : ''}`}
            style={speechLang === 'kn-IN' ? { borderColor: 'var(--accent-primary)', background: 'var(--bg-soft-accent)', color: 'var(--accent-hover)' } : {}}
            onClick={() => setSpeechLang('kn-IN')}
          >
            {t('voice.kannadaIN')}
          </button>
        </div>
      </div>

      {/* Microphone Control + Sample Examples */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 12, background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          {speechSupported ? (
            <button
              type="button"
              className={isListening ? 'btn-danger' : 'btn-primary'}
              onClick={isListening ? handleStopListening : handleStartListening}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
            >
              {isListening ? <MicOff size={15} /> : <Mic size={15} />}
              <span>{isListening ? t('voice.stopListening') : t('voice.startListening')}</span>
            </button>
          ) : (
            <span style={{ fontSize: 12, color: 'var(--color-warning-text)' }}>
              {t('voice.unsupportedBrowser')}
            </span>
          )}

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: 12, padding: '6px 12px' }}
              onClick={() => {
                const sample = speechLang === 'kn-IN'
                  ? 'ನಾನು ಇಂದು ಊಟಕ್ಕೆ 150 ರೂಪಾಯಿ ಖರ್ಚು ಮಾಡಿದೆ.'
                  : 'I spent 150 rupees on lunch today.';
                setTranscript(sample);
                handleExtract(sample);
              }}
            >
              {t('voice.trySampleBtn')}
            </button>
          </div>
        </div>

        {isListening && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, color: 'var(--accent-primary)' }}>
            <span className="voice-pulse-dot" />
            <span>{t('voice.listeningNow', { lang: speechLang })}</span>
          </div>
        )}

        <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          {speechLang === 'kn-IN' ? t('voice.speakPromptKn') : t('voice.speakPromptEn')}
        </div>

        {speechError && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, color: 'var(--color-danger-text)', background: 'var(--color-danger-bg)', padding: '8px 10px', borderRadius: 8 }}>
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{speechError}</span>
          </div>
        )}
      </div>

      {/* Transcript & Manual Fallback Text Box */}
      <div className="voice-manual-box">
        <label
          htmlFor="voice-manual-textarea-input"
          className="form-label-title"
          style={{ display: 'block', marginBottom: 8 }}
        >
          {t('voice.manualFallbackLabel')}
        </label>
        <textarea
          id="voice-manual-textarea-input"
          rows={3}
          className="form-input-control voice-manual-textarea"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder={t('voice.manualFallbackPlaceholder')}
          data-testid="voice-transcript-input"
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45, flex: '1 1 260px' }}>
            {t('voice.browserLimitationsNote')}
          </span>
          <button
            type="button"
            className="btn-primary"
            onClick={() => handleExtract()}
            disabled={isParsing || !transcript.trim()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
            data-testid="voice-extract-btn"
          >
            <Sparkles size={14} />
            <span>{isParsing ? t('voice.extracting') : t('voice.extractBtn')}</span>
          </button>
        </div>
      </div>

      {saveError && (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5, color: 'var(--color-danger-text)', background: 'var(--color-danger-bg)', padding: '9px 12px', borderRadius: 10 }}>
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{saveError}</span>
        </div>
      )}

      {/* Explicit Review & Confirmation Screen Before Saving */}
      {draft && (
        <form onSubmit={handleConfirmSave} className="voice-confirm-box" data-testid="voice-confirm-form">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                <CheckCircle2 size={16} color="var(--accent-primary)" />
                <span>{t('voice.confirmTitle')}</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                {t('voice.confirmSubtitle')}
              </div>
            </div>
            <TtsReadButton
              text={confirmationSummaryText}
              language={defaultLanguage || i18n.language}
              label={t('voice.listenConfirmation')}
              compact
            />
          </div>

          <div className="voice-confirm-grid">
            <div className="form-group-item">
              <label className="form-label-title">{t('voice.fieldAmount')} (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="form-input-control"
                value={draft.amount}
                onChange={(e) => setDraft(prev => ({ ...prev, amount: e.target.value }))}
                required
                data-testid="voice-confirm-amount"
              />
            </div>

            <div className="form-group-item">
              <label className="form-label-title">{t('voice.fieldDescription')}</label>
              <input
                type="text"
                className="form-input-control"
                value={draft.title}
                onChange={(e) => setDraft(prev => ({ ...prev, title: e.target.value }))}
                required
                data-testid="voice-confirm-title"
              />
            </div>

            <div className="form-group-item">
              <label className="form-label-title">{t('voice.fieldCategory')}</label>
              <select
                className="form-input-control"
                value={draft.category}
                onChange={(e) => setDraft(prev => ({ ...prev, category: e.target.value }))}
                data-testid="voice-confirm-category"
              >
                {EXPENSE_CATEGORIES.map(cat => (
                  <option key={cat} value={cat}>{localizeCategory(t, cat)}</option>
                ))}
              </select>
            </div>

            <div className="form-group-item">
              <label className="form-label-title">{t('voice.fieldDate')}</label>
              <input
                type="date"
                className="form-input-control"
                value={draft.dueDate}
                onChange={(e) => setDraft(prev => ({ ...prev, dueDate: e.target.value }))}
                required
                data-testid="voice-confirm-date"
              />
            </div>

            <div className="form-group-item">
              <label className="form-label-title">{t('voice.fieldStatus')}</label>
              <select
                className="form-input-control"
                value={draft.status}
                onChange={(e) => setDraft(prev => ({ ...prev, status: e.target.value }))}
              >
                <option value="paid">{t('statuses.paid')}</option>
                <option value="unpaid">{t('statuses.unpaid')}</option>
              </select>
            </div>

            <div className="form-group-item">
              <label className="form-label-title">{t('voice.fieldLanguage')}</label>
              <input
                type="text"
                className="form-input-control"
                value={(() => {
                  const rawLang = draft.languageUsed || speechLang;
                  const label = rawLang === 'mixed'
                    ? t('voice.mixedLabel')
                    : String(rawLang).startsWith('kn')
                      ? t('voice.kannadaLabel')
                      : t('voice.englishLabel');
                  return `${label} · ${draft.currency || 'INR'}`;
                })()}
                readOnly
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => { setDraft(null); setTranscript(''); setSaveError(''); }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <RotateCcw size={14} />
              <span>{t('voice.reRecordBtn')}</span>
            </button>
            {onCancel && (
              <button type="button" className="btn-secondary" onClick={onCancel}>
                {t('common.cancel')}
              </button>
            )}
            <button type="submit" className="btn-primary" data-testid="voice-confirm-save-btn">
              {t('voice.saveConfirmedBtn')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
