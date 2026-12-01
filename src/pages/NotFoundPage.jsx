import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Background3D } from '../components/common/Background3D.jsx';
import { Compass, Home, LogIn, ArrowLeft, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { checkIsAdmin } from '../App.jsx';
import { navigationTracker } from '../services/navigationTracker.js';

export function NotFoundPage() {
  const navigate = useNavigate();
  const { user } = useApp();

  const isAuthenticated = Boolean(user && user.isAuthenticated);
  const isAdmin = checkIsAdmin(user);
  const fallbackRoute = isAuthenticated ? (isAdmin ? '/admin' : '/dashboard') : '/login';

  return (
    <div className="user-portal-root" style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#E9EEF3',
      position: 'relative',
      padding: '24px',
      overflow: 'hidden',
      color: '#172033',
      fontFamily: "'Inter', sans-serif"
    }}>
      <Background3D />

      <div style={{
        position: 'relative',
        zIndex: 10,
        maxWidth: 500,
        width: '100%',
        background: '#E9EEF3',
        border: '1px solid #DCE4EB',
        borderRadius: 22,
        padding: '40px 32px',
        textAlign: 'center',
        boxShadow: '6px 6px 14px rgba(163, 177, 198, 0.35), -6px -6px 14px rgba(255, 255, 255, 0.85)'
      }}>
        {/* Icon */}
        <div style={{
          width: 64,
          height: 64,
          margin: '0 auto 20px',
          borderRadius: 18,
          background: '#F1F5F9',
          border: '1px solid #DCE4EB',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: 'inset 3px 3px 7px rgba(163, 177, 198, 0.25), inset -3px -3px 7px rgba(255, 255, 255, 0.85)'
        }}>
          <Compass size={32} color="#059669" />
        </div>

        {/* 404 Pill */}
        <div className="badge badge-success" style={{ marginBottom: 16, letterSpacing: 0.8 }}>
          HTTP 404 • ROUTE UNRESOLVED
        </div>

        <h1 style={{
          fontSize: 28,
          fontWeight: 800,
          margin: '0 0 10px 0',
          letterSpacing: -0.5,
          color: '#172033'
        }}>
          Page Not Found
        </h1>

        <p style={{
          fontSize: 14,
          lineHeight: 1.6,
          color: '#64748B',
          margin: '0 0 28px 0'
        }}>
          The financial treasury destination or deep link you entered does not exist or has been relocated.
        </p>

        {/* Action Buttons */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {isAuthenticated ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate(fallbackRoute)}
              style={{ width: '100%', padding: '12px 18px' }}
            >
              {isAdmin ? <ShieldAlert size={16} /> : <Home size={16} />}
              <span>{isAdmin ? 'Return to Admin Portal' : 'Return to User Dashboard'}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate('/login')}
              style={{ width: '100%', padding: '12px 18px' }}
            >
              <LogIn size={16} />
              <span>Return to Login</span>
            </button>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={() => navigationTracker.goBack(navigate, fallbackRoute)}
            style={{ width: '100%', padding: '11px 18px' }}
          >
            <ArrowLeft size={16} />
            <span>Go Back</span>
          </button>
        </div>
      </div>
    </div>
  );
}
