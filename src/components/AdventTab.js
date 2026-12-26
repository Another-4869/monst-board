// 降臨タブ（絶級スケジュール・履歴・編成モーダル・お気に入り対応）

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  parseFormationQuests,
  detectFallbackAttr,
} from './FormationTab';
import {
  matchesMultiSearch,
  hasEffectiveSearchQuery,
} from '../utils/searchHelper';
import { parseCharactersForSpecLookup } from '../utils/charaSpecHelper';
import FilterAccordion from './FilterAccordion';
import FormationDetailCard from './FormationDetailCard';

const DIFFICULTIES = ['すべて', '滅絶', '黎絶', '轟絶', '爆絶'];
const ZETSUKYU_DIFFS = ['滅絶', '黎絶', '轟絶', '爆絶'];
const VALID_ATTRS = ['火', '水', '木', '光', '闇'];
const DIFF_SORT_ORDER = {
  滅絶: 1,
  黎絶: 2,
  轟絶: 3,
  爆絶: 4,
};
const DOW_LABELS = ['日', '月', '火', '水', '木', '金', '土'];

// 絶級降臨の自動リンク対象から除外する編成カテゴリ
const EXCLUDED_FORMATION_CATEGORIES = [
  '星墓',
  '天魔',
  '禁忌',
  '未開',
  '覇者',
  '神殿',
  'ノマクエ',
  '守護獣',
  '試練',
  '庭園',
  '書庫',
  'コラボ',
];

export const getDifficultyClass = (diff) => {
  switch (diff) {
    case '滅絶':
      return 'diff-metsuzetsu';
    case '黎絶':
      return 'diff-reizetsu';
    case '轟絶':
      return 'diff-gouzetsu';
    case '爆絶':
      return 'diff-bakuzetsu';
    default:
      return 'diff-other';
  }
};

// GameWith攻略記事用のGoogle検索URLを生成（ホーム画面・降臨タブ・編成タブ共通）
export const buildGameWithQuestSearchUrl = (questName, difficulty = '') => {
  const qName = String(questName || '').trim();
  const catOrDiff = String(difficulty || '').trim();
  const includeCat = catOrDiff && catOrDiff !== '未分類' && !qName.includes(catOrDiff);

  const keywords = ['モンスト', includeCat ? catOrDiff : '', qName, '攻略', 'gamewith']
    .filter(Boolean)
    .join(' ');
  return `https://www.google.com/search?q=${encodeURIComponent(keywords)}`;
};

// 編成一覧の中から登録済みのGameWith直リンクを取得（表示中編成を優先）
export const findDirectGameWithUrlFromFormations = (formations = []) => {
  if (!Array.isArray(formations) || formations.length === 0) return '';
  const ordered = [...formations].sort(
    (a, b) => Number(Boolean(b.isVisible)) - Number(Boolean(a.isVisible))
  );
  for (let i = 0; i < ordered.length; i++) {
    const links = ordered[i]?.guideLinks;
    if (!Array.isArray(links)) continue;
    const gw = links.find((l) => l.type === 'gamewith' && l.url);
    if (gw) return gw.url;
  }
  return '';
};

// モーダル上部のGameWith直リンクと重複するURLを編成カード下部から除外
export const filterModalCardGuideLinks = (
  guideLinks = [],
  directGameWithUrl = ''
) => {
  if (!Array.isArray(guideLinks) || guideLinks.length === 0) return [];
  const normDirect = String(directGameWithUrl || '').trim().replace(/\/+$/, '');
  if (!normDirect) return guideLinks;
  return guideLinks.filter(
    (link) => String(link?.url || '').trim().replace(/\/+$/, '') !== normDirect
  );
};

// ラックセル値を 0〜99 の数値に正規化（旧チェックボックスの TRUE 互換付き）
export const parseLuckNumber = (val) => {
  if (val === null || val === undefined || val === '') return 0;
  if (val === true) return 99;
  const str = String(val).trim().toUpperCase();
  if (!str || str === 'FALSE') return 0;
  if (str === 'TRUE' || str === '○' || str === '済' || str === '運極') return 99;
  const num = Number(str);
  if (!isNaN(num)) {
    return Math.max(0, Math.min(99, Math.floor(num)));
  }
  return 0;
};

// 運極の進捗段階を返す（complete:緑 / mid:黄緑 / low:黄 / working:水色(制作中) / none:未 / excluded:対象外）
export const getLuckTier = (unkyokuCount, maxCount, hasInProgress = false) => {
  if (maxCount <= 0) return 'excluded';
  if (unkyokuCount >= maxCount) return 'complete';
  if (unkyokuCount <= 0) {
    return hasInProgress ? 'working' : 'none';
  }
  if (maxCount >= 3 && unkyokuCount === 1) return 'low';
  return 'mid';
};

