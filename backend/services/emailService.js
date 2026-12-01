import { Resend } from 'resend';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const PASSWORD_RECOVERY_ENABLED = process.env.ENABLE_PASSWORD_RECOVERY !== 'false';

let resendOverride = null;

export function isPasswordRecoveryEnabled() {
  if (process.env.ENABLE_PASSWORD_RECOVERY !== undefined) {
    return process.env.ENABLE_PASSWORD_RECOVERY !== 'false';
  }
  return PASSWORD_RECOVERY_ENABLED;
}

export function isResendConfigured() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  return Boolean(apiKey);
}

export function getFromEmail() {
  return (process.env.RESEND_FROM_EMAIL || 'FinSight <onboarding@resend.dev>').trim();
}

export function setResendClientForTesting(client) {
  resendOverride = client || null;
}

function getResendClient() {
  if (resendOverride) return resendOverride;
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('RESEND_API_KEY is missing. Configure RESEND_API_KEY in your environment.');
  }
  return new Resend(apiKey);
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPasswordResetHtml({ resetUrl, recipientName = 'FinSight User' }) {
  const safeName = escapeHtml(recipientName);
  const safeUrl = escapeHtml(resetUrl);

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Reset Your FinSight Password</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f7fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#172033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;box-shadow:0 8px 24px rgba(15,23,42,0.06);">
          <tr>
            <td style="padding:28px 32px 20px;background:linear-gradient(135deg,#059669 0%,#10b981 100%);color:#ffffff;">
              <div style="font-size:20px;font-weight:800;letter-spacing:-0.3px;">FinSight</div>
              <div style="font-size:12px;opacity:0.9;margin-top:4px;">Uncertain Income Planner · Account Security</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 12px;font-size:22px;font-weight:700;color:#0f172a;">Reset your password</h1>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
                Hello ${safeName},
              </p>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#334155;">
                We received a request to reset the password for your FinSight account. Click the button below to choose a new password.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                <tr>
                  <td align="center" style="border-radius:10px;background-color:#059669;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">
                      Reset Password
                    </a>
                  </td>
                </tr>
              </table>
              <div style="margin:0 0 20px;padding:12px 14px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:13px;line-height:1.5;color:#475569;">
                <strong style="color:#0f172a;">Security Notice:</strong> This password reset link is single-use and expires in <strong>15 minutes</strong>.
              </div>
              <p style="margin:0 0 10px;font-size:13px;line-height:1.5;color:#64748b;">
                If the button does not work, copy and paste this URL into your browser:
              </p>
              <p style="margin:0 0 22px;font-size:12px;line-height:1.5;word-break:break-all;color:#0284c7;">
                <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#0284c7;text-decoration:underline;">${safeUrl}</a>
              </p>
              <hr style="border:none;border-top:1px solid #e2e8f0;margin:22px 0;" />
              <p style="margin:0;font-size:12.5px;line-height:1.5;color:#64748b;">
                If you did not request a password reset, you can safely ignore this email—your current password will remain unchanged.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

export async function sendPasswordResetEmail({ to, resetUrl, recipientName = 'FinSight User' }) {
  if (!isPasswordRecoveryEnabled()) {
    return {
      success: false,
      disabled: true,
      reason: 'Password recovery is temporarily unavailable. Please try again later.'
    };
  }

  if (!to || !resetUrl) {
    throw new Error('Recipient email and reset URL are required.');
  }

  const resend = getResendClient();
  const from = getFromEmail();

  const text = [
    `Hello ${recipientName},`,
    '',
    'We received a request to reset your FinSight account password.',
    'Open the link below to set a new password (valid for 15 minutes, single-use):',
    '',
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email.'
  ].join('\n');

  const { data, error } = await resend.emails.send({
    from,
    to: [to],
    subject: 'Reset your FinSight password',
    html: buildPasswordResetHtml({ resetUrl, recipientName }),
    text
  });

  if (error) {
    const err = new Error(error.message || 'Resend failed to deliver password reset email.');
    err.statusCode = error.statusCode || 502;
    throw err;
  }

  return {
    success: true,
    provider: 'resend',
    id: data?.id || null
  };
}

export async function sendPasswordRecoveryEmail({ toEmail, recoveryLink, recipientName }) {
  return sendPasswordResetEmail({
    to: toEmail,
    resetUrl: recoveryLink,
    recipientName
  });
}

export default {
  PASSWORD_RECOVERY_ENABLED,
  isPasswordRecoveryEnabled,
  isResendConfigured,
  getFromEmail,
  setResendClientForTesting,
  buildPasswordResetHtml,
  sendPasswordResetEmail,
  sendPasswordRecoveryEmail
};
