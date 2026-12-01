import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  Loader2,
  KeyRound,
  ArrowLeft
} from 'lucide-react';
import { Background3D } from '../components/common/Background3D.jsx';
import { LanguageSwitcher } from '../components/common/LanguageSwitcher.jsx';
import { supabase, isSupabaseConfigured } from '../services/supabaseClient.js';
import { authService } from '../services/authService.js';

export function UpdatePasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  // Verification & Form State
  // status: 'verifying' | 'ready' | 'success' | 'invalid'
  const [status, setStatus] = useState('verifying');
  const [errorMessage, setErrorMessage] = useState(null);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryToken, setRecoveryToken] = useState(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  // Password strength calculation
  const getPasswordStrength = (pass) => {
    if (!pass) return { score: 0, label: 'Empty', color: '#64748B' };
    let score = 0;
    if (pass.length >= 8) score += 1;
    if (/[A-Z]/.test(pass)) score += 1;
    if (/[0-9]/.test(pass)) score += 1;
    if (/[^A-Za-z0-9]/.test(pass)) score += 1;

    if (score <= 1) return { score: 1, label: 'Weak', color: '#EF4444' };
    if (score === 2) return { score: 2, label: 'Fair', color: '#F59E0B' };
    if (score === 3) return { score: 3, label: 'Good', color: '#3B82F6' };
    return { score: 4, label: 'Strong', color: '#10B981' };
  };

  const passwordStrength = getPasswordStrength(password);
  const passwordsMatch = Boolean(password && confirmPassword && password === confirmPassword);
  const passwordMismatch = Boolean(confirmPassword && password !== confirmPassword);

  // 1. Process Recovery Token from URL hash, search params, or Supabase Auth session
  useEffect(() => {
    let authSubscription = null;
    let isCancelled = false;

    async function processRecoveryFlow() {
      // Check for error in hash or search query
      const hash = window.location.hash || '';
      const search = window.location.search || '';

      if (hash.includes('error=') || search.includes('error=')) {
        const params = new URLSearchParams(hash.replace(/^#/, '') || search.replace(/^\?/, ''));
        const desc = params.get('error_description') || params.get('error') || 'Recovery link has expired or is invalid.';
        if (!isCancelled) {
          setErrorMessage(decodeURIComponent(desc.replace(/\+/g, ' ')));
          setStatus('invalid');
        }
        return;
      }

      // Check for direct recovery token in query string (?token=...)
      if (search.includes('token=')) {
        const queryParams = new URLSearchParams(search);
        const token = queryParams.get('token');
        const email = queryParams.get('email');
        if (token) {
          const check = await authService.verifyResetToken(token);
          if (!isCancelled) {
            if (check.valid) {
              setRecoveryToken(token);
              if (email) setRecoveryEmail(decodeURIComponent(email));
              setStatus('ready');
              cleanUrl();
            } else {
              setErrorMessage(check.error || 'This recovery link is invalid or has expired. Please request a new recovery email.');
              setStatus('invalid');
            }
          }
          return;
        }
      }

      // Check for PKCE code in query string
      if (search.includes('code=') && isSupabaseConfigured && supabase) {
        const queryParams = new URLSearchParams(search);
        const code = queryParams.get('code');
        if (code) {
          try {
            const { data, error } = await supabase.auth.exchangeCodeForSession(code);
            if (!error && data?.session) {
              if (!isCancelled) {
                setRecoveryToken(data.session.access_token);
                setRecoveryEmail(data.session.user?.email || '');
                setStatus('ready');
                cleanUrl();
              }
              return;
            }
          } catch (codeErr) {
            console.warn('PKCE exchange notice:', codeErr);
          }
        }
      }

      // Listen to Supabase Auth state change (detects PASSWORD_RECOVERY event)
      if (isSupabaseConfigured && supabase) {
        const { data: sub } = supabase.auth.onAuthStateChange(async (event, session) => {
          if (isCancelled) return;

          if (event === 'PASSWORD_RECOVERY' || (session && session.user)) {
            setRecoveryToken(session?.access_token || null);
            setRecoveryEmail(session?.user?.email || '');
            setStatus('ready');
            cleanUrl();
          }
        });
        authSubscription = sub?.subscription;

        // Also check if an active recovery session already exists
        try {
          const { data: { session }, error } = await supabase.auth.getSession();
          if (!error && session?.user) {
            if (!isCancelled) {
              setRecoveryToken(session.access_token);
              setRecoveryEmail(session.user.email || '');
              setStatus('ready');
              cleanUrl();
              return;
            }
          }
        } catch (sessErr) {
          console.warn('Session check notice:', sessErr);
        }
      }

      // Check direct hash parameters (implicit recovery flow: #access_token=...&type=recovery)
      if (hash.includes('access_token=')) {
        const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
        const token = hashParams.get('access_token');
        const type = hashParams.get('type');

        if (token && (type === 'recovery' || !type)) {
          if (!isCancelled) {
            setRecoveryToken(token);
            setStatus('ready');
            cleanUrl();
          }
          return;
        }
      }

      // If no valid tokens after short delay, transition out of verifying state
      setTimeout(() => {
        if (!isCancelled) {
          setStatus(prev => {
            if (prev === 'verifying') {
              setErrorMessage('No valid password recovery token was found. Your recovery link may have expired or already been used.');
              return 'invalid';
            }
            return prev;
          });
        }
      }, isSupabaseConfigured && supabase ? 1800 : 150);
    }

    function cleanUrl() {
      try {
        if (typeof window !== 'undefined' && window.history?.replaceState) {
          window.history.replaceState(null, '', window.location.pathname);
        }
      } catch (e) {
        // Safe fallback
      }
    }

    processRecoveryFlow();

    return () => {
      isCancelled = true;
      if (authSubscription?.unsubscribe) {
        authSubscription.unsubscribe();
      }
    };
  }, []);

  // 2. Handle New Password Submission
  const handleSubmitNewPassword = async (e) => {
    e.preventDefault();
    setSubmitError(null);

    if (!password || password.length < 8) {
      setSubmitError('Password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setSubmitError('Passwords do not match. Please ensure both fields are identical.');
      return;
    }

    setSubmitting(true);

    try {
      await authService.updatePassword({
        password,
        confirmPassword,
        email: recoveryEmail,
        recoveryToken
      });

      setStatus('success');
    } catch (err) {
      console.error('Password update failure:', err);
      setSubmitError(err.message || 'Failed to update password. Your recovery link may have expired. Please request a new link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '32px 16px',
      position: 'relative',
      background: '#E9EEF3'
    }} className="user-portal-root">
      <Background3D />

      <div style={{
        width: '100%',
        maxWidth: 460,
        background: '#E9EEF3',
        border: '1px solid #DCE4EB',
        borderRadius: 22,
        boxShadow: '6px 6px 14px rgba(163, 177, 198, 0.35), -6px -6px 14px rgba(255, 255, 255, 0.85)',
        padding: '36px 32px',
        position: 'relative',
        zIndex: 10
      }}>

        {/* Brand Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: 'linear-gradient(135deg, #059669 0%, #10B981 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '4px 4px 10px rgba(5, 150, 105, 0.25), -2px -2px 6px rgba(255, 255, 255, 0.8)'
            }}>
              <KeyRound size={22} color="#FFFFFF" />
            </div>
            <div>
              <div style={{ fontSize: 19, fontWeight: 800, color: '#172033', letterSpacing: -0.3 }}>
                FinSight
              </div>
              <div style={{ fontSize: 11.5, color: '#64748B', fontWeight: 500 }}>
                {t('updatePassword.title')}
              </div>
            </div>
          </div>
          <LanguageSwitcher showIcon={false} />
        </div>

        {/* STATE 1: Verifying Recovery Link */}
        {status === 'verifying' && (
          <div style={{ textAlign: 'center', padding: '30px 10px' }}>
            <div style={{
              width: 44,
              height: 44,
              border: '3px solid rgba(5, 150, 105, 0.2)',
              borderTopColor: '#059669',
              borderRadius: '50%',
              margin: '0 auto 16px',
              animation: 'spin 0.8s linear infinite'
            }} />
            <h2 style={{ fontSize: 17, fontWeight: 700, color: '#172033', margin: '0 0 6px 0' }}>
              {t('updatePassword.verifyingToken')}
            </h2>
            <p style={{ fontSize: 13, color: '#64748B', margin: 0, lineHeight: 1.5 }}>
              {t('updatePassword.subtitle')}
            </p>
          </div>
        )}

        {/* STATE 2: Form Ready for New Password */}
        {status === 'ready' && (
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 800, color: '#172033', margin: '0 0 6px 0', letterSpacing: -0.4 }}>
              {t('updatePassword.title')}
            </h1>
            <p style={{ fontSize: 13.5, color: '#64748B', margin: '0 0 22px 0', lineHeight: 1.5 }}>
              {recoveryEmail ? (
                <><strong style={{ color: '#059669' }}>{recoveryEmail}</strong> — {t('updatePassword.subtitle')}</>
              ) : (
                t('updatePassword.subtitle')
              )}
            </p>

            {submitError && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.14)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                borderRadius: 12,
                padding: '12px 14px',
                marginBottom: 18,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                color: '#B91C1C',
                fontSize: 13,
                lineHeight: 1.45
              }}>
                <AlertCircle size={18} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>{submitError}</div>
              </div>
            )}

            <form onSubmit={handleSubmitNewPassword} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* New Password Field */}
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#172033', marginBottom: 6 }}>
                  {t('updatePassword.newPassword')}
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={16} color="#64748B" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('auth.minPasswordLen')}
                    required
                    style={{
                      width: '100%',
                      padding: '11px 40px 11px 40px',
                      background: '#E9EEF3',
                      border: '1px solid #D5DEE7',
                      boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.35), inset -2px -2px 5px rgba(255, 255, 255, 0.85)',
                      borderRadius: 10,
                      color: '#172033',
                      fontSize: 13.5,
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#64748B',
                      cursor: 'pointer',
                      padding: 4
                    }}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {/* Password Strength Meter */}
                {password && (
                  <div style={{ marginTop: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                      <span style={{ color: '#64748B' }}>Strength:</span>
                      <span style={{ color: passwordStrength.color, fontWeight: 700 }}>{passwordStrength.label}</span>
                    </div>
                    <div style={{ height: 4, width: '100%', background: '#DCE4EB', borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: `${(passwordStrength.score / 4) * 100}%`,
                        background: passwordStrength.color,
                        transition: 'all 0.3s ease'
                      }} />
                    </div>
                  </div>
                )}
              </div>

              {/* Confirm Password Field */}
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#172033', marginBottom: 6 }}>
                  {t('updatePassword.confirmNewPassword')}
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={16} color="#64748B" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t('updatePassword.confirmNewPassword')}
                    required
                    style={{
                      width: '100%',
                      padding: '11px 40px 11px 40px',
                      background: '#E9EEF3',
                      border: passwordMismatch
                        ? '1px solid #EF4444'
                        : passwordsMatch
                        ? '1px solid #10B981'
                        : '1px solid #D5DEE7',
                      boxShadow: 'inset 2px 2px 5px rgba(163, 177, 198, 0.35), inset -2px -2px 5px rgba(255, 255, 255, 0.85)',
                      borderRadius: 10,
                      color: '#172033',
                      fontSize: 13.5,
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#64748B',
                      cursor: 'pointer',
                      padding: 4
                    }}
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {passwordMismatch && (
                  <div style={{ fontSize: 11.5, color: '#EF4444', marginTop: 4 }}>
                    {t('auth.passwordMismatch')}
                  </div>
                )}
                {passwordsMatch && (
                  <div style={{ fontSize: 11.5, color: '#10B981', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <ShieldCheck size={13} />
                    ✓
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting || !passwordsMatch || password.length < 8}
                style={{
                  width: '100%',
                  padding: '12px 18px',
                  marginTop: 6,
                  background: 'linear-gradient(135deg, #0284C7 0%, #2563EB 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: 10,
                  color: '#FFFFFF',
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: submitting || !passwordsMatch || password.length < 8 ? 'not-allowed' : 'pointer',
                  opacity: submitting || !passwordsMatch || password.length < 8 ? 0.6 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxShadow: '0 4px 18px rgba(37, 99, 235, 0.35)',
                  transition: 'all 0.15s ease'
                }}
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} style={{ animation: 'spin 0.8s linear infinite' }} />
                    <span>{t('updatePassword.updating')}</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck size={17} />
                    <span>{t('updatePassword.updateBtn')}</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
          </div>
        )}

        {/* STATE 3: Success Screen */}
        {status === 'success' && (
          <div style={{ textAlign: 'center', padding: '16px 8px' }}>
            <div style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              background: 'rgba(16, 185, 129, 0.18)',
              color: '#10B981',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              boxShadow: '0 0 25px rgba(16, 185, 129, 0.3)'
            }}>
              <CheckCircle2 size={28} />
            </div>

            <h2 style={{ fontSize: 22, fontWeight: 800, color: '#172033', margin: '0 0 8px 0' }}>
              {t('updatePassword.successTitle')}
            </h2>
            <p style={{ fontSize: 13.5, color: '#64748B', margin: '0 0 24px 0', lineHeight: 1.55 }}>
              {t('updatePassword.successMsg')}
            </p>

            <button
              type="button"
              onClick={() => navigate('/login')}
              style={{
                width: '100%',
                padding: '12px 18px',
                background: 'linear-gradient(135deg, #0284C7 0%, #2563EB 100%)',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                borderRadius: 10,
                color: '#FFFFFF',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                boxShadow: '0 4px 18px rgba(37, 99, 235, 0.35)'
              }}
            >
              <span>{t('updatePassword.backToLogin')}</span>
              <ArrowRight size={16} />
            </button>
          </div>
        )}

        {/* STATE 4: Invalid or Expired Token */}
        {status === 'invalid' && (
          <div style={{ textAlign: 'center', padding: '16px 8px' }}>
            <div style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              background: 'rgba(239, 68, 68, 0.18)',
              color: '#EF4444',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              boxShadow: '0 0 25px rgba(239, 68, 68, 0.25)'
            }}>
              <AlertCircle size={28} />
            </div>

            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#172033', margin: '0 0 8px 0' }}>
              {t('updatePassword.invalidOrExpired')}
            </h2>
            <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 24px 0', lineHeight: 1.55 }}>
              {errorMessage || t('updatePassword.invalidOrExpired')}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                onClick={() => navigate('/forgot-password')}
                style={{
                  width: '100%',
                  padding: '12px 18px',
                  background: 'linear-gradient(135deg, #0284C7 0%, #2563EB 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: 10,
                  color: '#FFFFFF',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxShadow: '0 4px 18px rgba(37, 99, 235, 0.35)'
                }}
              >
                <span>{t('updatePassword.requestNewLink')}</span>
                <ArrowRight size={15} />
              </button>

              <button
                type="button"
                onClick={() => navigate('/login')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#64748B',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 8
                }}
              >
                {t('updatePassword.backToLogin')}
              </button>
            </div>
          </div>
        )}

        {/* Footer Navigation */}
        <div style={{
          marginTop: 26,
          paddingTop: 18,
          borderTop: '1px solid #DCE4EB',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <button
            type="button"
            onClick={() => navigate('/login')}
            style={{
              background: 'none',
              border: 'none',
              color: '#64748B',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: 0
            }}
          >
            <ArrowLeft size={14} />
            <span>{t('updatePassword.backToLogin')}</span>
          </button>

          <span style={{ fontSize: 11.5, color: '#64748B' }}>
            &copy; {new Date().getFullYear()} FinSight Security
          </span>
        </div>
      </div>
    </div>
  );
}
