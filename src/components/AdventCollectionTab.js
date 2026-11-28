import React, { useState, useMemo } from 'react';
import { parseFormationQuests } from './FormationTab';
import {
  findMatchingFormations,
  QuestFormationModal,
} from './AdventTab';

const VALID_ATTRS = ['火', '水', '木', '光', '闇'];
const ZETSUKYU_DIFFS = ['滅絶', '黎絶', '轟絶', '爆絶', '爆絶EX', '超絶', '超絶・廻','超絶EX' ];

// 難易度の表示優先順（シートに他の難易度があっても末尾に自動追加）
const DIFF_ORDER = [
  '滅絶',
  '黎絶',
  '轟絶',
  '爆絶',
  '超絶',
  '超絶・廻',
  '超究極',
  '激究極',
  '究極',
  '極',
  'EX',
];

const isCheckedValue = (val) => {
  return (
    val === true ||
    val === 1 ||
    String(val || '').trim().toUpperCase() === 'TRUE' ||
    String(val || '').trim() === '○' ||
    String(val || '').trim() === '済'
  );
};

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

// GameWithのキャラ・攻略検索URLを生成
const buildCollectionSearchUrl = (charName, difficulty) => {
  const keywords = ['モンスト', charName, difficulty, 'gamewith']
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .join(' ');
  return `https://www.google.com/search?q=${encodeURIComponent(keywords)}`;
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

// 「降臨集め」シート（[No., 属性, 難易度, キャラ名, 運極]）を配列に変換（App.jsのサマリー表示でも利用）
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
    const isUnkyoku = isCheckedValue(row[4]);

    if (!name) continue;

    list.push({
      id: `${rawNo || i}-${difficulty}-${name}-${i}`,
      rowIndex: i,
      no: rawNo,
      numNo,
      attr,
      difficulty,
      name,
      isUnkyoku,
    });
  }

  return list;
}

