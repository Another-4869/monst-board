// 厳選タブ（わくわくの実テーブル・お気に入り絞り込み対応）

import React, { useState, useEffect, useRef } from 'react';
import {
  matchesMultiSearch,
  hasEffectiveSearchQuery,
} from '../utils/searchHelper';
import FilterAccordion from './FilterAccordion';

const getCharFavKey = (no, name = '') => {
  const noStr = no !== null && no !== undefined ? String(no).trim() : '';
  if (noStr) return noStr;
  return String(name || '').trim();
};

export default function WakuwakuTab({
  wakuData,
  favoriteCharSet = null,
  onToggleFavorite = null,
  initialSearch = null,
}) {
  const [wakuSearchTerm, setWakuSearchTerm] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [filterAccounts, setFilterAccounts] = useState([]);
  const [hideEmptyFruits, setHideEmptyFruits] = useState(false);

  const lastAppliedNonceRef = useRef(null);

  // 全ページ検索・ホームお気に入り枠からの引き継ぎ
  useEffect(() => {
    if (!initialSearch || (!initialSearch.query && !initialSearch.favOnly)) {
      return;
    }
    if (lastAppliedNonceRef.current === initialSearch.nonce) return;
    lastAppliedNonceRef.current = initialSearch.nonce;
    setWakuSearchTerm(initialSearch.query || '');
    setFavOnly(Boolean(initialSearch.favOnly));
    setFilterAccounts([]);
    setHideEmptyFruits(false);
  }, [initialSearch]);

  if (!wakuData || wakuData.length === 0)
    return <div>データがありません。</div>;

  const headers = wakuData[0];

  const accountColumns = [];
  for (let i = 3; i <= 18; i++) {
    accountColumns.push({ index: i, name: headers[i] });
  }

  const hasSearch = hasEffectiveSearchQuery(wakuSearchTerm);
  const favCharCount = favoriteCharSet ? favoriteCharSet.size : 0;

  // 1. 先に「表示されるキャラ（行）」を絞り込む（お気に入り・キャラ名・No.・所持アカウントの実内容に対応）
  const filteredRows = wakuData.filter((row, rIdx) => {
    if (rIdx === 0 || row[0] === 9999 || (!row[0] && !row[1] && !row[2]))
      return false;

    const charNo =
      row[0] !== null && row[0] !== undefined ? row[0].toString() : '';
    const charName = row[2] ? row[2].toString() : '';

    if (favOnly) {
      const fKey = getCharFavKey(row[0], charName);
      if (!favoriteCharSet || !favoriteCharSet.has(fKey)) return false;
    }

    if (hasSearch) {
      let fruitTexts = '';
      for (let c = 3; c <= 18; c++) {
        const statusIndex = c + 16;
        const isOwned =
          row[statusIndex] === true ||
          row[statusIndex] === 1 ||
          row[statusIndex] === 'TRUE';
        if (isOwned && row[c] !== null && row[c] !== undefined) {
          const text = row[c].toString().trim();
          if (text) fruitTexts += ` ${text}`;
        }
      }
      if (
        !matchesMultiSearch(
          `${charNo} ${charName}${fruitTexts}`,
          wakuSearchTerm
        )
      ) {
        return false;
      }
    }

    // 手動アカウント選択の判定（選んだアカウントすべてが持っているキャラだけ残す）
    if (filterAccounts.length > 0) {
      const hasAll = filterAccounts.every((cIdx) => {
        const statusIndex = cIdx + 16;
        return (
          row[statusIndex] === true ||
          row[statusIndex] === 1 ||
          row[statusIndex] === 'TRUE'
        );
      });
      if (!hasAll) return false;
    }

    // スイッチがONのとき、表示対象のアカウントすべてが未厳選（空白）のキャラ行を消す
    if (hideEmptyFruits) {
      const targetCols =
        filterAccounts.length > 0
          ? filterAccounts
          : accountColumns.map((acc) => acc.index);

      const hasAnyFruitInRow = targetCols.some((cIdx) => {
        const statusIndex = cIdx + 16;
        const isOwned =
          row[statusIndex] === true ||
          row[statusIndex] === 1 ||
          row[statusIndex] === 'TRUE';
        if (!isOwned) return false;

        const cellValue = row[cIdx];
        return (
          cellValue !== null &&
          cellValue !== undefined &&
          cellValue.toString().trim() !== ''
        );
      });

      if (!hasAnyFruitInRow) return false;
    }

    return true;
  });

  // 2. 表示されるキャラをもとに「表示するアカウント（列）」を決定する
  const displayHeaders = [];
  displayHeaders.push({ index: 0, name: headers[0] }); // No.
  displayHeaders.push({ index: 1, name: headers[1] }); // 属性
  displayHeaders.push({ index: 2, name: headers[2] }); // キャラ名

  for (let i = 3; i <= 18; i++) {
    if (filterAccounts.length > 0 && !filterAccounts.includes(i)) continue;

    let keepColumn = false;

    if (!hideEmptyFruits) {
      if (!hasSearch && !favOnly) {
        keepColumn = true;
      } else {
        keepColumn = filteredRows.some((row) => {
          const statusIndex = i + 16;
          return (
            row[statusIndex] === true ||
            row[statusIndex] === 1 ||
            row[statusIndex] === 'TRUE'
          );
        });
      }
    } else {
      keepColumn = filteredRows.some((row) => {
        const statusIndex = i + 16;
        const isOwned =
          row[statusIndex] === true ||
          row[statusIndex] === 1 ||
          row[statusIndex] === 'TRUE';
        if (!isOwned) return false;

        const cellValue = row[i];
        return (
          cellValue !== null &&
          cellValue !== undefined &&
          cellValue.toString().trim() !== ''
        );
      });
    }

    if (keepColumn) {
      displayHeaders.push({ index: i, name: headers[i] });
    }
  }

  const activeFilterCount =
    (hasSearch ? 1 : 0) +
    (favOnly ? 1 : 0) +
    (filterAccounts.length > 0 ? 1 : 0) +
    (hideEmptyFruits ? 1 : 0);

  const handleResetFilters = () => {
    setWakuSearchTerm('');
    setFavOnly(false);
    setFilterAccounts([]);
    setHideEmptyFruits(false);
  };

  return (
    <div className="generic-table-wrapper">
      <FilterAccordion
        title="検索・絞り込み"
        activeCount={activeFilterCount}
        summary={`${filteredRows.length} 体`}
        onReset={handleResetFilters}
        openSignal={initialSearch?.nonce || null}
      >
        <div className="orb-search-bar-row" style={{ marginBottom: '12px' }}>
          <input
            type="text"
            className="search-input"
            style={{ marginBottom: 0 }}
            placeholder="キャラ名・No.・実で検索（,区切りで複数 例: 大典太光世,速必）..."
            value={wakuSearchTerm}
            onChange={(e) => setWakuSearchTerm(e.target.value)}
          />
          <button
            type="button"
            className={`orb-sort-btn fav-filter-btn ${favOnly ? 'active' : ''}`}
            onClick={() => setFavOnly((prev) => !prev)}
            title="お気に入り（★）登録したキャラのみ表示"
          >
            {favOnly ? '★ お気に入りのみ' : '☆ ★のみ'}
            {favCharCount > 0 ? ` (${favCharCount})` : ''}
          </button>
        </div>

        <div className="filter-row">
          <div className="account-label-area">
            <span
              className="filter-label"
              style={{ width: 'auto', marginTop: 0 }}
            >
              表示アカウント:
            </span>
            <div className="tiny-action-btns">
              <button
                onClick={() =>
                  setFilterAccounts(accountColumns.map((acc) => acc.index))
                }
              >
                全選択
              </button>
              <button onClick={() => setFilterAccounts([])}>クリア</button>
            </div>
          </div>
          <div className="account-filters">
            {accountColumns.map((acc) => {
              const isActive = filterAccounts.includes(acc.index);
              return (
                <button
                  key={acc.index}
                  className={`account-filter-btn ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    if (isActive)
                      setFilterAccounts(
                        filterAccounts.filter((id) => id !== acc.index)
                      );
                    else setFilterAccounts([...filterAccounts, acc.index]);
                  }}
                >
                  {acc.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="filter-row" style={{ marginTop: '12px' }}>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
              color: '#bbb',
              fontSize: '0.9rem',
            }}
          >
            <input
              type="checkbox"
              style={{ width: '16px', height: '16px', cursor: 'pointer' }}
              checked={hideEmptyFruits}
              onChange={(e) => setHideEmptyFruits(e.target.checked)}
            />
            厳選していない（空白の）行・列を非表示
          </label>
        </div>
      </FilterAccordion>

      {filteredRows.length === 0 ? (
        <div className="sch-search-empty">
          {favOnly && favCharCount === 0
            ? 'お気に入り登録されているキャラがまだありません（キャラ一覧やこの表の「☆」から登録できます）。'
            : '条件に一致するキャラが見つかりません。'}
        </div>
      ) : (
        <div className="table-scroll">
          <table className="data-table sticky-table">
            <thead>
              <tr>
                {displayHeaders.map((col, i) => (
                  <th
                    key={col.index}
                    className={
                      i === 0
                        ? 'freeze-no'
                        : i === 1
                        ? 'freeze-attr'
                        : i === 2
                        ? 'freeze-name'
                        : ''
                    }
                  >
                    {col.name !== null ? col.name.toString() : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, index) => {
                const charAttr = row[1];
                const charNameStr = row[2] !== null && row[2] !== undefined ? row[2].toString() : '';
                const favKey = getCharFavKey(row[0], charNameStr);
                const isFav = Boolean(
                  favoriteCharSet && favoriteCharSet.has(favKey)
                );

                return (
                  <tr key={index} className={isFav ? 'is-fav-row' : ''}>
                    {displayHeaders.map((col, i) => {
                      const cIdx = col.index;
                      const cell = row[cIdx];

                      if (cIdx <= 2) {
                        return (
                          <td
                            key={cIdx}
                            className={
                              i === 0
                                ? 'freeze-no'
                                : i === 1
                                ? 'freeze-attr'
                                : i === 2
                                ? 'freeze-name'
                                : ''
                            }
                          >
                            {cIdx === 1 ? (
                              <span className={`attr-label attr-${charAttr}`}>
                                {cell}
                              </span>
                            ) : cIdx === 2 ? (
                              <div className="waku-name-cell">
                                {onToggleFavorite && (
                                  <button
                                    type="button"
                                    className={`fav-star-btn compact ${
                                      isFav ? 'active' : ''
                                    }`}
                                    onClick={() =>
                                      onToggleFavorite('char', favKey, !isFav)
                                    }
                                    title={
                                      isFav
                                        ? 'お気に入りを解除'
                                        : 'お気に入りに登録'
                                    }
                                    aria-label={
                                      isFav
                                        ? 'お気に入りを解除'
                                        : 'お気に入りに登録'
                                    }
                                  >
                                    {isFav ? '★' : '☆'}
                                  </button>
                                )}
                                <span>{charNameStr}</span>
                              </div>
                            ) : cell !== null ? (
                              cell.toString()
                            ) : (
                              ''
                            )}
                          </td>
                        );
                      }

                      const statusIndex = cIdx + 16;
                      const hasChar =
                        row[statusIndex] === true ||
                        row[statusIndex] === 1 ||
                        row[statusIndex] === 'TRUE';

                      if (!hasChar)
                        return <td key={cIdx} className="not-owned-cell"></td>;

                      const cellText = cell !== null ? cell.toString() : '';

                      return (
                        <td key={cIdx} className="read-only-cell">
                          <div className="cell-content-readonly">
                            {cellText}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}