// スケジュール・ホーム・モーダル用の運極＆途中ラックバッジ表記を生成
export const formatScheduleLuckBadge = (
  unkyokuCount,
  maxCount,
  inProgressSlots = [],
  isModal = false
) => {
  if (maxCount <= 0) return null;

  const hasWorking = Array.isArray(inProgressSlots) && inProgressSlots.length > 0;
  if (unkyokuCount <= 0 && !hasWorking) return null;

  const isComplete = unkyokuCount >= maxCount;
  const workingModalText = hasWorking ? `${inProgressSlots.join('・')}/99` : '';
  const workingCompactText = hasWorking ? inProgressSlots.join('・') : '';

  if (maxCount === 1) {
    if (isComplete) {
      return isModal ? '🍀 運極済 (99)' : '🍀';
    }
    return isModal ? `🔨 制作中 ${workingModalText}` : `${workingCompactText}/99`;
  }

  if (isComplete) {
    return isModal
      ? `🍀 運極済 (${unkyokuCount}/${maxCount})`
      : `🍀 ${unkyokuCount}/${maxCount}`;
  }

  if (unkyokuCount > 0) {
    if (hasWorking) {
      return isModal
        ? `🍀 運極 ${unkyokuCount}/${maxCount} (制作中 ${workingModalText})`
        : `🍀 ${unkyokuCount}/${maxCount} (${Math.max(...inProgressSlots)})`;
    }
    return isModal
      ? `🍀 運極 ${unkyokuCount}/${maxCount}`
      : `🍀 ${unkyokuCount}/${maxCount}`;
  }

  // 運極0体かつ制作中ラックあり（カード上は短縮表記: 79 (0/2)）
  return isModal
    ? `🔨 制作中 ${workingModalText} (0/${maxCount})`
    : `${workingCompactText} (0/${maxCount})`;
};

// 1行分の「降臨集め」データを新9列・旧5列どちらにも対応して正規化
export const normalizeCollectionRow = (row) => {
  if (!row) return null;

  const isNewFormat = row.length >= 6;
  let rawSlots = [];
  let maxCount = 1;
  let source = '';

  if (isNewFormat) {
    rawSlots = [
      parseLuckNumber(row[4]),
      parseLuckNumber(row[5]),
      parseLuckNumber(row[6]),
    ];
    source = row[7] !== null && row[7] !== undefined ? String(row[7]).trim() : '';

    const rawMax = row[8];
    if (
      rawMax !== null &&
      rawMax !== undefined &&
      String(rawMax).trim() !== '' &&
      !isNaN(Number(rawMax))
    ) {
      maxCount = Math.max(0, Math.min(3, Math.floor(Number(rawMax))));
    } else {
      const nonZeroLen = rawSlots.filter((v) => v > 0).length;
      maxCount = Math.max(1, nonZeroLen);
    }
  } else {
    rawSlots = [parseLuckNumber(row[4])];
    maxCount = 1;
    source = '';
  }

  const slots = maxCount === 0 ? [] : rawSlots.slice(0, maxCount);
  const unkyokuCount = slots.filter((v) => v >= 99).length;
  const inProgressSlots = slots.filter((v) => v > 0 && v < 99);
  const maxInProgressLuck =
    inProgressSlots.length > 0 ? Math.max(...inProgressSlots) : 0;
  const totalLuckSum = slots.reduce((sum, v) => sum + v, 0);
  const luckTier = getLuckTier(
    unkyokuCount,
    maxCount,
    inProgressSlots.length > 0
  );

  return {
    slots,
    unkyokuCount,
    maxCount,
    inProgressSlots,
    maxInProgressLuck,
    totalLuckSum,
    source,
    luckTier,
    isComplete: luckTier === 'complete',
    isAnyUnkyoku: unkyokuCount > 0,
  };
};

// シートの日時セル（ISO文字列 or yyyy/MM/dd HH:mm）をDateへ変換
const parseAdventCellDate = (val) => {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date && !isNaN(val.getTime())) return val;

  const str = String(val).trim();
  if (!str) return null;

  if (str.includes('T') || /^\d{4}-\d{2}-\d{2}/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) return d;
  }

  const m = str.match(
    /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (m) {
    const d = new Date(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      m[4] ? Number(m[4]) : 12,
      m[5] ? Number(m[5]) : 0,
      m[6] ? Number(m[6]) : 0
    );
    if (!isNaN(d.getTime())) return d;
  }

  return null;
};

const pad2 = (n) => String(n).padStart(2, '0');