export default function AdventCollectionTab({
  data,
  formationData,
  onJumpToFormation,
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('すべて'); // すべて | 運極済 | 未運極
  const [selectedAttr, setSelectedAttr] = useState('すべて');
  const [selectedDiff, setSelectedDiff] = useState('すべて');
  const [sortMode, setSortMode] = useState('no-asc'); // no-asc | no-desc | diff | unfinished-first
  const [visibleCount, setVisibleCount] = useState(200);
  const [selectedQuestModal, setSelectedQuestModal] = useState(null);

  const items = useMemo(() => parseAdventCollectionRows(data), [data]);

  const parsedFormations = useMemo(
    () => parseFormationQuests(formationData),
    [formationData]
  );

  // 全体・絶級・難易度別の達成率集計
  const stats = useMemo(() => {
    const total = items.length;
    let unkyoku = 0;
    let zetsukyuTotal = 0;
    let zetsukyuUnkyoku = 0;
    const diffMap = new Map();

    items.forEach((item) => {
      if (item.isUnkyoku) unkyoku++;

      if (ZETSUKYU_DIFFS.includes(item.difficulty)) {
        zetsukyuTotal++;
        if (item.isUnkyoku) zetsukyuUnkyoku++;
      }

      if (!diffMap.has(item.difficulty)) {
        diffMap.set(item.difficulty, {
          difficulty: item.difficulty,
          total: 0,
          unkyoku: 0,
        });
      }
      const entry = diffMap.get(item.difficulty);
      entry.total++;
      if (item.isUnkyoku) entry.unkyoku++;
    });

    const diffList = Array.from(diffMap.values())
      .map((d) => ({
        ...d,
        rate: d.total > 0 ? Math.round((d.unkyoku / d.total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => {
        const ra = getDiffRank(a.difficulty);
        const rb = getDiffRank(b.difficulty);
        if (ra !== rb) return ra - rb;
        return a.difficulty.localeCompare(b.difficulty, 'ja');
      });

    return {
      total,
      unkyoku,
      remaining: total - unkyoku,
      rate: total > 0 ? Math.round((unkyoku / total) * 1000) / 10 : 0,
      zetsukyuTotal,
      zetsukyuUnkyoku,
      zetsukyuRate:
        zetsukyuTotal > 0
          ? Math.round((zetsukyuUnkyoku / zetsukyuTotal) * 1000) / 10
          : 0,
      diffList,
    };
  }, [items]);

  // フィルタ＆ソート適用
  const filteredItems = useMemo(() => {
    const filtered = items.filter((item) => {
      if (statusFilter === '運極済' && !item.isUnkyoku) return false;
      if (statusFilter === '未運極' && item.isUnkyoku) return false;
      if (selectedAttr !== 'すべて' && item.attr !== selectedAttr) return false;
      if (selectedDiff !== 'すべて' && item.difficulty !== selectedDiff) {
        return false;
      }

      if (searchTerm.trim() !== '') {
        const haystack = `${item.no} ${item.name} ${item.difficulty} ${item.attr}`;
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
      if (sortMode === 'unfinished-first') {
        if (a.isUnkyoku !== b.isUnkyoku) return a.isUnkyoku ? 1 : -1;
        const ra = getDiffRank(a.difficulty);
        const rb = getDiffRank(b.difficulty);
        if (ra !== rb) return ra - rb;
        return compareNoAsc(a, b);
      }
      return compareNoAsc(a, b);
    });

    return sorted;
  }, [items, statusFilter, selectedAttr, selectedDiff, searchTerm, sortMode]);

  // 表示中の範囲だけ編成シート照合を実行（絶級のみ対象にして誤爆防止＆高速化）
  const visibleItems = useMemo(() => {
    return filteredItems.slice(0, visibleCount).map((item) => {
      const isZetsukyu = ZETSUKYU_DIFFS.includes(item.difficulty);
      const formations = isZetsukyu
        ? findMatchingFormations(item.name, parsedFormations, item.difficulty)
        : [];
      return { ...item, formations };
    });
  }, [filteredItems, visibleCount, parsedFormations]);

  const filteredUnkyokuCount = useMemo(
    () => filteredItems.filter((item) => item.isUnkyoku).length,
    [filteredItems]
  );

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('すべて');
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
            GASを最新バージョンで再デプロイ＆キャッシュ更新してから、右上の「↻」ボタンで再同期してみてね。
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
            「降臨集め」シートの運極達成状況（全 {stats.total.toLocaleString()} 体）／ 難易度カードをタップして即絞り込み
          </p>
        </div>
      </div>

      {/* 1. 全体 ＆ 絶級 進捗サマリー */}
      <div className="collection-hero-grid">
        <div className="collection-hero-card is-overall">
          <div className="collection-hero-top">
            <span className="collection-hero-label">🍀 全体 運極達成状況</span>
            <span className="collection-hero-rate">{stats.rate.toFixed(1)}%</span>
          </div>
          <div className="collection-hero-nums">
            <strong>{stats.unkyoku.toLocaleString()}</strong>
            <span className="collection-hero-slash">
              / {stats.total.toLocaleString()} 体
            </span>
            <span className="collection-hero-rem">
              （未運極 {stats.remaining.toLocaleString()} 体）
            </span>
          </div>
          <div className="collection-progress-track">
            <div
              className="collection-progress-fill is-overall"
              style={{ width: `${Math.min(100, stats.rate)}%` }}
            />
          </div>
        </div>

        {stats.zetsukyuTotal > 0 && (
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
              <strong>{stats.zetsukyuUnkyoku.toLocaleString()}</strong>
              <span className="collection-hero-slash">
                / {stats.zetsukyuTotal.toLocaleString()} 体
              </span>
              <span className="collection-hero-rem">
                （残り {(stats.zetsukyuTotal - stats.zetsukyuUnkyoku).toLocaleString()} 体）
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

      {/* 2. 難易度別達成カード（タップで絞り込み切替） */}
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
              title={`${d.difficulty}で絞り込む`}
            >
              <div className="collection-diff-top">
                <span className={`advent-diff-badge ${diffClass}`}>
                  {d.difficulty}
                </span>
                <span className="collection-diff-rate">{d.rate.toFixed(0)}%</span>
              </div>
              <div className="collection-diff-count">
                <strong>{d.unkyoku}</strong>
                <span> / {d.total}</span>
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

      {/* 3. フィルター＆検索バー（上部固定） */}
      <div className="filter-section collection-filter-box">
        <div className="collection-search-row">
          <input
            type="text"
            className="search-input"
            style={{ marginBottom: 0, flex: 1 }}
            placeholder="キャラ名・No.で検索（,区切りで複数検索）..."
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
            <option value="diff">並び順: 難易度順</option>
            <option value="unfinished-first">並び順: 未運極を先頭に</option>
          </select>
        </div>

        {/* 運極ステータス */}
        <div className="filter-row" style={{ alignItems: 'center' }}>
          <span className="filter-label" style={{ width: '74px', marginTop: 0 }}>
            ステータス:
          </span>
          <div className="attr-filters">
            {['すべて', '🍀 運極済', '未運極'].map((label) => {
              const val = label === '🍀 運極済' ? '運極済' : label;
              return (
                <button
                  key={val}
                  type="button"
                  className={`attr-btn collection-status-btn ${
                    val === '運極済' ? 'is-done' : ''
                  } ${statusFilter === val ? 'active' : ''}`}
                  onClick={() => {
                    setStatusFilter(val);
                    setVisibleCount(200);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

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
            表示件数: <strong>{filteredItems.length.toLocaleString()}</strong> 体
            （うち運極 <strong>{filteredUnkyokuCount.toLocaleString()}</strong> 体 ／{' '}
            {filteredItems.length > 0
              ? ((filteredUnkyokuCount / filteredItems.length) * 100).toFixed(1)
              : '0.0'}
            %）
          </span>
          {(searchTerm !== '' ||
            statusFilter !== 'すべて' ||
            selectedAttr !== 'すべて' ||
            selectedDiff !== 'すべて') && (
            <button
              type="button"
              className="orb-clear-btn"
              onClick={handleResetFilters}
            >
              絞り込みをリセット
            </button>
          )}
        </div>
      </div>

      {/* 4. キャラ一覧グリッド */}
      {filteredItems.length === 0 ? (
        <div className="sch-search-empty">
          条件に一致する降臨キャラは見つかりませんでした。
        </div>
      ) : (
        <>
          <div className="collection-list-grid">
            {visibleItems.map((item) => {
              const diffClass = getCollectionDiffClass(item.difficulty);
              const searchUrl = buildCollectionSearchUrl(
                item.name,
                item.difficulty
              );
              const hasFormation = item.formations.length > 0;

              return (
                <div
                  key={item.id}
                  className={`collection-char-card ${diffClass} ${
                    item.isUnkyoku ? 'is-unkyoku' : 'is-unfinished'
                  }`}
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
                    <a
                      href={searchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="advent-quest-link"
                      title="GameWithで検索"
                    >
                      <span className="advent-quest-name">{item.name}</span>
                      <span className="advent-ext-icon">↗</span>
                    </a>
                  </div>

                  <div className="collection-char-right">
                    {hasFormation && (
                      <button
                        type="button"
                        className="advent-formation-btn compact"
                        onClick={() =>
                          setSelectedQuestModal({
                            name: item.name,
                            difficulty: item.difficulty,
                            attr: item.attr,
                            isUnkyoku: item.isUnkyoku,
                            formations: item.formations,
                          })
                        }
                      >
                        📋 編成
                      </button>
                    )}
                    {item.isUnkyoku ? (
                      <span className="collection-luck-pill is-done">🍀 運極</span>
                    ) : (
                      <span className="collection-luck-pill is-none">未</span>
                    )}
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

      {/* 絶級編成確認モーダル */}
      <QuestFormationModal
        questInfo={selectedQuestModal}
        onClose={() => setSelectedQuestModal(null)}
        onJumpToFormation={onJumpToFormation}
      />
    </div>
  );
}