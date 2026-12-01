/**
 * FinSight Isomorphic Bilingual Localization Engine (en-IN & kn-IN)
 * Powers localized backend notifications, financial insights, and validation messages.
 */

export const SUPPORTED_LANGUAGES = ['en', 'kn'];

export function normalizeLanguage(rawLang) {
  const clean = String(rawLang || '').trim().toLowerCase();
  if (clean === 'kn' || clean.startsWith('kn-') || clean.startsWith('kn_') || clean === 'kannada') {
    return 'kn';
  }
  return 'en';
}

export function isWithinQuietHours(prefs = {}, nowDate = new Date()) {
  const start = String(prefs?.quietHoursStart || '').trim();
  const end = String(prefs?.quietHoursEnd || '').trim();
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return false;

  const hh = String(nowDate.getHours()).padStart(2, '0');
  const mm = String(nowDate.getMinutes()).padStart(2, '0');
  const current = `${hh}:${mm}`;

  if (start <= end) {
    return current >= start && current <= end;
  }
  // Overnight quiet hours (e.g. 22:00 to 07:00)
  return current >= start || current <= end;
}

export function getLocalizedInsightsCopy(lang = 'en') {
  const isKn = normalizeLanguage(lang) === 'kn';
  return {
    overdueTitle: isKn ? 'ತಕ್ಷಣದ ಗಮನ ಅಗತ್ಯ' : 'Immediate Action Required',
    overdueMessage: ({ overdueFmt }) => isKn
      ? `ನೀವು ಒಟ್ಟು ${overdueFmt} ಬಾಕಿ ಮೀರಿದ ಪಾವತಿಗಳನ್ನು ಹೊಂದಿದ್ದೀರಿ. ದಂಡವನ್ನು ತಪ್ಪಿಸಲು ತಕ್ಷಣ ಪಾವತಿಸಿ.`
      : `You have overdue commitments totaling ${overdueFmt}. Settle immediately to avoid penalties.`,
    shortageTitle: isKn ? 'ಮುಂದಿನ ನಗದು ಕೊರತೆ ಮುನ್ಸೂಚನೆ' : 'Projected Cash Shortage',
    shortageMessage: ({ date }) => isKn
      ? `${date} ರಂದು ನಿಮ್ಮ ಬ್ಯಾಲೆನ್ಸ್ ಕೊರತೆಗೆ ಇಳಿಯುವ ಸಾಧ್ಯತೆಯಿದೆ. ಅನಿವಾರ್ಯವಲ್ಲದ ಬಿಲ್‌ಗಳನ್ನು ಮುಂದೂಡಿ ಅಥವಾ ಕ್ಲೈಂಟ್ ಪಾವತಿಗಳನ್ನು ಶೀಘ್ರಗೊಳಿಸಿ.`
      : `Your balance is projected to fall into deficit on ${date}. Delay non-essential bills or expedite client invoices.`,
    bufferWarningTitle: isKn ? 'ಸುರಕ್ಷತಾ ಮೀಸಲು ಎಚ್ಚರಿಕೆ' : 'Buffer Warning',
    bufferWarningMessage: ({ bufferFmt, date }) => isKn
      ? `${date} ರಂದು ನಿಮ್ಮ ಬ್ಯಾಲೆನ್ಸ್ ${bufferFmt} ಸುರಕ್ಷತಾ ಮೀಸಲಿಗಿಂತ ಕೆಳಗಿಳಿಯಬಹುದು.`
      : `Your balance may fall below your ${bufferFmt} safety buffer on ${date}.`,
    nextPayoutTitle: isKn ? 'ಮುಂದಿನ ದೃಢೀಕೃತ ಆದಾಯ' : 'Next Confirmed Payout',
    nextPayoutMessage: ({ amtFmt, title, date }) => isKn
      ? `${date} ರಂದು "${title}" ಮೂಲಕ ${amtFmt} ಆದಾಯ ಬರುವ ನಿರೀಕ್ಷೆಯಿದೆ.`
      : `${amtFmt} from ${title} expected on ${date}.`,
    alertOverdrawnTitle: isKn ? 'ಖಾತೆ ಕೊರತೆ' : 'Account Overdrawn',
    alertOverdrawnDesc: ({ amtFmt }) => isKn
      ? `${amtFmt} ತಕ್ಷಣದ ಕೊರತೆಯಿದೆ. ನಿಮ್ಮ ವೆಚ್ಚಗಳನ್ನು ತಕ್ಷಣ ಪರಿಶೀಲಿಸಿ.`
      : `Immediate shortfall of ${amtFmt}. Review expenses immediately.`,
    alertOverdueTitle: isKn ? 'ಬಾಕಿ ಮೀರಿದ ಪಾವತಿ ಅಗತ್ಯವಿದೆ' : 'Overdue Payment Required',
    alertOverdueDesc: ({ title, amtFmt, date }) => isKn
      ? `"${title}" (${amtFmt}) ಪಾವತಿಯು ${date} ರಂದೇ ಬಾಕಿ ಮೀರಿದೆ.`
      : `${title} (${amtFmt}) was due on ${date}.`,
    alertShortageTitle: isKn ? 'ನಗದು ಕೊರತೆ ಮುನ್ಸೂಚನೆ' : 'Projected Cash Deficit',
    alertShortageDesc: ({ date }) => isKn
      ? `${date} ರಂದು ಕೊರತೆ ಸಂಭವಿಸುವ ಸಾಧ್ಯತೆ ಇದೆ. ವಿಳಂಬ ಸಿಮ್ಯುಲೇಟರ್ ಬಳಸಿ ಪರೀಕ್ಷಿಸಿ.`
      : `Deficit projected on ${date}. Simulate payment delays to test survival.`,
    alertDue7Title: ({ count }) => isKn
      ? `ಮುಂದಿನ 7 ದಿನಗಳಲ್ಲಿ ${count} ಬಿಲ್‌ಗಳು ಬಾಕಿ ಇವೆ`
      : `${count} Bills Due in 7 Days`,
    alertDue7Desc: ({ amtFmt }) => isKn
      ? `ಒಟ್ಟು ${amtFmt} ಪಾವತಿ ಬಾಕಿ ಇದೆ. ಖರ್ಚು ಮಾಡುವ ಮೊದಲು ಸುರಕ್ಷಿತ ಖರ್ಚು ಮಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.`
      : `Total ${amtFmt} due. Check Safe-to-Spend before making discretionary purchases.`,
    alertBufferTitle: isKn ? 'ಸುರಕ್ಷತಾ ಮೀಸಲು ಇಳಿಕೆ' : 'Safety Buffer Depletion',
    alertBufferDesc: ({ bufferFmt, date }) => isKn
      ? `${date} ರಂದು ನಿಮ್ಮ ಮೀಸಲು ಹಣವು ${bufferFmt} ಮಿತಿಗಿಂತ ಕೆಳಗೆ ಹೋಗುತ್ತದೆ.`
      : `Reserves dip below ${bufferFmt} safety threshold on ${date}.`,
    alertLeanOnTrackTitle: isKn ? 'ಸಂಕಷ್ಟ-ವಾರದ ಉಳಿತಾಯ ಸ್ಥಿರವಾಗಿದೆ' : 'Lean-Week Savings on Track',
    alertLeanOnTrackDesc: isKn
      ? 'ನಿಮ್ಮ ಮೀಸಲು ನಿಧಿ ಆರೋಗ್ಯಕರವಾಗಿದೆ. ಹೆಚ್ಚುವರಿ ಹಣವನ್ನು ತುರ್ತು ನಿಧಿಗೆ ಸೇರಿಸಲು ಪರಿಗಣಿಸಿ.'
      : 'Your reserves are healthy. Consider allocating extra surplus into your emergency buffer.'
  };
}