const formatDayRangeLabel = (startDate, endDate) => {
  const sDow = DOW_LABELS[startDate.getDay()];
  const eDow = DOW_LABELS[endDate.getDay()];
  const sStr = `${startDate.getMonth() + 1}/${startDate.getDate()}(${sDow}) ${pad2(
    startDate.getHours()
  )}:${pad2(startDate.getMinutes())}`;
  const eStr = `${endDate.getMonth() + 1}/${endDate.getDate()}(${eDow}) ${pad2(
    endDate.getHours()
  )}:${pad2(endDate.getMinutes())}`;
  return `${sStr} 〜 ${eStr}`;
};

// 括弧・難易度ラベルを除去（スペース区切りは残す）
const stripQuestDecoration = (str) => {
  return String(str || '')
    .normalize('NFKC')
    .replace(/【[^】]*】/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/（[^）]*）/g, ' ')
    .replace(/(滅絶|黎絶|轟絶|爆絶)/g, ' ')
    .trim();
};

// 照合用の正規化（中点・記号・空白のゆれを吸収）
const normalizeQuestToken = (str) => {
  return String(str || '')
    .normalize('NFKC')
    .replace(/[\s・･\-ー_]/g, '')
    .toLowerCase()
    .trim();
};

// 「降臨集め」シートを高速照合用インデックスに変換
export function parseAdventCollectionSheet(rows) {
  const byDiffAndName = new Map();
  const byZetsukyuName = new Map();
  const byAnyName = new Map();

  if (!Array.isArray(rows) || rows.length <= 1) {
    return { byDiffAndName, byZetsukyuName, byAnyName };
  }

  const upsert = (map, key, entry) => {
    const prev = map.get(key);
    if (
      !prev ||
      entry.unkyokuCount > prev.unkyokuCount ||
      (entry.unkyokuCount === prev.unkyokuCount &&
        entry.totalLuckSum > prev.totalLuckSum) ||
      (entry.unkyokuCount === prev.unkyokuCount &&
        entry.totalLuckSum === prev.totalLuckSum &&
        entry.maxCount > prev.maxCount)
    ) {
      map.set(key, entry);
    }
  };

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;

    const no =
      row[0] !== null && row[0] !== undefined ? String(row[0]).trim() : '';
    const rawAttr = String(row[1] || '').trim();
    const attr = VALID_ATTRS.includes(rawAttr) ? rawAttr : '';
    const difficulty = String(row[2] || '').trim();
    const name = String(row[3] || '').trim();

    if (!name) continue;

    const nameKey = normalizeQuestToken(stripQuestDecoration(name));
    if (!nameKey) continue;

    const luck = normalizeCollectionRow(row);
    const diffKey = normalizeQuestToken(difficulty);
    const entry = {
      no,
      attr,
      difficulty,
      name,
      ...luck,
    };

    if (diffKey) {
      upsert(byDiffAndName, `${diffKey}__${nameKey}`, entry);
    }
    if (ZETSUKYU_DIFFS.includes(difficulty)) {
      upsert(byZetsukyuName, nameKey, entry);
    }
    upsert(byAnyName, nameKey, entry);
  }

  return { byDiffAndName, byZetsukyuName, byAnyName };
}

// 降臨クエスト名・難易度から「降臨集め」シートの登録情報（運極進捗・ラック・属性等）を引く
export function findAdventCollectionInfo(bossName, difficulty, collectionIndex) {
  if (!bossName || !collectionIndex) return null;
  const nameKey = normalizeQuestToken(stripQuestDecoration(bossName));
  if (!nameKey) return null;

  const diffKey = normalizeQuestToken(difficulty);
  if (diffKey) {
    const exact = collectionIndex.byDiffAndName.get(`${diffKey}__${nameKey}`);
    if (exact) return exact;
  }

  const zetsukyuHit = collectionIndex.byZetsukyuName.get(nameKey);
  if (zetsukyuHit) return zetsukyuHit;

  return collectionIndex.byAnyName.get(nameKey) || null;
}

