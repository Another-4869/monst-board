// 降臨運極状況タブ（降臨集めシート連携）

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  parseFormationQuests,
  detectFallbackAttr,
} from './FormationTab';
import {
  findMatchingFormations,
  normalizeCollectionRow,
  formatScheduleLuckBadge,
  buildGameWithQuestSearchUrl,
  findDirectGameWithUrlFromFormations,
  filterModalCardGuideLinks,
} from './AdventTab';
import { parseCharactersForSpecLookup } from '../utils/charaSpecHelper';
import FilterAccordion from './FilterAccordion';
import FormationDetailCard from './FormationDetailCard';

const VALID_ATTRS = ['火', '水', '木', '光', '闇'];
const ZETSUKYU_DIFFS = [
  '滅絶',
  '黎絶',
  '轟絶',
  '爆絶',
  '超絶',
  '超絶・廻',
  '超絶EX',
  '爆絶EX',
];

// 難易度の表示優先順
const DIFF_ORDER = [
  '滅絶',
  '黎絶',
  '轟絶',
  '爆絶',
  '爆絶EX',
  '超絶',
  '超絶・廻',
  '超絶EX',
  '超究極',
  '超究極・封',
  '激究極',
  '究極',
  '☆5制限',
  '神獣',
  '真・その他',
  'その他',
];

const getDiffRank = (diff) => {
  const idx = DIFF_ORDER.indexOf(diff);
  return idx !== -1 ? idx : 999;
};

const getCollectionDiffClass = (diff) => {
  if (!diff) return 'diff-other';
  if (diff.includes('滅絶')) return 'diff-metsuzetsu';
  if (diff.includes('黎絶')) return 'diff-reizetsu';
  if (diff.includes('轟絶')) return 'diff-gouzetsu';
  if (diff.includes('爆絶')) return 'diff-bakuzetsu';
  if (diff.includes('超究極')) return 'diff-choukyukyoku';
  if (diff.includes('超絶')) return 'diff-chouzetsu';
  if (diff.includes('激究極')) return 'diff-gekikyukyoku';
  if (diff.includes('究極')) return 'diff-kyukyoku';
  return 'diff-other';
};

// 一覧カード用のコンパクトな運極・ラックラベル（キャラ名が切れない長さにする）
const formatCompactLuckLabel = (item) => {
  if (item.maxCount <= 0) return '対象外';

  const working = item.inProgressSlots || [];
  const hasWorking = working.length > 0;

  // 1体枠
  if (item.maxCount === 1) {
    if (item.unkyokuCount >= 1) return '🍀 運極';
    if (hasWorking) return `${working[0]}/99`;
    return '未';
  }

  // 2〜3体枠：運極0体
  if (item.unkyokuCount === 0) {
    if (hasWorking) {
      const nums =
        working.length === 1 ? `${working[0]}/99` : working.join('・');
      return `${nums} (0/${item.maxCount})`;
    }
    return `未 0/${item.maxCount}`;
  }

  // 2〜3体枠：1体以上運極済み
  if (hasWorking && item.unkyokuCount < item.maxCount) {
    return `🍀 ${item.unkyokuCount}/${item.maxCount} (${Math.max(...working)})`;
  }
  return `🍀 ${item.unkyokuCount}/${item.maxCount}`;
};

// カンマ区切りOR検索・スペース区切りAND検索に対応
const matchesQuery = (haystack, rawQuery) => {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return true;
  const target = String(haystack || '').toLowerCase();

  const orGroups = q
    .split(/[,、]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (orGroups.length === 0) return true;

  return orGroups.some((group) => {
    const andTerms = group.split(/\s+/).filter(Boolean);
    return andTerms.every((term) => target.includes(term));
  });
};

// 「降臨集め」シートを配列に変換（App.jsのサマリー表示・全ページ検索でも利用）
export function parseAdventCollectionRows(rows) {
  if (!Array.isArray(rows) || rows.length <= 1) return [];

  const list = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;

    const rawNo =
      row[0] !== null && row[0] !== undefined ? String(row[0]).trim() : '';
    const numNo = rawNo !== '' && !isNaN(Number(rawNo)) ? Number(rawNo) : null;
    const rawAttr = String(row[1] || '').trim();
    const attr = VALID_ATTRS.includes(rawAttr) ? rawAttr : '';
    const difficulty = String(row[2] || '').trim() || 'その他';
    const name = String(row[3] || '').trim();

    if (!name) continue;

    const luck = normalizeCollectionRow(row);

    list.push({
      id: `${rawNo || i}-${difficulty}-${name}-${i}`,
      rowIndex: i,
      no: rawNo,
      numNo,
      attr,
      difficulty,
      name,
      ...luck,
    });
  }

  return list;
}

