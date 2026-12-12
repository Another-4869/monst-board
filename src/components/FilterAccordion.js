// 共通部品：折りたたみ式フィルター

import React, { useState, useEffect } from 'react';

export default function FilterAccordion({
  title = '検索・絞り込み',
  activeCount = 0,
  summary = '',
  onReset = null,
  className = '',
  defaultOpenDesktop = true,
  defaultOpenMobile = false,
  openSignal = null,
  children,
}) {
  // PCはデフォルト開・スマホ（768px以下）はデフォルト閉
  const [isOpen, setIsOpen] = useState(() => {
    if (typeof window === 'undefined') return defaultOpenDesktop;
    return window.innerWidth <= 768 ? defaultOpenMobile : defaultOpenDesktop;
  });

  // 全ページ検索からジャンプした際にフィルターを自動で開く
  useEffect(() => {
    if (openSignal) {
      setIsOpen(true);
    }
  }, [openSignal]);

  return (
    <div
      className={`filter-section filter-accordion-box ${
        isOpen ? 'is-open' : 'is-closed'
      } ${className}`}
    >
      <div className="filter-accordion-header">
        <button
          type="button"
          className="filter-accordion-toggle"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
        >
          <span className="filter-accordion-title-group">
            <span className="filter-accordion-title">🔍 {title}</span>
            {activeCount > 0 && (
              <span className="filter-accordion-badge">
                絞り込み中 ({activeCount})
              </span>
            )}
            {summary && (
              <span className="filter-accordion-summary">{summary}</span>
            )}
          </span>
          <span className="filter-accordion-chevron">
            {isOpen ? '▲ 閉じる' : '▼ 開く'}
          </span>
        </button>

        {activeCount > 0 && onReset && (
          <button
            type="button"
            className="filter-accordion-reset"
            onClick={onReset}
          >
            リセット
          </button>
        )}
      </div>

      {isOpen && <div className="filter-accordion-body">{children}</div>}
    </div>
  );
}