// 「降臨履歴」シートの2次元配列を日別スケジュール配列に変換
export function parseAdventHistorySheet(rows) {
  if (!Array.isArray(rows) || rows.length <= 1) return [];

  const dayMap = new Map();

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;

    const startDate = parseAdventCellDate(row[0]);
    const rawEndDate = parseAdventCellDate(row[1]);
    const difficulty = String(row[2] || '').trim();
    const name = String(row[3] || '').trim();

    if (!startDate || !difficulty || !name) continue;

    const endDate =
      rawEndDate || new Date(startDate.getTime() + 24 * 60 * 60 * 1000 - 1000);
    const dateKey = `${startDate.getFullYear()}-${pad2(
      startDate.getMonth() + 1
    )}-${pad2(startDate.getDate())}`;

    if (!dayMap.has(dateKey)) {
      dayMap.set(dateKey, {
        dateKey,
        year: startDate.getFullYear(),
        shortDate: `${startDate.getMonth() + 1}/${startDate.getDate()}(${
          DOW_LABELS[startDate.getDay()]
        })`,
        label: formatDayRangeLabel(startDate, endDate),
        startMs: startDate.getTime(),
        endMs: endDate.getTime(),
        quests: [],
        seenQuestKeys: new Set(),
      });
    }

    const dayObj = dayMap.get(dateKey);
    const qKey = `${difficulty}__${name}`;
    if (!dayObj.seenQuestKeys.has(qKey)) {
      dayObj.seenQuestKeys.add(qKey);
      dayObj.quests.push({ name, difficulty });
    }
  }

  const days = Array.from(dayMap.values()).map((d) => {
    const sortedQuests = d.quests.sort((a, b) => {
      const oa = DIFF_SORT_ORDER[a.difficulty] || 99;
      const ob = DIFF_SORT_ORDER[b.difficulty] || 99;
      if (oa !== ob) return oa - ob;
      return a.name.localeCompare(b.name, 'ja');
    });
    return {
      dateKey: d.dateKey,
      year: d.year,
      shortDate: d.shortDate,
      label: d.label,
      startMs: d.startMs,
      endMs: d.endMs,
      quests: sortedQuests,
    };
  });

  days.sort((a, b) => a.startMs - b.startMs);
  return days;
}

// 降臨ボス名に一致する編成シートのパーティを抽出（星墓・天魔などの誤爆防止付き）
export function findMatchingFormations(bossName, parsedFormations, difficulty = '') {
  if (!bossName || !Array.isArray(parsedFormations) || parsedFormations.length === 0) {
    return [];
  }
  const target = normalizeQuestToken(stripQuestDecoration(bossName));
  if (!target) return [];

  const matched = parsedFormations.filter((q) => {
    const hasAnyChar = Array.isArray(q.slots) && q.slots.some((s) => s.charName !== '');
    if (!hasAnyChar) return false;

    const categoryStr = String(q.category || '');
    const rawQuestName = String(q.questName || '');

    if (EXCLUDED_FORMATION_CATEGORIES.some((kw) => categoryStr.includes(kw))) {
      return false;
    }
    if (rawQuestName.includes('星墓')) {
      return false;
    }

    if (difficulty) {
      const catDiff = ZETSUKYU_DIFFS.find((d) => categoryStr.includes(d));
      if (catDiff && catDiff !== difficulty) {
        return false;
      }
    }

    const cleanedQuest = stripQuestDecoration(rawQuestName);
    const fullQuestKey = normalizeQuestToken(cleanedQuest);
    if (!fullQuestKey) return false;

    if (fullQuestKey === target) return true;

    const tokens = cleanedQuest
      .split(/\s+/)
      .map((t) => normalizeQuestToken(t))
      .filter(Boolean);

    return tokens.includes(target);
  });

  return matched.sort((a, b) => Number(b.isVisible) - Number(a.isVisible));
}

// 現在時刻（12:00〜翌11:59枠）に該当する「今日の絶級降臨」を返す
export function getCurrentAdventDay(days, nowMs = Date.now()) {
  if (!Array.isArray(days) || days.length === 0) {
    return { day: null, isLive: false };
  }

  const liveDay = days.find(
    (d) => Number(d.startMs) <= nowMs && nowMs <= Number(d.endMs)
  );
  if (liveDay) {
    return { day: liveDay, isLive: true };
  }

  const upcomingDay = days.find((d) => Number(d.endMs) >= nowMs);
  if (upcomingDay) {
    return { day: upcomingDay, isLive: false };
  }

  return { day: days[days.length - 1], isLive: false };
}

