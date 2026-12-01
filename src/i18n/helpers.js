export function localizeCategory(t, category) {
  if (!category) return t('categories.General', { defaultValue: 'General' });
  const key = `categories.${category}`;
  const translated = t(key, { defaultValue: '' });
  return translated || category;
}

export function localizeStatus(t, status) {
  if (!status) return '';
  const norm = String(status).toLowerCase().trim();
  return t(`statuses.${norm}`, { defaultValue: status });
}

export function localizeRecurring(t, freq) {
  if (!freq) return '';
  const norm = String(freq).toLowerCase().trim();
  return t(`recurring.${norm}`, { defaultValue: freq });
}

export function localizePriority(t, priority) {
  if (!priority) return '';
  const norm = String(priority).toLowerCase().trim();
  return t(`priority.${norm}`, { defaultValue: priority });
}

export function formatCurrencyForSpeech(text, language = 'en') {
  const str = String(text || '').trim();
  if (!str) return '';
  const isKn = String(language || '').toLowerCase().startsWith('kn');
  return str.replace(/₹\s*([0-9,]+(?:\.[0-9]+)?)/g, (_, num) => {
    const cleanNum = num.replace(/,/g, '');
    return isKn ? `${cleanNum} ರೂಪಾಯಿ ` : `${cleanNum} rupees `;
  });
}