// 降臨キャラ詳細モーダル（降臨運極状況タブ＆全ページ検索モーダルの両方で使用）
export function CollectionDetailModal({
  item,
  formations = [],
  characterData = null,
  onClose,
}) {
  const [viewMode, setViewMode] = useState('list');
  const [detailDensity, setDetailDensity] = useState('full');

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  const specCharacters = useMemo(
    () =>
      viewMode === 'detail' ? parseCharactersForSpecLookup(characterData) : [],
    [viewMode, characterData]
  );

  if (!item) return null;

  const diffClass = getCollectionDiffClass(item.difficulty);
  const directGameWithUrl = findDirectGameWithUrlFromFormations(formations);
  const searchUrl =
    directGameWithUrl || buildGameWithQuestSearchUrl(item.name, item.difficulty);
  const modalLuckBadge = formatScheduleLuckBadge(
    item.unkyokuCount,
    item.maxCount,
    item.inProgressSlots,
    true
  );

  const slotLabels = ['1体目', '2体目', '3体目'];
  const isWideDetail = viewMode === 'detail' && formations.length > 0;
  const hasVisibleFormation = formations.some((q) => q.isVisible);

  return (
    <div className="char-modal-overlay" onClick={onClose}>
      <div
        className={`char-modal collection-detail-modal ${
          isWideDetail ? 'is-detail-wide' : ''
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ヘッダー */}
        <div className="char-modal-header">
          <div className="char-modal-title-group">
            {item.no && <span className="char-modal-no">No.{item.no}</span>}
            {item.attr && (
              <span className={`attr attr-${item.attr}`}>{item.attr}</span>
            )}
            <span className={`advent-diff-badge ${diffClass}`}>
              {item.difficulty}
            </span>
            <h3 className="char-modal-title">{item.name}</h3>
            {modalLuckBadge && (
              <span
                className={`advent-unkyoku-badge modal-badge tier-${item.luckTier}`}
              >
                {modalLuckBadge}
              </span>
            )}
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

        {/* メタ情報＆GameWithリンクボタン */}
        <div className="char-modal-meta-bar">
          <div className="char-modal-meta-tags">
            {item.source && (
              <span className="char-meta-pill">📦 入手: {item.source}</span>
            )}
            {item.maxCount > 0 ? (
              <span
                className={`char-meta-pill ${
                  item.unkyokuCount >= item.maxCount ? 'is-owned' : ''
                }`}
              >
                🍀 運極達成: {item.unkyokuCount} / {item.maxCount} 枠
              </span>
            ) : (
              <span className="char-meta-pill">運極カウント対象外</span>
            )}
          </div>

          <a
            href={searchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="char-perf-search-btn"
          >
            {directGameWithUrl
              ? '📖 GameWith攻略記事を開く ↗'
              : '🔎 クエストを検索（GameWith / モンスト攻略） ↗'}
          </a>
        </div>

        {/* ボディ */}
        <div className="char-modal-body">
          {/* 1. 枠別ラック進捗 */}
          <div className="char-modal-section">
            <h4 className="char-modal-section-title">
              🍀 運極・ラック進捗（枠別）
            </h4>

            {item.maxCount <= 0 ? (
              <div className="char-modal-empty">
                このキャラは運極枠のカウント対象外（最大枠数 0）に設定されています。
              </div>
            ) : (
              <div className="collection-modal-slots">
                {item.slots.map((luckVal, idx) => {
                  const isMax = luckVal >= 99;
                  const isWorking = luckVal > 0 && luckVal < 99;
                  const pct = Math.min(100, Math.round((luckVal / 99) * 100));
                  return (
                    <div
                      key={idx}
                      className={`collection-modal-slot-card ${
                        isMax ? 'is-max' : isWorking ? 'is-working' : ''
                      }`}
                    >
                      <div className="collection-modal-slot-top">
                        <span className="collection-modal-slot-name">
                          {item.maxCount === 1
                            ? '運極枠'
                            : slotLabels[idx] || `${idx + 1}体目`}
                        </span>
                        <span
                          className={`collection-modal-slot-val ${
                            isMax ? 'is-max' : isWorking ? 'is-working' : ''
                          }`}
                        >
                          {isMax
                            ? '🍀 99（運極）'
                            : isWorking
                            ? `${luckVal} / 99（あと ${99 - luckVal}）`
                            : '0 / 99（未着手）'}
                        </span>
                      </div>
                      <div className="collection-progress-track thin">
                        <div
                          className={`collection-progress-fill ${
                            isMax
                              ? 'is-overall'
                              : isWorking
                              ? 'is-working-bar'
                              : ''
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. 登録済みの編成 */}
          <div className="char-modal-section">
            <div className="fmd-section-head">
              <h4 className="char-modal-section-title" style={{ margin: 0 }}>
                ⚔️ 登録済みの周回・攻略編成（{formations.length} 件）
              </h4>

              {formations.length > 0 && (
                <div className="fmd-mode-controls">
                  <div
                    className="cmp-seg-toggle"
                    role="group"
                    aria-label="表示切替"
                  >
                    <button
                      type="button"
                      className={`cmp-seg-btn ${
                        viewMode === 'list' ? 'active' : ''
                      }`}
                      onClick={() => setViewMode('list')}
                    >
                      📋 リスト
                    </button>
                    <button
                      type="button"
                      className={`cmp-seg-btn ${
                        viewMode === 'detail' ? 'active' : ''
                      }`}
                      onClick={() => setViewMode('detail')}
                    >
                      📊 詳細表示
                    </button>
                  </div>

                  {viewMode === 'detail' && (
                    <div
                      className="cmp-seg-toggle"
                      role="group"
                      aria-label="詳細表示モード"
                    >
                      <button
                        type="button"
                        className={`cmp-seg-btn ${
                          detailDensity === 'slim' ? 'active' : ''
                        }`}
                        onClick={() => setDetailDensity('slim')}
                      >
                        スリム
                      </button>
                      <button
                        type="button"
                        className={`cmp-seg-btn ${
                          detailDensity === 'full' ? 'active' : ''
                        }`}
                        onClick={() => setDetailDensity('full')}
                      >
                        フル
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {formations.length === 0 ? (
              <div className="char-modal-empty">
                「編成」シートにこのクエストの登録はまだありません。
              </div>
            ) : (
              <div className="advent-modal-formations">
                {formations.map((quest, fIdx) => {
                  const cardAttr =
                    quest.attr || detectFallbackAttr(quest.questName, quest.slots);
                  const cardGuideLinks = filterModalCardGuideLinks(
                    quest.guideLinks,
                    directGameWithUrl
                  );

                  if (viewMode === 'detail') {
                    return (
                      <FormationDetailCard
                        key={quest.id}
                        quest={quest}
                        cardAttr={cardAttr}
                        guideLinks={cardGuideLinks}
                        characters={specCharacters}
                        density={detailDensity}
                        collapsible={formations.length > 1}
                        defaultExpanded={
                          hasVisibleFormation ? quest.isVisible : fIdx === 0
                        }
                      />
                    );
                  }

                  return (
                    <div
                      key={quest.id}
                      className={`quest-card quest-attr-${cardAttr}`}
                      style={!quest.isVisible ? { opacity: 0.7 } : {}}
                    >
                      <div className="quest-card-header">
                        <div className="quest-title-group">
                          <span className="quest-category-badge">
                            {quest.category}
                          </span>
                          <h4 className="quest-name">
                            {quest.questName}
                            {!quest.isVisible && (
                              <span className="char-hidden-tag"> (非表示)</span>
                            )}
                          </h4>
                        </div>
                        <div className="quest-meta-group">
                          {quest.guardian && (
                            <span className="guardian-badge">
                              守護獣: {quest.guardian}
                            </span>
                          )}
                          {quest.updatedAt && (
                            <span className="quest-date">{quest.updatedAt}</span>
                          )}
                        </div>
                      </div>

                      <div className="quest-slots">
                        {quest.slots.map((slot, idx) => (
                          <div key={idx} className="slot-row">
                            <div className="slot-left">
                              <span className="slot-number">{slot.slotLabel}</span>
                              <span
                                className={`slot-account ${
                                  slot.account ? 'active' : 'empty'
                                }`}
                              >
                                {slot.account || '-'}
                              </span>
                              <span className="slot-char-name">
                                {slot.charName || (
                                  <span style={{ color: '#555' }}>未設定</span>
                                )}
                              </span>
                            </div>

                            <div className="slot-right">
                              {slot.fruits && (
                                <div className="slot-tag fruits-tag">
                                  <span className="tag-label">実</span>
                                  {slot.fruits}
                                </div>
                              )}
                              {slot.crest && (
                                <div className="slot-tag crest-tag">
                                  <span className="tag-label">紋章</span>
                                  {slot.crest}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      {quest.notes.length > 0 && (
                        <div className="quest-note">
                          <span className="note-icon">📝</span>
                          <div className="note-lines">
                            {quest.notes.map((line, nIdx) => (
                              <div key={nIdx}>{line}</div>
                            ))}
                          </div>
                        </div>
                      )}

                      {cardGuideLinks.length > 0 && (
                        <div className="quest-guide-links">
                          {cardGuideLinks.map((link, lIdx) => (
                            <a
                              key={`${link.url}-${lIdx}`}
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`quest-guide-link-btn is-${link.type}`}
                              title={link.url}
                            >
                              <span className="quest-guide-link-icon">
                                {link.icon}
                              </span>
                              <span>{link.label}</span>
                              <span className="quest-guide-link-ext">↗</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* フッター */}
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

export default function AdventCollectionTab({
  data,
  formationData,
  characterData = null,
  initialSearch = null,
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('すべて');
  const [selectedSource, setSelectedSource] = useState('すべて');
  const [selectedAttr, setSelectedAttr] = useState('すべて');
  const [selectedDiff, setSelectedDiff] = useState('すべて');
  const [sortMode, setSortMode] = useState('no-asc');
  const [visibleCount, setVisibleCount] = useState(200);
  const [selectedDetailItem, setSelectedDetailItem] = useState(null);

  const lastAppliedNonceRef = useRef(null);

  // 全ページ検索からの検索語引き継ぎ
  useEffect(() => {
    if (!initialSearch || !initialSearch.query) return;
    if (lastAppliedNonceRef.current === initialSearch.nonce) return;
    lastAppliedNonceRef.current = initialSearch.nonce;
    setSearchTerm(initialSearch.query);
    setStatusFilter('すべて');
    setSelectedSource('すべて');
    setSelectedAttr('すべて');
    setSelectedDiff('すべて');
    setVisibleCount(200);
  }, [initialSearch]);

  const items = useMemo(() => parseAdventCollectionRows(data), [data]);

  const parsedFormations = useMemo(
    () => parseFormationQuests(formationData),
    [formationData]
  );

  // 全体・絶級・難易度別の達成率集計（枠数ベース）＋ 入手区分一覧
  const stats = useMemo(() => {
    let totalChars = items.length;
    let totalFrames = 0;
    let unkyokuFrames = 0;
    let partialChars = 0;
    let workingChars = 0;

    let zetsukyuChars = 0;
    let zetsukyuTotalFrames = 0;
    let zetsukyuUnkyokuFrames = 0;

    const diffMap = new Map();
    const sourceCountMap = new Map();
    let hasBlankSource = false;

    items.forEach((item) => {
      totalFrames += item.maxCount;
      unkyokuFrames += item.unkyokuCount;

      if (item.luckTier === 'mid' || item.luckTier === 'low') {
        partialChars++;
      }
      if (item.inProgressSlots && item.inProgressSlots.length > 0) {
        workingChars++;
      }

      if (ZETSUKYU_DIFFS.includes(item.difficulty)) {
        zetsukyuChars++;
        zetsukyuTotalFrames += item.maxCount;
        zetsukyuUnkyokuFrames += item.unkyokuCount;
      }

      if (!diffMap.has(item.difficulty)) {
        diffMap.set(item.difficulty, {
          difficulty: item.difficulty,
          chars: 0,
          totalFrames: 0,
          unkyokuFrames: 0,
        });
      }
      const entry = diffMap.get(item.difficulty);
      entry.chars++;
      entry.totalFrames += item.maxCount;
      entry.unkyokuFrames += item.unkyokuCount;

      if (item.source) {
        sourceCountMap.set(
          item.source,
          (sourceCountMap.get(item.source) || 0) + 1
        );
      } else {
        hasBlankSource = true;
      }
    });

    const diffList = Array.from(diffMap.values())
      .map((d) => ({
        ...d,
        rate:
          d.totalFrames > 0
            ? Math.round((d.unkyokuFrames / d.totalFrames) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => {
        const ra = getDiffRank(a.difficulty);
        const rb = getDiffRank(b.difficulty);
        if (ra !== rb) return ra - rb;
        return a.difficulty.localeCompare(b.difficulty, 'ja');
      });

    const sourceList = Array.from(sourceCountMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
    if (hasBlankSource && sourceList.length > 0) {
      sourceList.push('未記入');
    }

    return {
      totalChars,
      totalFrames,
      unkyokuFrames,
      remainingFrames: totalFrames - unkyokuFrames,
      partialChars,
      workingChars,
      rate:
        totalFrames > 0
          ? Math.round((unkyokuFrames / totalFrames) * 1000) / 10
          : 0,
      zetsukyuChars,
      zetsukyuTotalFrames,
      zetsukyuUnkyokuFrames,
      zetsukyuRate:
        zetsukyuTotalFrames > 0
          ? Math.round((zetsukyuUnkyokuFrames / zetsukyuTotalFrames) * 1000) / 10
          : 0,
      diffList,
      sourceList,
    };
  }, [items]);

  // フィルタ＆ソート適用
  const filteredItems = useMemo(() => {
    const filtered = items.filter((item) => {
      if (statusFilter === 'コンプ済' && item.luckTier !== 'complete') {
        return false;
      }
      if (
        statusFilter === '複数途中' &&
        item.luckTier !== 'mid' &&
        item.luckTier !== 'low'
      ) {
        return false;
      }
      if (
        statusFilter === 'ラック上げ中' &&
        (!item.inProgressSlots || item.inProgressSlots.length === 0)
      ) {
        return false;
      }
      if (statusFilter === '未着手' && item.luckTier !== 'none') {
        return false;
      }
      if (
        statusFilter === '未コンプ' &&
        (item.luckTier === 'complete' || item.luckTier === 'excluded')
      ) {
        return false;
      }

      if (selectedSource !== 'すべて') {
        if (selectedSource === '未記入') {
          if (item.source !== '') return false;
        } else if (item.source !== selectedSource) {
          return false;
        }
      }

      if (selectedAttr !== 'すべて' && item.attr !== selectedAttr) return false;
      if (selectedDiff !== 'すべて' && item.difficulty !== selectedDiff) {
        return false;
      }

      if (searchTerm.trim() !== '') {
        const haystack = `${item.no} ${item.name} ${item.difficulty} ${item.attr} ${item.source}`;
        if (!matchesQuery(haystack, searchTerm)) return false;
      }
      return true;
    });

    const compareNoAsc = (a, b) => {
      if (a.numNo !== null && b.numNo !== null && a.numNo !== b.numNo) {
        return a.numNo - b.numNo;
      }
      if (a.no !== b.no) return a.no.localeCompare(b.no, 'ja');
      return a.rowIndex - b.rowIndex;
    };

    const tierPriorityUnfinished = {
      mid: 0,
      low: 1,
      working: 2,
      none: 3,
      complete: 4,
      excluded: 5,
    };

    const sorted = [...filtered].sort((a, b) => {
      if (sortMode === 'no-desc') {
        return compareNoAsc(b, a);
      }
      if (sortMode === 'diff') {
        const ra = getDiffRank(a.difficulty);
        const rb = getDiffRank(b.difficulty);
        if (ra !== rb) return ra - rb;
        return compareNoAsc(a, b);
      }
      if (sortMode === 'luck-desc') {
        const aDone = a.luckTier === 'complete' || a.luckTier === 'excluded' ? 1 : 0;
        const bDone = b.luckTier === 'complete' || b.luckTier === 'excluded' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        if (a.maxInProgressLuck !== b.maxInProgressLuck) {
          return b.maxInProgressLuck - a.maxInProgressLuck;
        }
        if (a.unkyokuCount !== b.unkyokuCount) {
          return b.unkyokuCount - a.unkyokuCount;
        }
        return compareNoAsc(a, b);
      }
      if (sortMode === 'partial-first') {
        const pa = tierPriorityUnfinished[a.luckTier] ?? 9;
        const pb = tierPriorityUnfinished[b.luckTier] ?? 9;
        if (pa !== pb) return pa - pb;
        if (a.maxInProgressLuck !== b.maxInProgressLuck) {
          return b.maxInProgressLuck - a.maxInProgressLuck;
        }
        return compareNoAsc(a, b);
      }
      if (sortMode === 'unfinished-first') {
        const aDone = a.luckTier === 'complete' || a.luckTier === 'excluded' ? 1 : 0;
        const bDone = b.luckTier === 'complete' || b.luckTier === 'excluded' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        const ra = getDiffRank(a.difficulty);
        const rb = getDiffRank(b.difficulty);
        if (ra !== rb) return ra - rb;
        return compareNoAsc(a, b);
      }
      return compareNoAsc(a, b);
    });

    return sorted;
  }, [
    items,
    statusFilter,
    selectedSource,
    selectedAttr,
    selectedDiff,
    searchTerm,
    sortMode,
  ]);

  // 表示中の範囲だけ編成シート照合を実行
  const visibleItems = useMemo(() => {
    return filteredItems.slice(0, visibleCount).map((item) => {
      const formations = findMatchingFormations(
        item.name,
        parsedFormations,
        item.difficulty
      );
      return { ...item, formations };
    });
  }, [filteredItems, visibleCount, parsedFormations]);

  const filteredFrameStats = useMemo(() => {
    let total = 0;
    let done = 0;
    filteredItems.forEach((item) => {
      total += item.maxCount;
      done += item.unkyokuCount;
    });
    return {
      total,
      done,
      rate: total > 0 ? ((done / total) * 100).toFixed(1) : '0.0',
    };
  }, [filteredItems]);

  const activeFilterCount =
    (searchTerm.trim() !== '' ? 1 : 0) +
    (statusFilter !== 'すべて' ? 1 : 0) +
    (selectedSource !== 'すべて' ? 1 : 0) +
    (selectedAttr !== 'すべて' ? 1 : 0) +
    (selectedDiff !== 'すべて' ? 1 : 0);

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('すべて');
    setSelectedSource('すべて');
    setSelectedAttr('すべて');
    setSelectedDiff('すべて');
    setVisibleCount(200);
  };

  if (!data || items.length === 0) {
    return (
      <div className="collection-wrapper">
        <div className="generic-table-wrapper">
          <h2 className="tab-title">🍀 降臨運極状況</h2>
          <p style={{ color: '#aaa', lineHeight: 1.7 }}>
            「降臨集め」シートのデータがまだ読み込まれていません。
            <br />
            右上の「↻」ボタンで再同期してみてね。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="collection-wrapper">
      {/* ヘッダー */}
      <div className="collection-header">
        <div>
          <h2 className="advent-title">🍀 降臨運極状況</h2>
          <p className="advent-subtitle">
            全 {stats.totalChars.toLocaleString()} 体・計{' '}
            {stats.totalFrames.toLocaleString()} 枠 ／ カードタップでラック詳細・編成・GameWith検索
          </p>
        </div>
      </div>

      {/* 1. 全体 ＆ 絶級 進捗サマリー（枠数ベース） */}
      <div className="collection-hero-grid">
        <div className="collection-hero-card is-overall">
          <div className="collection-hero-top">
            <span className="collection-hero-label">🍀 全体 運極達成状況</span>
            <span className="collection-hero-rate">{stats.rate.toFixed(1)}%</span>
          </div>
          <div className="collection-hero-nums">
            <strong>{stats.unkyokuFrames.toLocaleString()}</strong>
            <span className="collection-hero-slash">
              / {stats.totalFrames.toLocaleString()} 枠
            </span>
            <span className="collection-hero-rem">
              （残り {stats.remainingFrames.toLocaleString()} 枠 ／ ラック上げ中{' '}
              {stats.workingChars} 体）
            </span>
          </div>
          <div className="collection-progress-track">
            <div
              className="collection-progress-fill is-overall"
              style={{ width: `${Math.min(100, stats.rate)}%` }}
            />
          </div>
        </div>

        {stats.zetsukyuTotalFrames > 0 && (
          <div className="collection-hero-card is-zetsukyu">
            <div className="collection-hero-top">
              <span className="collection-hero-label">
                ⚔️ 絶級（超絶〜滅絶）達成状況
              </span>
              <span className="collection-hero-rate is-zetsukyu">
                {stats.zetsukyuRate.toFixed(1)}%
              </span>
            </div>
            <div className="collection-hero-nums">
              <strong>{stats.zetsukyuUnkyokuFrames.toLocaleString()}</strong>
              <span className="collection-hero-slash">
                / {stats.zetsukyuTotalFrames.toLocaleString()} 枠
              </span>
              <span className="collection-hero-rem">
                （残り{' '}
                {(
                  stats.zetsukyuTotalFrames - stats.zetsukyuUnkyokuFrames
                ).toLocaleString()}{' '}
                枠 ／ {stats.zetsukyuChars} 体）
              </span>
            </div>
            <div className="collection-progress-track">
              <div
                className="collection-progress-fill is-zetsukyu"
                style={{ width: `${Math.min(100, stats.zetsukyuRate)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 2. 難易度別達成カード（枠数ベース・タップで絞り込み切替） */}
      <div className="collection-diff-grid">
        {stats.diffList.map((d) => {
          const isSelected = selectedDiff === d.difficulty;
          const diffClass = getCollectionDiffClass(d.difficulty);
          return (
            <button
              key={d.difficulty}
              type="button"
              className={`collection-diff-card ${diffClass} ${
                isSelected ? 'selected' : ''
              }`}
              onClick={() => {
                setSelectedDiff((prev) =>
                  prev === d.difficulty ? 'すべて' : d.difficulty
                );
                setVisibleCount(200);
              }}
              title={`${d.difficulty}で絞り込む（${d.chars}キャラ）`}
            >
              <div className="collection-diff-top">
                <span className={`advent-diff-badge ${diffClass}`}>
                  {d.difficulty}
                </span>
                <span className="collection-diff-rate">{d.rate.toFixed(0)}%</span>
              </div>
              <div className="collection-diff-count">
                <strong>{d.unkyokuFrames}</strong>
                <span> / {d.totalFrames}</span>
              </div>
              <div className="collection-progress-track thin">
                <div
                  className={`collection-progress-fill ${diffClass}`}
                  style={{ width: `${Math.min(100, d.rate)}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. 折りたたみ式フィルター＆検索バー */}
      <FilterAccordion
        title="検索・絞り込み"
        activeCount={activeFilterCount}
        summary={`${filteredItems.length.toLocaleString()} 体`}
        onReset={handleResetFilters}
        className="collection-filter-box"
        openSignal={initialSearch?.nonce || null}
      >
        <div className="collection-search-row">
          <input
            type="text"
            className="search-input"
            style={{ marginBottom: 0, flex: 1 }}
            placeholder="キャラ名・No.・入手で検索（,区切りで複数検索）..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setVisibleCount(200);
            }}
          />
          <select
            className="collection-sort-select"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value)}
            aria-label="並び替え"
          >
            <option value="no-asc">並び順: No.昇順</option>
            <option value="no-desc">並び順: No.降順</option>
            <option value="luck-desc">並び順: あと少しで運極順（ラック高い順）</option>
            <option value="partial-first">並び順: 途中・ラック上げ中を先頭に</option>
            <option value="unfinished-first">並び順: 未コンプを先頭に</option>
            <option value="diff">並び順: 難易度順</option>
          </select>
        </div>

        {/* 運極ステータス */}
        <div className="filter-row" style={{ alignItems: 'center' }}>
          <span className="filter-label" style={{ width: '74px', marginTop: 0 }}>
            ステータス:
          </span>
          <div className="attr-filters">
            {[
              { val: 'すべて', label: 'すべて', cls: '' },
              { val: 'コンプ済', label: '🍀 コンプ済', cls: 'is-done' },
              { val: '複数途中', label: '🌱 複数途中', cls: 'is-partial' },
              { val: 'ラック上げ中', label: '🔨 ラック上げ中', cls: 'is-working' },
              { val: '未着手', label: '未着手', cls: '' },
              { val: '未コンプ', label: '未コンプ', cls: '' },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                className={`attr-btn collection-status-btn ${opt.cls} ${
                  statusFilter === opt.val ? 'active' : ''
                }`}
                onClick={() => {
                  setStatusFilter(opt.val);
                  setVisibleCount(200);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 入手フィルタ（H列） */}
        {stats.sourceList.length > 0 && (
          <div className="filter-row" style={{ alignItems: 'center' }}>
            <span className="filter-label" style={{ width: '74px', marginTop: 0 }}>
              入手:
            </span>
            <div className="attr-filters">
              <button
                type="button"
                className={`attr-btn collection-diff-btn ${
                  selectedSource === 'すべて' ? 'active' : ''
                }`}
                onClick={() => {
                  setSelectedSource('すべて');
                  setVisibleCount(200);
                }}
              >
                すべて
              </button>
              {stats.sourceList.map((src) => (
                <button
                  key={src}
                  type="button"
                  className={`attr-btn collection-diff-btn ${
                    selectedSource === src ? 'active' : ''
                  }`}
                  onClick={() => {
                    setSelectedSource((prev) => (prev === src ? 'すべて' : src));
                    setVisibleCount(200);
                  }}
                >
                  {src}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 属性フィルタ */}
        <div className="filter-row" style={{ alignItems: 'center' }}>
          <span className="filter-label" style={{ width: '74px', marginTop: 0 }}>
            属性:
          </span>
          <div className="attr-filters">
            <button
              type="button"
              className={`attr-btn ${selectedAttr === 'すべて' ? 'active' : ''}`}
              onClick={() => {
                setSelectedAttr('すべて');
                setVisibleCount(200);
              }}
            >
              すべて
            </button>
            {VALID_ATTRS.map((attr) => (
              <button
                key={attr}
                type="button"
                className={`attr-btn attr-${attr} ${
                  selectedAttr === attr ? 'active' : ''
                }`}
                onClick={() => {
                  setSelectedAttr((prev) => (prev === attr ? 'すべて' : attr));
                  setVisibleCount(200);
                }}
              >
                {attr}
              </button>
            ))}
          </div>
        </div>

        {/* 難易度フィルタ */}
        <div className="filter-row" style={{ alignItems: 'center' }}>
          <span className="filter-label" style={{ width: '74px', marginTop: 0 }}>
            難易度:
          </span>
          <div className="attr-filters">
            <button
              type="button"
              className={`attr-btn collection-diff-btn ${
                selectedDiff === 'すべて' ? 'active' : ''
              }`}
              onClick={() => {
                setSelectedDiff('すべて');
                setVisibleCount(200);
              }}
            >
              すべて
            </button>
            {stats.diffList.map((d) => (
              <button
                key={d.difficulty}
                type="button"
                className={`attr-btn collection-diff-btn ${getCollectionDiffClass(
                  d.difficulty
                )} ${selectedDiff === d.difficulty ? 'active' : ''}`}
                onClick={() => {
                  setSelectedDiff((prev) =>
                    prev === d.difficulty ? 'すべて' : d.difficulty
                  );
                  setVisibleCount(200);
                }}
              >
                {d.difficulty}
              </button>
            ))}
          </div>
        </div>

        {/* 件数サマリー＆リセット */}
        <div className="collection-result-bar">
          <span className="collection-result-text">
            表示: <strong>{filteredItems.length.toLocaleString()}</strong> 体
            （運極 <strong>{filteredFrameStats.done.toLocaleString()}</strong> /{' '}
            <strong>{filteredFrameStats.total.toLocaleString()}</strong> 枠 ／{' '}
            {filteredFrameStats.rate}%）
          </span>
          {activeFilterCount > 0 && (
            <button
              type="button"
              className="orb-clear-btn"
              onClick={handleResetFilters}
            >
              絞り込みをリセット
            </button>
          )}
        </div>
      </FilterAccordion>

      {/* 4. キャラ一覧グリッド（カード全体クリックで詳細モーダル表示） */}
      {filteredItems.length === 0 ? (
        <div className="sch-search-empty">
          条件に一致する降臨キャラは見つかりませんでした。
        </div>
      ) : (
        <>
          <div className="collection-list-grid">
            {visibleItems.map((item) => {
              const diffClass = getCollectionDiffClass(item.difficulty);
              const hasFormation = item.formations.length > 0;
              const cardTierClass =
                item.luckTier === 'complete'
                  ? 'is-unkyoku'
                  : item.luckTier === 'mid'
                  ? 'is-unkyoku-mid'
                  : item.luckTier === 'low'
                  ? 'is-unkyoku-low'
                  : item.luckTier === 'working'
                  ? 'is-unkyoku-working'
                  : item.luckTier === 'excluded'
                  ? 'is-excluded'
                  : 'is-unfinished';

              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  className={`collection-char-card is-clickable ${diffClass} ${cardTierClass}`}
                  onClick={() => setSelectedDetailItem(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedDetailItem(item);
                    }
                  }}
                >
                  <div className="collection-char-left">
                    <span className="collection-char-no">
                      {item.no ? `No.${item.no}` : '-'}
                    </span>
                    {item.attr && (
                      <span className={`attr attr-${item.attr} collection-attr-mini`}>
                        {item.attr}
                      </span>
                    )}
                    <span className={`advent-diff-badge ${diffClass}`}>
                      {item.difficulty}
                    </span>
                    <span className="collection-char-name">{item.name}</span>
                  </div>

                  <div className="collection-char-right">
                    {hasFormation && (
                      <span
                        className="collection-has-formation-dot"
                        title={`編成登録あり (${item.formations.length}件)`}
                      >
                        📋
                      </span>
                    )}
                    <span className={`collection-luck-pill tier-${item.luckTier}`}>
                      {formatCompactLuckLabel(item)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredItems.length > visibleCount && (
            <div className="collection-more-actions">
              <button
                type="button"
                className="daily-more-btn"
                onClick={() => setVisibleCount((prev) => prev + 200)}
              >
                さらに200体を表示（残り{' '}
                {(filteredItems.length - visibleCount).toLocaleString()} 体）
              </button>
              <button
                type="button"
                className="sch-btn"
                onClick={() => setVisibleCount(filteredItems.length)}
              >
                すべて表示
              </button>
            </div>
          )}
        </>
      )}

      {/* 降臨キャラ詳細モーダル */}
      <CollectionDetailModal
        item={selectedDetailItem}
        formations={selectedDetailItem ? selectedDetailItem.formations : []}
        characterData={characterData}
        onClose={() => setSelectedDetailItem(null)}
      />
    </div>
  );
}