// 降臨クエストの編成確認モーダル（ホーム画面・降臨タブ・編成タブ・全ページ検索共通）
export function QuestFormationModal({
  questInfo,
  characterData = null,
  favoriteQuestSet = null,
  onToggleFavorite = null,
  onClose,
}) {
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'detail'
  const [detailDensity, setDetailDensity] = useState('full'); // 'slim' | 'full'

  useEffect(() => {
    if (!questInfo) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [questInfo, onClose]);

  const specCharacters = useMemo(
    () =>
      viewMode === 'detail' ? parseCharactersForSpecLookup(characterData) : [],
    [viewMode, characterData]
  );

  if (!questInfo) return null;

  const {
    name,
    difficulty,
    dayLabel,
    slots = [],
    unkyokuCount = 0,
    maxCount = 1,
    inProgressSlots = [],
    luckTier = 'none',
    attr = '',
    formations = [],
  } = questInfo;

  const favKey = String(name || '').trim();
  const isFav = Boolean(favoriteQuestSet && favoriteQuestSet.has(favKey));

  const directGameWithUrl = findDirectGameWithUrlFromFormations(formations);
  const gameWithHref =
    directGameWithUrl || buildGameWithQuestSearchUrl(name, difficulty);

  const modalLuckBadge = formatScheduleLuckBadge(
    unkyokuCount,
    maxCount,
    inProgressSlots,
    true
  );

  const slotSummaryText =
    slots && slots.length > 0
      ? slots
          .map((v, idx) =>
            slots.length === 1 ? `${v}/99` : `${idx + 1}体目: ${v}/99`
          )
          .join(' / ')
      : '';

  const isWideDetail = viewMode === 'detail' && formations.length > 0;
  const hasVisibleFormation = formations.some((q) => q.isVisible);

  return (
    <div className="char-modal-overlay" onClick={onClose}>
      <div
        className={`char-modal advent-modal ${
          isWideDetail ? 'is-detail-wide' : ''
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="char-modal-header">
          <div className="char-modal-title-group">
            <span className={`advent-diff-badge ${getDifficultyClass(difficulty)}`}>
              {difficulty}
            </span>
            {attr && <span className={`attr attr-${attr}`}>{attr}</span>}
            <h3 className="char-modal-title">{name}</h3>
            {modalLuckBadge && (
              <span
                className={`advent-unkyoku-badge modal-badge tier-${luckTier}`}
              >
                {modalLuckBadge}
              </span>
            )}
          </div>
          <div className="modal-header-actions">
            {onToggleFavorite && favKey && (
              <button
                type="button"
                className={`fav-star-btn modal-star ${isFav ? 'active' : ''}`}
                onClick={() => onToggleFavorite('quest', favKey, !isFav)}
                title={isFav ? 'お気に入りを解除' : 'お気に入りに登録'}
                aria-label={isFav ? 'お気に入りを解除' : 'お気に入りに登録'}
              >
                {isFav ? '★' : '☆'}
              </button>
            )}
            <button
              className="sch-modal-close-x"
              onClick={onClose}
              aria-label="閉じる"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="char-modal-meta-bar">
          <div className="char-modal-meta-tags">
            {dayLabel && <span className="char-meta-pill">🗓️ {dayLabel}</span>}
            {slotSummaryText && (
              <span className="char-meta-pill">🍀 ラック: {slotSummaryText}</span>
            )}
            <span className="char-meta-pill is-owned">
              登録編成: {formations.length} 件
            </span>
          </div>

          <a
            href={gameWithHref}
            target="_blank"
            rel="noopener noreferrer"
            className="char-perf-search-btn"
          >
            {directGameWithUrl
              ? '📖 GameWith攻略記事を開く ↗'
              : '🔎 クエストを検索（GameWith / モンスト攻略） ↗'}
          </a>
        </div>

        <div className="char-modal-body">
          <div className="char-modal-section">
            <div className="fmd-section-head">
              <h4 className="char-modal-section-title" style={{ margin: 0 }}>
                ⚔️ 登録済みの周回・攻略編成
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
                          <span className="quest-category-badge">{quest.category}</span>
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

        <div className="sch-modal-footer">
          <button className="sch-modal-close-btn" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdventTab({
  historyData,
  collectionData,
  updatedAt,
  formationData,
  characterData = null,
  favoriteQuestSet = null,
  onToggleFavorite = null,
  initialSearch = null,
}) {
  const [selectedDiff, setSelectedDiff] = useState('すべて');
  const [searchTerm, setSearchTerm] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [onlyWithFormation, setOnlyWithFormation] = useState(false);
  const [onlyUnfinished, setOnlyUnfinished] = useState(false);
  const [hideEndedDays, setHideEndedDays] = useState(true);
  const [pastVisibleCount, setPastVisibleCount] = useState(30);
  const [selectedQuestModal, setSelectedQuestModal] = useState(null);

  const lastAppliedNonceRef = useRef(null);

  // 全ページ検索・お気に入り枠からの引き継ぎ
  useEffect(() => {
    if (!initialSearch || (!initialSearch.query && !initialSearch.favOnly)) {
      return;
    }
    if (lastAppliedNonceRef.current === initialSearch.nonce) return;
    lastAppliedNonceRef.current = initialSearch.nonce;
    setSearchTerm(initialSearch.query || '');
    setFavOnly(Boolean(initialSearch.favOnly));
    setSelectedDiff('すべて');
    setOnlyWithFormation(false);
    setOnlyUnfinished(false);
    if (initialSearch.query) {
      setHideEndedDays(false);
    }
    setPastVisibleCount(30);
  }, [initialSearch]);

  const parsedDays = useMemo(
    () => parseAdventHistorySheet(historyData),
    [historyData]
  );

  const collectionIndex = useMemo(
    () => parseAdventCollectionSheet(collectionData),
    [collectionData]
  );

  const parsedFormations = useMemo(
    () => parseFormationQuests(formationData),
    [formationData]
  );

  const nowMs = Date.now();
  const currentYear = new Date(nowMs).getFullYear();
  const { day: currentDay } = useMemo(
    () => getCurrentAdventDay(parsedDays, nowMs),
    [parsedDays, nowMs]
  );

  const favQuestCount = favoriteQuestSet ? favoriteQuestSet.size : 0;

  const { upcomingDays, pastDays } = useMemo(() => {
    const hasSearch = hasEffectiveSearchQuery(searchTerm);
    const upcoming = [];
    const past = [];

    parsedDays.forEach((day) => {
      const isLive = Number(day.startMs) <= nowMs && nowMs <= Number(day.endMs);
      const isEnded = Number(day.endMs) < nowMs;
      const isNext =
        currentDay &&
        !isLive &&
        !isEnded &&
        Number(day.startMs) >= Number(currentDay.endMs) &&
        Number(day.startMs) - Number(currentDay.endMs) <= 24 * 60 * 60 * 1000;

      const quests = (day.quests || [])
        .map((q) => {
          const colInfo = findAdventCollectionInfo(
            q.name,
            q.difficulty,
            collectionIndex
          );
          return {
            ...q,
            slots: colInfo ? colInfo.slots : [],
            unkyokuCount: colInfo ? colInfo.unkyokuCount : 0,
            maxCount: colInfo ? colInfo.maxCount : 1,
            inProgressSlots: colInfo ? colInfo.inProgressSlots : [],
            luckTier: colInfo ? colInfo.luckTier : 'none',
            isComplete: Boolean(colInfo && colInfo.isComplete),
            attr: colInfo ? colInfo.attr : '',
            formations: findMatchingFormations(
              q.name,
              parsedFormations,
              q.difficulty
            ),
          };
        })
        .filter((q) => {
          if (favOnly) {
            const fKey = String(q.name || '').trim();
            if (!favoriteQuestSet || !favoriteQuestSet.has(fKey)) return false;
          }
          if (selectedDiff !== 'すべて' && q.difficulty !== selectedDiff) {
            return false;
          }
          if (onlyWithFormation && q.formations.length === 0) {
            return false;
          }
          if (onlyUnfinished && q.isComplete) {
            return false;
          }
          if (
            hasSearch &&
            !matchesMultiSearch(
              `${q.name} ${q.difficulty} ${day.label}`,
              searchTerm
            )
          ) {
            return false;
          }
          return true;
        });

      if (quests.length === 0) return;

      const enriched = {
        ...day,
        isLive,
        isEnded,
        isNext,
        quests,
      };

      if (isEnded) {
        past.push(enriched);
      } else {
        upcoming.push(enriched);
      }
    });

    past.sort((a, b) => b.startMs - a.startMs);

    return { upcomingDays: upcoming, pastDays: past };
  }, [
    parsedDays,
    collectionIndex,
    parsedFormations,
    favoriteQuestSet,
    favOnly,
    selectedDiff,
    searchTerm,
    onlyWithFormation,
    onlyUnfinished,
    nowMs,
    currentDay,
  ]);

  const activeFilterCount =
    (hasEffectiveSearchQuery(searchTerm) ? 1 : 0) +
    (favOnly ? 1 : 0) +
    (selectedDiff !== 'すべて' ? 1 : 0) +
    (onlyUnfinished ? 1 : 0) +
    (onlyWithFormation ? 1 : 0);

  const handleResetFilters = () => {
    setSearchTerm('');
    setFavOnly(false);
    setSelectedDiff('すべて');
    setOnlyUnfinished(false);
    setOnlyWithFormation(false);
    setPastVisibleCount(30);
  };

  if (parsedDays.length === 0) {
    return (
      <div className="advent-wrapper">
        <div className="generic-table-wrapper">
          <h2 className="tab-title">⚔️ 絶級 降臨スケジュール</h2>
          <p style={{ color: '#aaa', lineHeight: 1.7 }}>
            「降臨履歴」シートにデータがまだありません。
            <br />
            Apps Script で <code>fetchZetsukyuAdventSchedule</code> を1回実行してから、右上の「↻」ボタンで再同期してみてね。
          </p>
        </div>
      </div>
    );
  }

  const renderDayCard = (day) => (
    <section
      key={day.dateKey}
      className={`advent-day-card ${day.isLive ? 'is-live' : ''} ${
        day.isEnded ? 'is-ended' : ''
      }`}
    >
      <div className="advent-day-header">
        <div className="advent-day-title-group">
          {day.isLive && (
            <span className="advent-status-pill is-live">🔥 開催中</span>
          )}
          {day.isNext && (
            <span className="advent-status-pill is-next">▶ 明日</span>
          )}
          {day.isEnded && (
            <span className="advent-status-pill is-ended">終了済</span>
          )}
          <h3 className="advent-day-label">
            {day.year !== currentYear ? `${day.year}/` : ''}
            {day.label}
          </h3>
        </div>
        <span className="advent-day-count">{day.quests.length} クエスト</span>
      </div>

      <div className="advent-quest-grid">
        {day.quests.map((q) => {
          const hasFormation = q.formations.length > 0;
          const favKey = String(q.name || '').trim();
          const isFav = Boolean(favoriteQuestSet && favoriteQuestSet.has(favKey));
          const luckBadge = formatScheduleLuckBadge(
            q.unkyokuCount,
            q.maxCount,
            q.inProgressSlots,
            false
          );
          const tierClass =
            q.luckTier === 'complete'
              ? 'is-unkyoku'
              : q.luckTier === 'mid'
              ? 'is-unkyoku-mid'
              : q.luckTier === 'low'
              ? 'is-unkyoku-low'
              : q.luckTier === 'working'
              ? 'is-unkyoku-working'
              : '';

          const luckTitle =
            q.slots && q.slots.length > 0
              ? `ラック: ${q.slots.map((v) => `${v}/99`).join(' / ')}`
              : `運極 ${q.unkyokuCount}/${q.maxCount}`;

          const openModal = () =>
            setSelectedQuestModal({
              ...q,
              dayLabel: `${day.year !== currentYear ? `${day.year}/` : ''}${day.label}`,
            });

          return (
            <div
              key={`${day.dateKey}-${q.name}-${q.difficulty}`}
              role="button"
              tabIndex={0}
              className={`advent-quest-item is-clickable ${getDifficultyClass(
                q.difficulty
              )} ${hasFormation ? 'has-formation' : ''} ${tierClass} ${
                isFav ? 'is-favorite' : ''
              }`}
              onClick={openModal}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openModal();
                }
              }}
            >
              <div className="advent-quest-main">
                <span
                  className={`advent-diff-badge ${getDifficultyClass(q.difficulty)}`}
                >
                  {q.difficulty}
                </span>
                {q.attr && (
                  <span
                    className={`advent-attr-dot attr-dot-${q.attr}`}
                    title={`${q.attr}属性`}
                  />
                )}
                <span className="advent-quest-name">{q.name}</span>
              </div>

              <div className="advent-quest-actions">
                {hasFormation && (
                  <span
                    className="collection-has-formation-dot"
                    title={`編成登録あり (${q.formations.length}件)`}
                  >
                    📋
                  </span>
                )}
                {luckBadge && (
                  <span
                    className={`advent-unkyoku-badge tier-${q.luckTier}`}
                    title={luckTitle}
                  >
                    {luckBadge}
                  </span>
                )}
                {onToggleFavorite && favKey && (
                  <button
                    type="button"
                    className={`fav-star-btn compact ${isFav ? 'active' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite('quest', favKey, !isFav);
                    }}
                    title={isFav ? 'お気に入りを解除' : 'お気に入りに登録'}
                    aria-label={isFav ? 'お気に入りを解除' : 'お気に入りに登録'}
                  >
                    {isFav ? '★' : '☆'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );

  const visiblePastDays = pastDays.slice(0, pastVisibleCount);
  const hasVisibleAny =
    upcomingDays.length > 0 || (!hideEndedDays && visiblePastDays.length > 0);
  const summaryLabel = hideEndedDays
    ? `開催・予定 ${upcomingDays.length}日分`
    : `計 ${upcomingDays.length + pastDays.length}日分`;

  return (
    <div className="advent-wrapper">
      <div className="advent-header">
        <div>
          <h2 className="advent-title">⚔️ 絶級 降臨スケジュール</h2>
          <p className="advent-subtitle">
            滅絶・黎絶・轟絶・爆絶（12:00〜翌11:59枠）／カードタップで編成確認・GameWith検索
          </p>
        </div>
        <div className="advent-header-meta">
          <span className="schedule-sync-badge">
            記録日数: {parsedDays.length}日分
            {updatedAt ? ` ／ 取得: ${updatedAt}` : ''}
          </span>
        </div>
      </div>

      {/* 折りたたみ式フィルターバー */}
      <FilterAccordion
        title="検索・絞り込み"
        activeCount={activeFilterCount}
        summary={summaryLabel}
        onReset={handleResetFilters}
        className="advent-filter-box"
        openSignal={initialSearch?.nonce || null}
      >
        <div className="orb-search-bar-row" style={{ marginBottom: '10px' }}>
          <input
            type="text"
            className="search-input"
            style={{ marginBottom: 0 }}
            placeholder="クエスト名・日付で検索（,区切りで複数 例: フィロソフィア,イプエクティ）..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPastVisibleCount(30);
            }}
          />
          <button
            type="button"
            className={`orb-sort-btn fav-filter-btn ${favOnly ? 'active' : ''}`}
            onClick={() => setFavOnly((prev) => !prev)}
            title="お気に入り（★）登録したクエストのみ表示"
          >
            {favOnly ? '★ お気に入りのみ' : '☆ ★のみ'}
            {favQuestCount > 0 ? ` (${favQuestCount})` : ''}
          </button>
        </div>

        <div className="filter-row" style={{ alignItems: 'center' }}>
          <span className="filter-label" style={{ width: 'auto', marginTop: 0 }}>
            難易度:
          </span>
          <div className="attr-filters">
            {DIFFICULTIES.map((diff) => (
              <button
                key={diff}
                className={`attr-btn advent-diff-filter-btn ${
                  diff !== 'すべて' ? getDifficultyClass(diff) : ''
                } ${selectedDiff === diff ? 'active' : ''}`}
                onClick={() => setSelectedDiff(diff)}
              >
                {diff}
              </button>
            ))}
          </div>
        </div>

        <div className="advent-filter-options">
          <label className="daily-checkbox-label">
            <input
              type="checkbox"
              checked={onlyUnfinished}
              onChange={(e) => setOnlyUnfinished(e.target.checked)}
            />
            🍀 未コンプのみ表示（途中含む）
          </label>
          <label className="daily-checkbox-label">
            <input
              type="checkbox"
              checked={onlyWithFormation}
              onChange={(e) => setOnlyWithFormation(e.target.checked)}
            />
            📋 編成登録ありのみ表示
          </label>
          <label className="daily-checkbox-label">
            <input
              type="checkbox"
              checked={hideEndedDays}
              onChange={(e) => setHideEndedDays(e.target.checked)}
            />
            終了済みの日程を隠す（過去 {pastDays.length} 日分）
          </label>
        </div>
      </FilterAccordion>

      {/* 予定一覧 */}
      {!hasVisibleAny ? (
        <div className="sch-search-empty">
          条件に一致する開催中・今後の絶級降臨はありません。
          {hideEndedDays && pastDays.length > 0 && (
            <div style={{ marginTop: '10px' }}>
              <button
                type="button"
                className="daily-more-btn"
                onClick={() => setHideEndedDays(false)}
              >
                🕒 過去の降臨履歴から {pastDays.length} 日分を表示する
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="advent-day-list">
          {upcomingDays.map(renderDayCard)}

          {hideEndedDays && hasEffectiveSearchQuery(searchTerm) && pastDays.length > 0 && (
            <div className="advent-past-hint-bar">
              <span>
                💡 過去の降臨履歴にも <strong>{pastDays.length}日分</strong>{' '}
                の一致があります
              </span>
              <button
                type="button"
                className="sch-btn"
                onClick={() => setHideEndedDays(false)}
              >
                過去履歴を表示
              </button>
            </div>
          )}

          {!hideEndedDays && pastDays.length > 0 && (
            <>
              <div className="advent-history-divider">
                <span>🕒 過去の降臨履歴（新しい順・全 {pastDays.length} 日分）</span>
              </div>
              {visiblePastDays.map(renderDayCard)}

              {pastDays.length > pastVisibleCount && (
                <div className="daily-more-bar" style={{ marginTop: '6px' }}>
                  <button
                    type="button"
                    className="daily-more-btn"
                    onClick={() => setPastVisibleCount((prev) => prev + 30)}
                  >
                    さらに過去30日分を読み込む（残り {pastDays.length - pastVisibleCount} 日分）
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 編成・攻略確認モーダル */}
      <QuestFormationModal
        questInfo={selectedQuestModal}
        characterData={characterData}
        favoriteQuestSet={favoriteQuestSet}
        onToggleFavorite={onToggleFavorite}
        onClose={() => setSelectedQuestModal(null)}
      />
    </div>
  );
}