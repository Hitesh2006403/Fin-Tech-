/**
 * Legacy compatibility barrel for email delivery.
 * Delegates all transactional password recovery emails to Resend in ./services/emailService.js.
 */
export {
  PASSWORD_RECOVERY_ENABLED,
  isPasswordRecoveryEnabled,
  isResendConfigured,
  getFromEmail,
  setResendClientForTesting,
  buildPasswordResetHtml,
  sendPasswordResetEmail,
  sendPasswordRecoveryEmail,
  default
} from './services/emailService.js';
