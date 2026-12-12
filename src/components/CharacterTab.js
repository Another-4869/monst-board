// キャラタブ（所持一覧・キャラ詳細モーダル）

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { parseFormationQuests, detectFallbackAttr } from './FormationTab';
import {
  matchesMultiSearch,
  hasEffectiveSearchQuery,
} from '../utils/searchHelper';
import FilterAccordion from './FilterAccordion';

const CUSTOM_GACHA_ORDER = [
  '超獣神祭',
  '激獣神祭',
  '彩獣神祭',
  'オリトラ',
  'モンジェネ',
  'モンコレDX',
  '火限定',
  '水限定',
  '木限定',
  '光限定',
  '闇限定',
  'αガチャ',
  'コラボ',
  '(空白)',
];

function normalizeName(str) {
  return String(str || '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .toLowerCase();
}

// 編成スロットのキャラ名が対象キャラと一致するか判定（α等の別キャラ誤爆を防止）
function isSameCharForFormation(slotCharName, targetCharName) {
  const s = normalizeName(slotCharName);
  const t = normalizeName(targetCharName);
  if (!s || !t) return false;
  if (s === t) return true;
  const sBase = s.replace(/[（(【\[].*$/, '');
  return sBase === t;
}

// 実シートから「図鑑No. / キャラ名 → アカウント別わくわくの実マップ」を構築
export function buildWakuLookup(wakuData) {
  const byNo = new Map();
  const byName = new Map();
  if (!wakuData || wakuData.length < 2) return { byNo, byName };

  const wHeaders = wakuData[0] || [];
  const maxFruitCol = Math.min(18, wHeaders.length - 1);

  for (let r = 1; r < wakuData.length; r++) {
    const row = wakuData[r];
    if (!row || row[0] === 9999 || (!row[0] && !row[2])) continue;

    const fruitsByAcc = {};
    for (let c = 3; c <= maxFruitCol; c++) {
      const accName =
        wHeaders[c] !== null && wHeaders[c] !== undefined
          ? String(wHeaders[c]).trim()
          : '';
      if (!accName) continue;
      const val =
        row[c] !== null && row[c] !== undefined ? String(row[c]).trim() : '';
      fruitsByAcc[accName] = val;
    }

    const noKey =
      row[0] !== null && row[0] !== undefined ? String(row[0]).trim() : '';
    const nameKey = normalizeName(row[2]);

    if (noKey) byNo.set(noKey, fruitsByAcc);
    if (nameKey && !byName.has(nameKey)) byName.set(nameKey, fruitsByAcc);
  }

  return { byNo, byName };
}

// 「キャラ」シートをキャラ配列とアカウント列情報へ変換（全ページ検索と共通利用）
export function parseCharacterRows(data) {
  if (!Array.isArray(data) || data.length <= 1) {
    return { characters: [], accountColumns: [] };
  }

  const headers = data[0] || [];
  const bikoIndex = headers.indexOf('備考');
  const shojiIndex = headers.indexOf('所持数');
  const checkStartCol = bikoIndex !== -1 ? bikoIndex + 1 : 7;
  const checkEndCol = shojiIndex !== -1 ? shojiIndex - 1 : headers.length - 2;

  const accountColumns = [];
  for (let i = checkStartCol; i <= checkEndCol; i++) {
    accountColumns.push({ index: i, name: String(headers[i] || '').trim() });
  }

  const characters = [];
  for (let rIdx = 1; rIdx < data.length; rIdx++) {
    const row = data[rIdx];
    if (!row || !row[2] || row[0] === 9999) continue;

    const charName = row[2].toString().trim();
    const charAttr = row[1];
    const gachaType = row[5] ? row[5].toString().trim() : '(空白)';
    const rawNote = row[6] ? row[6].toString().trim() : '';

    const ownedAccounts = [];
    const accountStates = [];
    for (let i = checkStartCol; i <= checkEndCol; i++) {
      const isOwned = row[i] === true || row[i] === 1 || row[i] === 'TRUE';
      const accName = String(headers[i] || '').trim();
      accountStates.push({ index: i, name: accName, isOwned });
      if (isOwned) ownedAccounts.push(accName);
    }

    characters.push({
      rIdx,
      no: row[0],
      attr: charAttr,
      name: charName,
      gachaType,
      gacha: row[5] ? row[5].toString().trim() : '-',
      rawNote,
      note: rawNote || '-',
      ownedCount: ownedAccounts.length,
      ownedAccounts,
      accountStates,
    });
  }

  return { characters, accountColumns };
}

// キャラ詳細モーダル（キャラタブ＆全ページ検索モーダルの両方で使用）
export function CharacterDetailModal({
  character,
  wakuData = null,
  formationData = null,
  wakuLookup: externalWakuLookup = null,
  parsedFormations: externalParsedFormations = null,
  onClose,
}) {
  useEffect(() => {
    if (!character) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [character, onClose]);

  const internalWakuLookup = useMemo(
    () =>
      externalWakuLookup || !character
        ? null
        : buildWakuLookup(wakuData),
    [externalWakuLookup, character, wakuData]
  );

  const internalParsedFormations = useMemo(
    () =>
      externalParsedFormations || !character
        ? null
        : parseFormationQuests(formationData),
    [externalParsedFormations, character, formationData]
  );

  const activeWakuLookup = externalWakuLookup || internalWakuLookup;
  const activeParsedFormations =
    externalParsedFormations || internalParsedFormations || [];

  const detail = useMemo(() => {
    if (!character) return null;

    const noKey = String(character.no || '').trim();
    const nameKey = normalizeName(character.name);
    const fruitsMap = activeWakuLookup
      ? (noKey && activeWakuLookup.byNo.get(noKey)) ||
        (nameKey && activeWakuLookup.byName.get(nameKey)) ||
        null
      : null;

    const ownedFruitEntries = (character.ownedAccounts || []).map((accName) => {
      const text = fruitsMap ? fruitsMap[accName] || '' : '';
      return {
        accName,
        text,
        isGensen: text.includes('速必'),
      };
    });

    const usedQuests = [];
    activeParsedFormations.forEach((q) => {
      const matchedSlots = q.slots.filter((s) =>
        isSameCharForFormation(s.charName, character.name)
      );
      if (matchedSlots.length > 0) {
        usedQuests.push({
          id: q.id,
          category: q.category,
          questName: q.questName,
          attr: q.attr || detectFallbackAttr(q.questName, q.slots),
          isVisible: q.isVisible,
          matchedSlots,
        });
      }
    });

    const searchQuery = `モンスト ${character.name} 評価 gamewith`;
    const performanceSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(
      searchQuery
    )}`;

    return {
      ...character,
      hasWakuRow: Boolean(fruitsMap),
      ownedFruitEntries,
      usedQuests,
      performanceSearchUrl,
    };
  }, [character, activeWakuLookup, activeParsedFormations]);

  if (!detail) return null;

  return (
    <div className="char-modal-overlay" onClick={onClose}>
      <div className="char-modal" onClick={(e) => e.stopPropagation()}>
        <div className="char-modal-header">
          <div className="char-modal-title-group">
            <span className="char-no">No.{detail.no}</span>
            <span className={`attr attr-${detail.attr}`}>{detail.attr}</span>
            <h3 className="char-modal-title">{detail.name}</h3>
          </div>
          <button
            type="button"
            className="sch-modal-close-x"
            onClick={onClose}
            aria-label="閉じる"
          >
            ✕
          </button>
        </div>

        <div className="char-modal-meta-bar">
          <div className="char-modal-meta-tags">
            <span className="char-meta-pill">ガチャ: {detail.gacha}</span>
            {detail.note !== '-' && (
              <span className="char-meta-pill">備考: {detail.note}</span>
            )}
            <span className="char-meta-pill is-owned">
              所持 {detail.ownedCount} 体
            </span>
          </div>

          <a
            href={detail.performanceSearchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="char-perf-search-btn"
          >
            🔎 性能を検索（GameWith / モンスト攻略） ↗
          </a>
        </div>

        <div className="char-modal-body">
          {/* 1. わくわくの実 厳選状況 */}
          <div className="char-modal-section">
            <h4 className="char-modal-section-title">
              🍎 わくわくの実 厳選状況（所持アカウント別）
            </h4>

            {detail.ownedCount === 0 ? (
              <div className="char-modal-empty">
                現在どのアカウントでも未所持です。
              </div>
            ) : (
              <div className="char-fruits-list">
                {detail.ownedFruitEntries.map((entry) => (
                  <div key={entry.accName} className="char-fruit-row">
                    <span className="char-fruit-acc-badge">
                      {entry.accName}
                    </span>
                    <div
                      className={`char-fruit-text ${
                        !entry.text
                          ? 'is-empty'
                          : entry.isGensen
                          ? 'is-sokuhitsu'
                          : ''
                      }`}
                    >
                      {entry.text || '（未厳選）'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. 使用中の編成（編成シート逆引き） */}
          <div className="char-modal-section">
            <h4 className="char-modal-section-title">
              ⚔️ 使用中の編成（{detail.usedQuests.length} 件）
            </h4>

            {detail.usedQuests.length === 0 ? (
              <div className="char-modal-empty">
                編成シートに登録されているクエストはありません。
              </div>
            ) : (
              <div className="char-used-quests-list">
                {detail.usedQuests.map((q) => (
                  <div
                    key={q.id}
                    className={`char-used-quest-card quest-attr-${q.attr} ${
                      !q.isVisible ? 'is-hidden-quest' : ''
                    }`}
                  >
                    <div className="char-used-quest-top">
                      <span className="quest-category-badge">{q.category}</span>
                      <span className="char-used-quest-name">
                        {q.questName}
                        {!q.isVisible && (
                          <span className="char-hidden-tag"> (非表示)</span>
                        )}
                      </span>
                    </div>
                    <div className="char-used-slots">
                      {q.matchedSlots.map((slot, sIdx) => (
                        <div key={sIdx} className="char-used-slot-line">
                          <span className="slot-number">{slot.slotLabel}</span>
                          <span
                            className={`slot-account ${
                              slot.account ? 'active' : 'empty'
                            }`}
                          >
                            {slot.account || '-'}
                          </span>
                          <div className="char-used-slot-tags">
                            {slot.fruits && (
                              <span className="slot-tag fruits-tag">
                                <span className="tag-label">実</span>
                                {slot.fruits}
                              </span>
                            )}
                            {slot.crest && (
                              <span className="slot-tag crest-tag">
                                <span className="tag-label">紋章</span>
                                {slot.crest}
                              </span>
                            )}
                            {!slot.fruits && !slot.crest && (
                              <span className="char-used-slot-none">
                                指定なし
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="sch-modal-footer">
          <button
            type="button"
            className="sch-modal-close-btn"
            onClick={onClose}
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CharacterTab({
  data,
  wakuData,
  formationData,
  initialSearch = null,
}) {
  const { characters: allCharacters, accountColumns } = useMemo(
    () => parseCharacterRows(data),
    [data]
  );

  const gachaOptions = useMemo(() => {
    const uniqueGachas = new Set();
    allCharacters.forEach((c) => uniqueGachas.add(c.gachaType));
    return Array.from(uniqueGachas).sort((a, b) => {
      const indexA = CUSTOM_GACHA_ORDER.indexOf(a);
      const indexB = CUSTOM_GACHA_ORDER.indexOf(b);
      if (indexA !== -1 && indexB !== -1) return indexA - indexB;
      if (indexA !== -1) return -1;
      if (indexB !== -1) return 1;
      return a.localeCompare(b, 'ja');
    });
  }, [allCharacters]);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterAttr, setFilterAttr] = useState('すべて');
  const [filterAccounts, setFilterAccounts] = useState([]);
  const [selectedGachas, setSelectedGachas] = useState(() => gachaOptions);
  const [isGachaMenuOpen, setIsGachaMenuOpen] = useState(false);
  const [isTwoCol, setIsTwoCol] = useState(true);
  const [selectedChar, setSelectedChar] = useState(null);

  const gachaDropdownRef = useRef(null);
  const lastAppliedNonceRef = useRef(null);

  useEffect(() => {
    setSelectedGachas(gachaOptions);
  }, [gachaOptions]);

  // 全ページ検索からの検索語引き継ぎ
  useEffect(() => {
    if (!initialSearch || !initialSearch.query) return;
    if (lastAppliedNonceRef.current === initialSearch.nonce) return;
    lastAppliedNonceRef.current = initialSearch.nonce;
    setSearchTerm(initialSearch.query);
    setFilterAttr('すべて');
    setFilterAccounts([]);
    setSelectedGachas(gachaOptions);
    setIsGachaMenuOpen(false);
  }, [initialSearch, gachaOptions]);

  // ESCキー・外側クリックでガチャドロップダウンを閉じる
  useEffect(() => {
    if (!isGachaMenuOpen) return;
    const handleClickOutside = (e) => {
      if (
        gachaDropdownRef.current &&
        !gachaDropdownRef.current.contains(e.target)
      ) {
        setIsGachaMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsGachaMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isGachaMenuOpen]);

  // 実シート＆編成シートを事前構築（モーダル表示を高速化）
  const wakuLookup = useMemo(() => buildWakuLookup(wakuData), [wakuData]);
  const parsedFormations = useMemo(
    () => parseFormationQuests(formationData),
    [formationData]
  );

  // カード全体クリック（テキスト選択ドラッグ時は誤爆させない）
  const handleCardClick = (char) => {
    if (typeof window !== 'undefined' && window.getSelection) {
      const selText = window.getSelection().toString();
      if (selText && selText.length > 0) return;
    }
    setSelectedChar(char);
  };

  if (!data) return <div>キャラシートが見つかりません。</div>;

  const hasSearch = hasEffectiveSearchQuery(searchTerm);
  const totalCharCount = allCharacters.length;

  const visibleCharacters = allCharacters.filter((char) => {
    if (
      hasSearch &&
      !matchesMultiSearch(
        `${char.no || ''} ${char.name} ${char.rawNote} ${char.gachaType}`,
        searchTerm
      )
    ) {
      return false;
    }
    if (filterAttr !== 'すべて' && char.attr !== filterAttr) return false;
    if (!selectedGachas.includes(char.gachaType)) return false;
    if (filterAccounts.length > 0) {
      const hasAll = filterAccounts.every((cIdx) => {
        const st = char.accountStates.find((a) => a.index === cIdx);
        return Boolean(st && st.isOwned);
      });
      if (!hasAll) return false;
    }
    return true;
  });

  const activeFilterCount =
    (hasSearch ? 1 : 0) +
    (filterAttr !== 'すべて' ? 1 : 0) +
    (gachaOptions.length > 0 && selectedGachas.length !== gachaOptions.length
      ? 1
      : 0) +
    (filterAccounts.length > 0 ? 1 : 0);

  const handleResetFilters = () => {
    setSearchTerm('');
    setFilterAttr('すべて');
    setSelectedGachas(gachaOptions);
    setFilterAccounts([]);
    setIsGachaMenuOpen(false);
  };

  return (
    <div className="character-wrapper">
      <FilterAccordion
        title="検索・絞り込み"
        activeCount={activeFilterCount}
        summary={`${visibleCharacters.length} / ${totalCharCount} 体`}
        onReset={handleResetFilters}
        openSignal={initialSearch?.nonce || null}
      >
        <div className="orb-search-bar-row" style={{ marginBottom: '12px' }}>
          <input
            type="text"
            className="search-input"
            style={{ marginBottom: 0 }}
            placeholder="キャラ名・図鑑No.・備考で検索（,区切りで複数）..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <button
            className="orb-sort-btn"
            onClick={() => setIsTwoCol(!isTwoCol)}
          >
            {isTwoCol ? '📋 1列表示' : '🗂️ 2列表示'}
          </button>
        </div>

        <div className="filter-row">
          <span className="filter-label">属性:</span>
          <div className="attr-filters">
            {['すべて', '火', '水', '木', '光', '闇'].map((attr) => (
              <button
                key={attr}
                className={`attr-btn ${filterAttr === attr ? 'active' : ''} ${
                  attr !== 'すべて' ? 'attr-' + attr : ''
                }`}
                onClick={() => setFilterAttr(attr)}
              >
                {attr}
              </button>
            ))}
          </div>
        </div>

        <div
          className="filter-row"
          style={{ position: 'relative', alignItems: 'center' }}
          ref={gachaDropdownRef}
        >
          <span className="filter-label" style={{ marginTop: 0 }}>
            ガチャ:
          </span>
          <button
            className="dropdown-toggle-btn"
            onClick={() => setIsGachaMenuOpen(!isGachaMenuOpen)}
          >
            選択中のガチャ: {selectedGachas.length} / {gachaOptions.length} ▼
          </button>
          <span className="char-result-count">
            表示中: <strong>{visibleCharacters.length}</strong> / {totalCharCount} 体
            <span className="char-tap-hint">（カードタップで厳選詳細）</span>
          </span>
          {isGachaMenuOpen && (
            <div className="dropdown-menu">
              <div className="dropdown-actions">
                <button onClick={() => setSelectedGachas(gachaOptions)}>
                  すべて選択
                </button>
                <button onClick={() => setSelectedGachas([])}>クリア</button>
              </div>
              <div className="dropdown-list">
                {gachaOptions.map((gacha) => (
                  <label key={gacha} className="dropdown-item">
                    <input
                      type="checkbox"
                      checked={selectedGachas.includes(gacha)}
                      onChange={() => {
                        if (selectedGachas.includes(gacha))
                          setSelectedGachas(
                            selectedGachas.filter((g) => g !== gacha)
                          );
                        else setSelectedGachas([...selectedGachas, gacha]);
                      }}
                    />
                    {gacha}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="filter-row">
          <div className="account-label-area">
            <span
              className="filter-label"
              style={{ width: 'auto', marginTop: 0 }}
            >
              所持アカウント:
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
      </FilterAccordion>

      <div
        className={`char-list char-grid ${isTwoCol ? 'two-col' : 'one-col'}`}
      >
        {visibleCharacters.map((char) => (
          <div
            key={char.rIdx}
            className="char-card char-card-clickable"
            role="button"
            tabIndex={0}
            title="タップして厳選内容・編成を表示"
            onClick={() => handleCardClick(char)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelectedChar(char);
              }
            }}
          >
            <div className="char-card-header">
              <div className="char-info">
                <span className="char-no">No.{char.no}</span>
                <span className={`attr attr-${char.attr}`}>{char.attr}</span>
                <span className="char-name char-name-inline">
                  {char.name}
                  <span className="char-name-chevron">›</span>
                </span>
              </div>
              <div className="char-count">
                所持 <span className="count-number">{char.ownedCount}</span> 体
              </div>
            </div>
            <div className="char-meta">
              ガチャ: {char.gacha} | 備考: {char.note}
            </div>

            <div className="checkbox-group">
              {char.accountStates.map((acc) => (
                <div
                  key={acc.index}
                  className={`check-label read-only-badge ${
                    acc.isOwned ? 'checked' : ''
                  }`}
                >
                  {acc.name}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* キャラ詳細モーダル */}
      <CharacterDetailModal
        character={selectedChar}
        wakuLookup={wakuLookup}
        parsedFormations={parsedFormations}
        onClose={() => setSelectedChar(null)}
      />
    </div>
  );
}