export function getLocalizedNotificationsCopy(lang = 'en') {
  const isKn = normalizeLanguage(lang) === 'kn';
  return {
    overdueBillTitle: ({ title }) => isKn ? `ಬಾಕಿ ಮೀರಿದ ಬಿಲ್: ${title}` : `Overdue Bill: ${title}`,
    overdueBillDesc: ({ title, amtFmt, date, days }) => isKn
      ? `${date} ರಂದು ಪಾವತಿಸಬೇಕಿದ್ದ "${title}" (${amtFmt}) ಬಿಲ್ ${days} ದಿನ ವಿಳಂಬವಾಗಿದೆ.`
      : `${title} of ${amtFmt} was due on ${date} (${days} day${days === 1 ? '' : 's'} overdue).`,
    billDueTodayTitle: ({ title }) => isKn ? `ಇಂದು ಪಾವತಿಸಬೇಕಾದ ಬಿಲ್: ${title}` : `Bill Due Today: ${title}`,
    billDueTodayDesc: ({ title, amtFmt, date }) => isKn
      ? `"${title}" (${amtFmt}) ಬಿಲ್ ಇಂದು (${date}) ಪಾವತಿಸಬೇಕಾಗಿದೆ.`
      : `${title} of ${amtFmt} is due today (${date}).`,
    billDueSoonTitle: ({ days }) => isKn
      ? `${days} ದಿನಗಳಲ್ಲಿ ಬಿಲ್ ಬಾಕಿ ಇದೆ`
      : `Bill Due in ${days} Day${days === 1 ? '' : 's'}`,
    billDueSoonDesc: ({ title, amtFmt, date }) => isKn
      ? `"${title}" (${amtFmt}) ಬಿಲ್ ಪಾವತಿ ದಿನಾಂಕ ${date} ಆಗಿದೆ.`
      : `${title} of ${amtFmt} is due on ${date}.`,
    overdueIncomeTitle: ({ title }) => isKn ? `ಬಾಕಿ ಮೀರಿದ ಆದಾಯ: ${title}` : `Overdue Income: ${title}`,
    overdueIncomeDesc: ({ amtFmt, date, days }) => isKn
      ? `${date} ರಂದು ಬರಬೇಕಿದ್ದ ${amtFmt} ಆದಾಯ ${days} ದಿನ ವಿಳಂಬವಾಗಿದೆ. ಕ್ಲೈಂಟ್‌ಗೆ ನೆನಪಿಸಿ ಅಥವಾ ವಿಳಂಬ ಸಿಮ್ಯುಲೇಟರ್ ಬಳಸಿ.`
      : `Expected ${amtFmt} on ${date} (${days} day${days === 1 ? '' : 's'} overdue). Follow up or simulate delay.`,
    confirmedIncomeSoonTitle: isKn ? 'ದೃಢೀಕೃತ ಇನ್‌ವಾಯ್ಸ್ ಶೀಘ್ರದಲ್ಲಿ ಬರಲಿದೆ' : 'Confirmed Invoice Approaching',
    confirmedIncomeSoonDesc: ({ title, amtFmt, date }) => isKn
      ? `${date} ರಂದು "${title}" (${amtFmt}) ಆದಾಯ ಬರುವ ನಿರೀಕ್ಷೆಯಿದೆ.`
      : `${title} (${amtFmt}) expected on ${date}. Track in Delay Simulator.`,
    leanSavingsTitle: isKn ? 'ಸಂಕಷ್ಟ-ವಾರದ ಉಳಿತಾಯ ನವೀಕರಣ' : 'Lean-Week Savings Update',
    leanSavingsDesc: ({ reserveFmt, pct, weeks, targetFmt, weeklyFmt }) => isKn
      ? `ನಿಮ್ಮ ತುರ್ತು ಮೀಸಲು ${reserveFmt} ಆಗಿದೆ (${weeks}-ವಾರದ ಗುರಿ ${targetFmt} ರಲ್ಲಿ ${pct}% ಪೂರ್ಣಗೊಂಡಿದೆ). ವಾರದ ಅಗತ್ಯ: ${weeklyFmt}.`
      : `Your designated reserve is ${reserveFmt} (${pct}% of your ${weeks}-week target of ${targetFmt}). Required: ${weeklyFmt}/week.`,
    dailyLimitRemainingTitle: isKn ? 'ದೈನಂದಿನ ಖರ್ಚಿನ ಮಿತಿ ಎಚ್ಚರಿಕೆ' : 'Daily Spending Limit Status',
    dailyLimitRemainingDesc: ({ limitFmt, remFmt }) => isKn
      ? `ನಿಮ್ಮ ದೈನಂದಿನ ಖರ್ಚಿನ ಮಿತಿ ${limitFmt}. ಇನ್ನೂ ${remFmt} ಉಳಿದಿದೆ.`
      : `Your daily spending limit is ${limitFmt}. You have ${remFmt} remaining.`,
    dailyLimitExceededTitle: isKn ? 'ದೈನಂದಿನ ಖರ್ಚಿನ ಮಿತಿ ಮೀರಿದೆ' : 'Daily Spending Limit Exceeded',
    dailyLimitExceededDesc: ({ limitFmt, spentFmt, overFmt }) => isKn
      ? `ಇಂದಿನ ವೆಚ್ಚ ${spentFmt} ಆಗಿದ್ದು, ನಿಮ್ಮ ದೈನಂದಿನ ಮಿತಿ ${limitFmt} ಕ್ಕಿಂತ ${overFmt} ಹೆಚ್ಚಾಗಿದೆ.`
      : `Today's spend of ${spentFmt} exceeded your daily limit of ${limitFmt} by ${overFmt}.`,
    monthlyBudgetWarningTitle: isKn ? 'ತಿಂಗಳ ಖರ್ಚಿನ ಬಜೆಟ್ ಎಚ್ಚರಿಕೆ' : 'Monthly Budget Warning',
    monthlyBudgetWarningDesc: ({ spentFmt, budgetFmt, pct }) => isKn
      ? `ಈ ತಿಂಗಳ ಖರ್ಚು ${spentFmt} ತಲುಪಿದೆ — ನಿಮ್ಮ ತಿಂಗಳ ಮಿತಿ ${budgetFmt} ರಲ್ಲಿ ${pct}% ಬಳಸಲಾಗಿದೆ.`
      : `This month's paid spend reached ${spentFmt} (${pct}% of your ${budgetFmt} monthly budget limit).`,
    unusualSpendTitle: isKn ? 'ಅಸಾಮಾನ್ಯ ವೆಚ್ಚ ಪತ್ತೆಯಾಗಿದೆ' : 'Unusual Spending Detected',
    unusualSpendDesc: ({ title, amtFmt, avgFmt }) => isKn
      ? `"${title}" ವೆಚ್ಚ (${amtFmt}) ನಿಮ್ಮ ಸಾಮಾನ್ಯ ಸರಾಸರಿ ವೆಚ್ಚ (${avgFmt}) ಕ್ಕಿಂತ ಗಮನಾರ್ಹವಾಗಿ ಹೆಚ್ಚಿದೆ.`
      : `"${title}" (${amtFmt}) is significantly higher than your typical expense average (${avgFmt}).`,
    cashFlowWarningTitle: isKn ? 'ಕಡಿಮೆ ಬ್ಯಾಲೆನ್ಸ್ / ನಗದು ಹರಿವು ಎಚ್ಚರಿಕೆ' : 'Low Balance & Cash-Flow Warning',
    cashFlowWarningDesc: ({ cashFmt, thresholdFmt }) => isKn
      ? `ನಿಮ್ಮ ಲಭ್ಯ ನಗದು (${cashFmt}) ಕನಿಷ್ಠ ಎಚ್ಚರಿಕೆ ಮಿತಿ (${thresholdFmt}) ಗಿಂತ ಕಡಿಮೆಯಾಗಿದೆ.`
      : `Your available cash (${cashFmt}) is below your alert threshold (${thresholdFmt}).`,
    morningSummaryTitle: isKn ? 'ಬೆಳಗಿನ ಬಜೆಟ್ ಸಾರಾಂಶ' : 'Morning Budget Summary',
    morningSummaryDesc: ({ cashFmt, safeFmt, dueCount }) => isKn
      ? `ಲಭ್ಯ ನಗದು: ${cashFmt} · ಇಂದು ಸುರಕ್ಷಿತ ಖರ್ಚು ಮಿತಿ: ${safeFmt} · ಪಾವತಿಸಬೇಕಾದ ಬಿಲ್‌ಗಳು: ${dueCount}.`
      : `Available cash: ${cashFmt} · Safe-to-Spend today: ${safeFmt} · Unpaid bills ahead: ${dueCount}.`,
    nightlySummaryTitle: isKn ? 'ರಾತ್ರಿಯ ಖರ್ಚು ಸಾರಾಂಶ' : 'Nightly Spending Summary',
    nightlySummaryDesc: ({ todayFmt, monthFmt, txCount }) => isKn
      ? `ಇಂದಿನ ಪಾವತಿಸಿದ ಖರ್ಚು: ${todayFmt} (${txCount} ವಹಿವಾಟುಗಳು) · ಈ ತಿಂಗಳ ಒಟ್ಟು ಖರ್ಚು: ${monthFmt}.`
      : `Today's paid spend: ${todayFmt} (${txCount} transaction${txCount === 1 ? '' : 's'}) · Month-to-date spend: ${monthFmt}.`
  };
}
