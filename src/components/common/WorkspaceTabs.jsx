import React, { useRef } from 'react';

/**
 * Shared horizontal segmented tab bar with keyboard navigation,
 * tabular numeral counts, subtle hover states, and refined badges.
 */
export function WorkspaceTabs({ tabs, activeTab, onChange, ariaLabel = 'Workspace sections' }) {
  const tabRefs = useRef([]);

  const handleKeyDown = (e, idx) => {
    if (!tabs || tabs.length === 0) return;
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = tabs[nextIdx];
      if (targetTab) {
        onChange(targetTab.id);
        tabRefs.current[nextIdx]?.focus();
      }
    }
  };

  return (
    <div
      className="workspace-tabs-shell"
      role="tablist"
      aria-label={ariaLabel}
    >
      {tabs.map((tab, idx) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            ref={(el) => { tabRefs.current[idx] = el; }}
            id={`tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={isActive}
            aria-controls={`panel-${tab.id}`}
            tabIndex={isActive ? 0 : -1}
            className={`workspace-tab-btn ${isActive ? 'active' : ''}`}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
          >
            {Icon && <Icon size={16} className="workspace-tab-icon" />}
            <span className="workspace-tab-label">{tab.label}</span>

            {typeof tab.count === 'number' && (
              <span className={`workspace-tab-count ${isActive ? 'active' : ''}`}>
                {tab.count}
              </span>
            )}

            {tab.badge && (
              <span className={`workspace-tab-pill ${isActive ? 'active' : ''}`}>
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
