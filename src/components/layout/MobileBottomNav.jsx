import React from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Wallet,
  LineChart,
  Sparkles,
  Plus
} from 'lucide-react';

export function MobileBottomNav() {
  const {
    setActiveRoute,
    setQuickAddModalOpen
  } = useApp();

  const navigate = useNavigate();
  const location = useLocation();
  const p = location.pathname;

  const isOverview = p === '/dashboard' || p === '/';
  const isLedger = p.startsWith('/ledger') || ['/income', '/expenses', '/transactions', '/prioritization'].includes(p);
  const isForecast = p.startsWith('/forecast') || ['/simulator', '/safe-to-spend', '/savings'].includes(p);
  const isAdvisor = p.startsWith('/analyzer') || p.startsWith('/advisor');

  const handleNav = (path, id) => {
    navigate(path);
    if (setActiveRoute) setActiveRoute(id);
  };

  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
      {/* 1. Overview */}
      <button
        type="button"
        className={`mobile-nav-item ${isOverview ? 'active' : ''}`}
        onClick={() => handleNav('/dashboard', 'dashboard')}
      >
        <div className="mobile-nav-icon-wrap">
          <LayoutDashboard size={20} />
        </div>
        <span className="mobile-nav-label">Overview</span>
      </button>

      {/* 2. Cash & Ledger */}
      <button
        type="button"
        className={`mobile-nav-item ${isLedger ? 'active' : ''}`}
        onClick={() => handleNav('/ledger', 'ledger')}
      >
        <div className="mobile-nav-icon-wrap">
          <Wallet size={20} />
        </div>
        <span className="mobile-nav-label">Ledger</span>
      </button>

      {/* 3. Center Quick Add Elevated Button */}
      <div className="mobile-nav-center-action">
        <button
          type="button"
          className="mobile-center-add-btn"
          onClick={() => setQuickAddModalOpen(true)}
          aria-label="Add transaction"
        >
          <Plus size={22} strokeWidth={2.5} />
        </button>
      </div>

      {/* 4. Forecast & Simulator */}
      <button
        type="button"
        className={`mobile-nav-item ${isForecast ? 'active' : ''}`}
        onClick={() => handleNav('/forecast', 'forecast')}
      >
        <div className="mobile-nav-icon-wrap">
          <LineChart size={20} />
        </div>
        <span className="mobile-nav-label">Forecast</span>
      </button>

      {/* 5. AI Advisor */}
      <button
        type="button"
        className={`mobile-nav-item ${isAdvisor ? 'active' : ''}`}
        onClick={() => handleNav('/analyzer', 'analyzer')}
      >
        <div className="mobile-nav-icon-wrap">
          <Sparkles size={20} />
        </div>
        <span className="mobile-nav-label">AI Advisor</span>
      </button>
    </nav>
  );
}
