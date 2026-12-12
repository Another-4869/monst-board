// 共通部品：全ページ横断検索モーダル

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  matchesMultiSearch,
  hasEffectiveSearchQuery,
} from '../utils/searchHelper';
import { parseCharacterRows } from './CharacterTab';
import { parseFormationQuests, detectFallbackAttr } from './FormationTab';
import { parseAdventCollectionRows } from './AdventCollectionTab';
import {
  parseAdventHistorySheet,
  parseAdventCollectionSheet,
  findAdventCollectionInfo,
  findMatchingFormations,
  getDifficultyClass,
  formatScheduleLuckBadge,
} from './AdventTab';
import {
  parseOfficialScheduleEvents,
  formatEventDateTime,
} from './ScheduleTab';
import { parseOrbHistoryLogs } from './OrbTab';
import { parseDailyDate } from './DailyLogTab';

const DEFAULT_SECTION_LIMIT = 5;

const SECTION_META = [
  { key: 'キャラ', tabId: 'キャラ', icon: '👾', label: 'キャラ' },
  { key: '編成', tabId: '編成', icon: '⚔️', label: '編成' },
  { key: '降臨運極状況', tabId: '降臨運極状況', icon: '🍀', label: '降臨運極状況' },
  { key: '降臨', tabId: '降臨', icon: '⚔️', label: '降臨スケジュール' },
  { key: 'イベント予定', tabId: 'イベント予定', icon: '🗓️', label: 'イベント予定' },
  { key: 'ToDo', tabId: 'ToDo', icon: '📋', label: 'ToDo' },
  { key: '実', tabId: '実', icon: '🍎', label: '厳選（実）' },
  { key: 'オーブ', tabId: 'オーブ', icon: '💎', label: 'オーブ履歴' },
  { key: '日別記録', tabId: '日別記録', icon: '📅', label: '日別記録' },
];

const formatShortDate = (val) => {
  if (val === null || val === undefined || val === '') return '';
  const str = String(val).trim();
  if (str === '無期限') return '無期限';
  if (str.includes('T') || /^\d{4}-\d{2}-\d{2}/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(
        2,
        '0'
      )}/${String(d.getDate()).padStart(2, '0')}`;
    }
  }
  return str;
};

export default function GlobalSearchModal({
  isOpen,
  onClose,
  hasSubModalOpen = false,
  sheetData,
  parsedFormations: externalParsedFormations = null,
  adventCollectionIndex: externalCollectionIndex = null,
  onJumpToTab,
  onOpenCharacter,
  onOpenFormationQuest,
  onOpenAdventQuest,
  onOpenCollectionItem,
  onOpenEvent,
}) {
  const [query, setQuery] = useState('');
  const [selectedSection, setSelectedSection] = useState('ALL');
  const [sectionLimits, setSectionLimits] = useState({});
  const inputRef = useRef(null);

  // モーダルを開いたときに検索欄へフォーカス
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }, 40);
    return () => clearTimeout(timer);
  }, [isOpen]);

  // ESCキーで閉じる（子モーダルが開いているときは子モーダル優先）
  useEffect(() => {
    if (!isOpen || hasSubModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, hasSubModalOpen, onClose]);

  // 検索語が変わったら各セクションの表示上限と絞り込みをリセット
  const handleChangeQuery = (next) => {
    setQuery(next);
    setSectionLimits({});
    if (!next.trim()) {
      setSelectedSection('ALL');
    }
  };

  // 各種シートの事前パース（モーダルが開いているときのみ実行）
  const parsedFormations = useMemo(() => {
    if (!isOpen) return [];
    if (Array.isArray(externalParsedFormations)) {
      return externalParsedFormations;
    }
    return parseFormationQuests(sheetData ? sheetData['編成'] : null);
  }, [isOpen, externalParsedFormations, sheetData]);

  const adventCollectionIndex = useMemo(() => {
    if (!isOpen) return null;
    if (externalCollectionIndex) return externalCollectionIndex;
    return parseAdventCollectionSheet(sheetData ? sheetData['降臨集め'] : null);
  }, [isOpen, externalCollectionIndex, sheetData]);

  const allCharacters = useMemo(() => {
    if (!isOpen) return [];
    return parseCharacterRows(sheetData ? sheetData['キャラ'] : null).characters;
  }, [isOpen, sheetData]);

  const allCollectionItems = useMemo(() => {
    if (!isOpen) return [];
    return parseAdventCollectionRows(sheetData ? sheetData['降臨集め'] : null);
  }, [isOpen, sheetData]);

  const allAdventDays = useMemo(() => {
    if (!isOpen) return [];
    return parseAdventHistorySheet(sheetData ? sheetData['降臨履歴'] : null);
  }, [isOpen, sheetData]);

  const allOfficialEvents = useMemo(() => {
    if (!isOpen || !sheetData) return [];
    return parseOfficialScheduleEvents(sheetData).officialEvents;
  }, [isOpen, sheetData]);

  const allOrbLogs = useMemo(() => {
    if (!isOpen || !sheetData) return [];
    return parseOrbHistoryLogs(
      sheetData['オーブ推移'] || sheetData['オーブ']
    ).reverse();
  }, [isOpen, sheetData]);

  const allTodoTasks = useMemo(() => {
    if (!isOpen || !sheetData) return [];
    const rows = sheetData['ToDo'] || [];
    if (rows.length <= 2) return [];
    const list = [];
    for (let i = 2; i < rows.length; i++) {
      const row = rows[i];
      if (!row) continue;
      const taskName = row[8] ? String(row[8]).trim() : '';
      if (!taskName) continue;
      const rawNo = row[0];
      const no = Number(rawNo) || i;
      const dueDate = formatShortDate(row[2]);
      const rawDays = row[4];
      const remainingDays =
        rawDays !== null &&
        rawDays !== undefined &&
        rawDays !== '' &&
        !isNaN(Number(rawDays))
          ? Number(rawDays)
          : null;
      const target =
        row[6] !== null && row[6] !== undefined ? String(row[6]).trim() : '';
      const category = row[7] ? String(row[7]).trim() : '';
      const status = row[9] ? String(row[9]).trim() : '未着手';
      const note = row[10] ? String(row[10]).trim() : '';
      list.push({
        id: `gs-todo-${no}-${i}`,
        no,
        dueDate,
        remainingDays,
        target,
        category,
        taskName,
        status,
        note,
      });
    }
    return list;
  }, [isOpen, sheetData]);

  const allWakuRows = useMemo(() => {
    if (!isOpen || !sheetData) return [];
    const rows = sheetData['実'] || [];
    if (rows.length <= 1) return [];
    const headers = rows[0] || [];
    const list = [];
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row[0] === 9999 || (!row[0] && !row[1] && !row[2])) continue;
      const no =
        row[0] !== null && row[0] !== undefined ? String(row[0]).trim() : '';
      const attr = row[1] ? String(row[1]).trim() : '';
      const name = row[2] ? String(row[2]).trim() : '';
      if (!name) continue;
      const fruits = [];
      for (let c = 3; c <= 18; c++) {
        const statusIndex = c + 16;
        const isOwned =
          row[statusIndex] === true ||
          row[statusIndex] === 1 ||
          row[statusIndex] === 'TRUE';
        if (!isOwned) continue;
        const text =
          row[c] !== null && row[c] !== undefined ? String(row[c]).trim() : '';
        if (text) {
          const accName =
            headers[c] !== null && headers[c] !== undefined
              ? String(headers[c]).trim()
              : String(c);
          fruits.push({ accName, text });
        }
      }
      list.push({
        id: `gs-waku-${no}-${r}`,
        no,
        attr,
        name,
        fruits,
        haystack: `${no} ${name} ${fruits.map((f) => f.text).join(' ')}`,
      });
    }
    return list;
  }, [isOpen, sheetData]);

  const allDailyRows = useMemo(() => {
    if (!isOpen || !sheetData) return [];
    const rows = sheetData['日別記録'] || [];
    if (rows.length <= 1) return [];
    const headerRow = rows[0] || [];
    const defaultShorts = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];
    const labels = defaultShorts.map((short, idx) =>
      headerRow[idx + 1] ? String(headerRow[idx + 1]).trim() : short
    );
    const currentYear = new Date().getFullYear();
    const list = [];
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || !row[0]) continue;
      const dateInfo = parseDailyDate(row[0], currentYear);
      if (!dateInfo) continue;
      const entries = labels
        .map((label, idx) => ({
          label,
          short: defaultShorts[idx],
          text:
            row[idx + 1] !== null && row[idx + 1] !== undefined
              ? String(row[idx + 1]).trim()
              : '',
        }))
        .filter((e) => e.text !== '');
      if (entries.length === 0) continue;
      list.push({
        id: `gs-daily-${dateInfo.key}-${i}`,
        dateInfo,
        entries,
        haystack: `${dateInfo.label} ${dateInfo.fullLabel} ${entries
          .map((e) => e.text)
          .join(' ')}`,
      });
    }
    return list.reverse();
  }, [isOpen, sheetData]);

  const hasSearch = hasEffectiveSearchQuery(query);

  // 横断検索の実行
  const resultsBySection = useMemo(() => {
    const empty = {
      キャラ: [],
      編成: [],
      降臨運極状況: [],
      降臨: [],
      イベント予定: [],
      ToDo: [],
      実: [],
      オーブ: [],
      日別記録: [],
    };
    if (!isOpen || !hasSearch) return empty;

    // 1. キャラ
    const matchedChars = allCharacters.filter((c) =>
      matchesMultiSearch(
        `${c.no || ''} ${c.name} ${c.rawNote} ${c.gachaType}`,
        query
      )
    );

    // 2. 編成（キャラ入力済みを対象・表示ON優先）
    const matchedFormations = parsedFormations
      .filter((q) => {
        if (!q.slots.some((s) => s.charName !== '')) return false;
        const haystack = [
          q.questName,
          q.category,
          q.guardian,
          ...q.slots.map((s) => `${s.charName} ${s.fruits} ${s.crest}`),
          ...q.notes,
        ].join(' ');
        return matchesMultiSearch(haystack, query);
      })
      .sort((a, b) => Number(b.isVisible) - Number(a.isVisible));

    // 3. 降臨運極状況
    const matchedCollection = allCollectionItems.filter((item) =>
      matchesMultiSearch(
        `${item.no} ${item.name} ${item.difficulty} ${item.attr} ${item.source}`,
        query
      )
    );

    // 4. 降臨スケジュール（同クエストは 開催中 > 今後の直近 > 過去の最新 に集約）
    const nowMs = Date.now();
    const adventMap = new Map();
    allAdventDays.forEach((day) => {
      const isLive = day.startMs <= nowMs && nowMs <= day.endMs;
      const isUpcoming = day.startMs > nowMs;
      const statusRank = isLive ? 0 : isUpcoming ? 1 : 2;
      (day.quests || []).forEach((q) => {
        if (
          !matchesMultiSearch(
            `${q.name} ${q.difficulty} ${day.label}`,
            query
          )
        ) {
          return;
        }
        const key = `${q.difficulty}__${q.name}`;
        const prev = adventMap.get(key);
        const shouldReplace =
          !prev ||
          statusRank < prev.statusRank ||
          (statusRank === prev.statusRank &&
            (statusRank === 1
              ? day.startMs < prev.day.startMs
              : day.startMs > prev.day.startMs));

        if (shouldReplace) {
          const colInfo = findAdventCollectionInfo(
            q.name,
            q.difficulty,
            adventCollectionIndex
          );
          adventMap.set(key, {
            id: `gs-adv-${key}`,
            ...q,
            day,
            statusRank,
            isLive,
            isUpcoming,
            slots: colInfo ? colInfo.slots : [],
            unkyokuCount: colInfo ? colInfo.unkyokuCount : 0,
            maxCount: colInfo ? colInfo.maxCount : 1,
            inProgressSlots: colInfo ? colInfo.inProgressSlots : [],
            luckTier: colInfo ? colInfo.luckTier : 'none',
            attr: colInfo ? colInfo.attr : '',
          });
        }
      });
    });
    const matchedAdvent = Array.from(adventMap.values()).sort((a, b) => {
      if (a.statusRank !== b.statusRank) return a.statusRank - b.statusRank;
      return a.statusRank === 1
        ? a.day.startMs - b.day.startMs
        : b.day.startMs - a.day.startMs;
    });

    // 5. イベント予定（開催中 > 開催予定 > 終了 の順）
    const matchedEvents = allOfficialEvents
      .filter((ev) =>
        matchesMultiSearch(
          `${ev.title} ${ev.groupName} ${ev.category} ${ev.attrColor}`,
          query
        )
      )
      .map((ev) => {
        const isEnded = ev.end.getTime() < nowMs;
        const isUpcoming = ev.start.getTime() > nowMs;
        const rank = !isEnded && !isUpcoming ? 0 : isUpcoming ? 1 : 2;
        return { ...ev, _rank: rank, _isEnded: isEnded, _isUpcoming: isUpcoming };
      })
      .sort((a, b) => {
        if (a._rank !== b._rank) return a._rank - b._rank;
        return b.start - a.start;
      });

    // 6. ToDo（未完了優先 → 残日数昇順）
    const matchedTodos = allTodoTasks
      .filter((t) =>
        matchesMultiSearch(
          `${t.no} ${t.taskName} ${t.category} ${t.target} ${t.note}`,
          query
        )
      )
      .sort((a, b) => {
        const aDone = a.status === '完了' ? 1 : 0;
        const bDone = b.status === '完了' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        const aDays = a.remainingDays !== null ? a.remainingDays : 999999;
        const bDays = b.remainingDays !== null ? b.remainingDays : 999999;
        if (aDays !== bDays) return aDays - bDays;
        return a.no - b.no;
      });

    // 7. 厳選（実）
    const matchedWaku = allWakuRows.filter((row) =>
      matchesMultiSearch(row.haystack, query)
    );

    // 8. オーブ履歴（最新順）
    const matchedOrbs = allOrbLogs.filter((log) =>
      matchesMultiSearch(
        `${log.date} ${log.target} ${log.category} ${log.note}`,
        query
      )
    );

    // 9. 日別記録（新しい日付順）
    const matchedDaily = allDailyRows.filter((item) =>
      matchesMultiSearch(item.haystack, query)
    );

    return {
      キャラ: matchedChars,
      編成: matchedFormations,
      降臨運極状況: matchedCollection,
      降臨: matchedAdvent,
      イベント予定: matchedEvents,
      ToDo: matchedTodos,
      実: matchedWaku,
      オーブ: matchedOrbs,
      日別記録: matchedDaily,
    };
  }, [
    isOpen,
    hasSearch,
    query,
    allCharacters,
    parsedFormations,
    allCollectionItems,
    allAdventDays,
    adventCollectionIndex,
    allOfficialEvents,
    allTodoTasks,
    allWakuRows,
    allOrbLogs,
    allDailyRows,
  ]);

  if (!isOpen) return null;

  const totalHits = SECTION_META.reduce(
    (sum, s) => sum + (resultsBySection[s.key]?.length || 0),
    0
  );

  const visibleSections = SECTION_META.filter((s) => {
    const count = resultsBySection[s.key]?.length || 0;
    if (count === 0) return false;
    if (selectedSection !== 'ALL' && selectedSection !== s.key) return false;
    return true;
  });

  const handleClickFormation = (quest) => {
    if (typeof onOpenFormationQuest !== 'function') return;
    const relatedFormations = parsedFormations
      .filter(
        (q) =>
          q.category === quest.category &&
          q.questName === quest.questName &&
          q.slots.some((s) => s.charName !== '')
      )
      .sort((a, b) => Number(b.isVisible) - Number(a.isVisible));
    onOpenFormationQuest(
      quest,
      relatedFormations.length > 0 ? relatedFormations : [quest]
    );
  };

  const handleClickAdvent = (adv) => {
    if (typeof onOpenAdventQuest !== 'function') return;
    const formations = findMatchingFormations(
      adv.name,
      parsedFormations,
      adv.difficulty
    );
    onOpenAdventQuest({
      name: adv.name,
      difficulty: adv.difficulty,
      dayLabel: adv.day.label,
      slots: adv.slots,
      unkyokuCount: adv.unkyokuCount,
      maxCount: adv.maxCount,
      inProgressSlots: adv.inProgressSlots,
      luckTier: adv.luckTier,
      attr: adv.attr,
      formations,
    });
  };

  const handleClickCollection = (item) => {
    if (typeof onOpenCollectionItem !== 'function') return;
    const formations = findMatchingFormations(
      item.name,
      parsedFormations,
      item.difficulty
    );
    onOpenCollectionItem(item, formations);
  };

  const renderSectionItems = (secKey, items) => {
    const limit = sectionLimits[secKey] || DEFAULT_SECTION_LIMIT;
    const sliced = items.slice(0, limit);

    return (
      <>
        <div className="gsearch-item-list">
          {sliced.map((item) => {
            if (secKey === 'キャラ') {
              return (
                <button
                  key={item.rIdx}
                  type="button"
                  className="gsearch-item-btn"
                  onClick={() => onOpenCharacter && onOpenCharacter(item)}
                >
                  <div className="gsearch-item-main">
                    <span className="gsearch-sub-mono">No.{item.no}</span>
                    {item.attr && (
                      <span className={`attr attr-${item.attr} gsearch-mini-attr`}>
                        {item.attr}
                      </span>
                    )}
                    <span className="gsearch-item-title">{item.name}</span>
                    <span className="gsearch-pill">{item.gacha}</span>
                  </div>
                  <div className="gsearch-item-right">
                    <span className="gsearch-pill is-accent">
                      所持 {item.ownedCount} 体
                    </span>
                    <span className="gsearch-arrow">詳細 ›</span>
                  </div>
                </button>
              );
            }

            if (secKey === '編成') {
              const attr =
                item.attr || detectFallbackAttr(item.questName, item.slots);
              const memberNames = item.slots
                .map((s) => s.charName)
                .filter(Boolean)
                .join(' / ');
              return (
                <button
                  key={item.id}
                  type="button"
                  className="gsearch-item-btn"
                  onClick={() => handleClickFormation(item)}
                >
                  <div className="gsearch-item-col">
                    <div className="gsearch-item-main">
                      <span className="quest-category-badge">{item.category}</span>
                      {attr && attr !== 'default' && (
                        <span className={`attr attr-${attr} gsearch-mini-attr`}>
                          {attr}
                        </span>
                      )}
                      <span className="gsearch-item-title">
                        {item.questName}
                        {!item.isVisible && (
                          <span className="gsearch-muted-tag"> (非表示)</span>
                        )}
                      </span>
                    </div>
                    {memberNames && (
                      <div className="gsearch-item-snippet">{memberNames}</div>
                    )}
                  </div>
                  <div className="gsearch-item-right">
                    {item.updatedAt && (
                      <span className="gsearch-sub-mono">{item.updatedAt}</span>
                    )}
                    <span className="gsearch-arrow">編成 ›</span>
                  </div>
                </button>
              );
            }

            if (secKey === '降臨運極状況') {
              const luckBadge = formatScheduleLuckBadge(
                item.unkyokuCount,
                item.maxCount,
                item.inProgressSlots,
                false
              );
              return (
                <button
                  key={item.id}
                  type="button"
                  className="gsearch-item-btn"
                  onClick={() => handleClickCollection(item)}
                >
                  <div className="gsearch-item-main">
                    {item.no && (
                      <span className="gsearch-sub-mono">No.{item.no}</span>
                    )}
                    {item.attr && (
                      <span className={`attr attr-${item.attr} gsearch-mini-attr`}>
                        {item.attr}
                      </span>
                    )}
                    <span
                      className={`advent-diff-badge ${getDifficultyClass(
                        item.difficulty
                      )}`}
                    >
                      {item.difficulty}
                    </span>
                    <span className="gsearch-item-title">{item.name}</span>
                    {item.source && (
                      <span className="gsearch-pill">{item.source}</span>
                    )}
                  </div>
                  <div className="gsearch-item-right">
                    {luckBadge ? (
                      <span
                        className={`advent-unkyoku-badge compact tier-${item.luckTier}`}
                      >
                        {luckBadge}
                      </span>
                    ) : (
                      <span className="gsearch-pill">未運極</span>
                    )}
                    <span className="gsearch-arrow">詳細 ›</span>
                  </div>
                </button>
              );
            }

            if (secKey === '降臨') {
              const statusLabel = item.isLive
                ? '🔥 開催中'
                : item.isUpcoming
                ? '▶ 予定'
                : '直近履歴';
              const statusClass = item.isLive
                ? 'is-live'
                : item.isUpcoming
                ? 'is-next'
                : 'is-ended';
              return (
                <button
                  key={item.id}
                  type="button"
                  className="gsearch-item-btn"
                  onClick={() => handleClickAdvent(item)}
                >
                  <div className="gsearch-item-col">
                    <div className="gsearch-item-main">
                      <span className={`advent-status-pill ${statusClass}`}>
                        {statusLabel}
                      </span>
                      <span
                        className={`advent-diff-badge ${getDifficultyClass(
                          item.difficulty
                        )}`}
                      >
                        {item.difficulty}
                      </span>
                      {item.attr && (
                        <span
                          className={`attr attr-${item.attr} gsearch-mini-attr`}
                        >
                          {item.attr}
                        </span>
                      )}
                      <span className="gsearch-item-title">{item.name}</span>
                    </div>
                    <div className="gsearch-item-snippet">{item.day.label}</div>
                  </div>
                  <div className="gsearch-item-right">
                    <span className="gsearch-arrow">詳細 ›</span>
                  </div>
                </button>
              );
            }

            if (secKey === 'イベント予定') {
              const statusText = item._isEnded
                ? '終了'
                : item._isUpcoming
                ? '開催予定'
                : '開催中';
              const statusClass = item._isEnded
                ? 'is-ended'
                : item._isUpcoming
                ? 'is-upcoming'
                : 'is-active';
              return (
                <button
                  key={item.id}
                  type="button"
                  className="gsearch-item-btn"
                  onClick={() => onOpenEvent && onOpenEvent(item)}
                >
                  <div className="gsearch-item-col">
                    <div className="gsearch-item-main">
                      <span className={`sch-status-badge ${statusClass}`}>
                        {statusText}
                      </span>
                      <span className="gsearch-pill">{item.category}</span>
                      <span className="gsearch-item-title">
                        {item.groupName
                          ? `${item.groupName}：${item.title}`
                          : item.title}
                      </span>
                    </div>
                    <div className="gsearch-item-snippet">
                      {formatEventDateTime(item.start)} 〜{' '}
                      {formatEventDateTime(item.end)}
                    </div>
                  </div>
                  <div className="gsearch-item-right">
                    <span className="gsearch-arrow">詳細 ›</span>
                  </div>
                </button>
              );
            }

            if (secKey === 'ToDo') {
              const isDone = item.status === '完了';
              return (
                <button
                  key={item.id}
                  type="button"
                  className="gsearch-item-btn"
                  onClick={() => onJumpToTab && onJumpToTab('ToDo', query.trim())}
                >
                  <div className="gsearch-item-col">
                    <div className="gsearch-item-main">
                      <span className="gsearch-sub-mono">No.{item.no}</span>
                      <span
                        className={`gsearch-pill ${
                          isDone ? '' : 'is-accent'
                        }`}
                      >
                        {item.status}
                      </span>
                      {item.category && (
                        <span className="gsearch-pill">{item.category}</span>
                      )}
                      <span className="gsearch-item-title">{item.taskName}</span>
                    </div>
                    {(item.dueDate || item.note) && (
                      <div className="gsearch-item-snippet">
                        {item.dueDate ? `期限: ${item.dueDate}` : ''}
                        {item.dueDate && item.note ? ' ／ ' : ''}
                        {item.note}
                      </div>
                    )}
                  </div>
                  <div className="gsearch-item-right">
                    <span className="gsearch-arrow">タブへ →</span>
                  </div>
                </button>
              );
            }

            if (secKey === '実') {
              const preview = item.fruits
                .slice(0, 3)
                .map((f) => `${f.accName}: ${f.text}`)
                .join(' ／ ');
              const extra =
                item.fruits.length > 3 ? ` 他${item.fruits.length - 3}件` : '';
              return (
                <button
                  key={item.id}
                  type="button"
                  className="gsearch-item-btn"
                  onClick={() => onJumpToTab && onJumpToTab('実', item.name)}
                >
                  <div className="gsearch-item-col">
                    <div className="gsearch-item-main">
                      {item.no && (
                        <span className="gsearch-sub-mono">No.{item.no}</span>
                      )}
                      {item.attr && (
                        <span
                          className={`attr attr-${item.attr} gsearch-mini-attr`}
                        >
                          {item.attr}
                        </span>
                      )}
                      <span className="gsearch-item-title">{item.name}</span>
                    </div>
                    <div className="gsearch-item-snippet">
                      {preview ? `${preview}${extra}` : '（未厳選）'}
                    </div>
                  </div>
                  <div className="gsearch-item-right">
                    <span className="gsearch-arrow">タブへ →</span>
                  </div>
                </button>
              );
            }

            if (secKey === 'オーブ') {
              const isPlus = item.diff > 0;
              const isMinus = item.diff < 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="gsearch-item-btn"
                  onClick={() =>
                    onJumpToTab && onJumpToTab('オーブ', query.trim())
                  }
                >
                  <div className="gsearch-item-main">
                    <span className="gsearch-sub-mono">{item.date}</span>
                    <span className="gsearch-pill">{item.target}</span>
                    <span
                      className={`gsearch-orb-diff ${
                        isPlus ? 'plus' : isMinus ? 'minus' : ''
                      }`}
                    >
                      {isPlus ? `+${item.diff}` : item.diff}
                    </span>
                    <span className="gsearch-item-title">
                      {item.category || item.note || '（記録）'}
                    </span>
                    {item.category && item.note && (
                      <span className="gsearch-item-inline-note">
                        {item.note}
                      </span>
                    )}
                  </div>
                  <div className="gsearch-item-right">
                    <span className="gsearch-arrow">タブへ →</span>
                  </div>
                </button>
              );
            }

            if (secKey === '日別記録') {
              const snippet = item.entries
                .map((e) => `${e.short}: ${e.text}`)
                .join(' ／ ');
              return (
                <button
                  key={item.id}
                  type="button"
                  className="gsearch-item-btn"
                  onClick={() =>
                    onJumpToTab && onJumpToTab('日別記録', query.trim())
                  }
                >
                  <div className="gsearch-item-col">
                    <div className="gsearch-item-main">
                      <span className="gsearch-sub-mono">
                        {item.dateInfo.fullLabel}
                      </span>
                    </div>
                    <div className="gsearch-item-snippet">{snippet}</div>
                  </div>
                  <div className="gsearch-item-right">
                    <span className="gsearch-arrow">タブへ →</span>
                  </div>
                </button>
              );
            }

            return null;
          })}
        </div>

        {items.length > limit && (
          <button
            type="button"
            className="gsearch-more-btn"
            onClick={() =>
              setSectionLimits((prev) => ({
                ...prev,
                [secKey]: limit + 15,
              }))
            }
          >
            さらに表示（残り {items.length - limit} 件）
          </button>
        )}
      </>
    );
  };

  return (
    <div className="gsearch-overlay" onClick={onClose}>
      <div className="gsearch-modal" onClick={(e) => e.stopPropagation()}>
        {/* 上部検索バー */}
        <div className="gsearch-header">
          <div className="gsearch-input-wrap">
            <span className="gsearch-input-icon">🔍</span>
            <input
              ref={inputRef}
              type="text"
              className="gsearch-input"
              placeholder="全ページ横断検索（キャラ・編成・降臨・イベント・ToDo・実・オーブ・日別）..."
              value={query}
              onChange={(e) => handleChangeQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="gsearch-clear-btn"
                onClick={() => handleChangeQuery('')}
                aria-label="検索語をクリア"
              >
                ✕
              </button>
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

        {/* ヒント＆カテゴリ絞り込みチップ */}
        {hasSearch && (
          <div className="gsearch-filter-chips">
            <button
              type="button"
              className={`gsearch-chip ${
                selectedSection === 'ALL' ? 'active' : ''
              }`}
              onClick={() => setSelectedSection('ALL')}
            >
              すべて ({totalHits.toLocaleString()})
            </button>
            {SECTION_META.map((sec) => {
              const count = resultsBySection[sec.key]?.length || 0;
              if (count === 0) return null;
              return (
                <button
                  key={sec.key}
                  type="button"
                  className={`gsearch-chip ${
                    selectedSection === sec.key ? 'active' : ''
                  }`}
                  onClick={() =>
                    setSelectedSection(
                      selectedSection === sec.key ? 'ALL' : sec.key
                    )
                  }
                >
                  {sec.icon} {sec.label} ({count.toLocaleString()})
                </button>
              );
            })}
          </div>
        )}

        {/* 検索結果ボディ */}
        <div className="gsearch-body">
          {!hasSearch ? (
            <div className="gsearch-empty-guide">
              <div className="gsearch-guide-title">
                🔎 キーワードを入力すると全9ページから一括検索します
              </div>
              <div className="gsearch-guide-tips">
                <span>• スペース区切りでAND検索（例: <code>ロヴァー 星墓</code>）</span>
                <span>• カンマ区切りでOR検索（例: <code>書庫,神殿</code>）</span>
                <span>• キャラ・編成・降臨・イベントはその場で詳細モーダルを開けます</span>
                <span>• PCでは <code>Ctrl + K</code>（Macは <code>⌘ + K</code>）でいつでも起動できます</span>
              </div>
            </div>
          ) : totalHits === 0 ? (
            <div className="gsearch-empty-guide">
              「<strong>{query.trim()}</strong>」に一致するデータが見つかりませんでした。
            </div>
          ) : (
            <div className="gsearch-sections">
              {visibleSections.map((sec) => {
                const items = resultsBySection[sec.key] || [];
                return (
                  <section key={sec.key} className="gsearch-section">
                    <div className="gsearch-section-head">
                      <div className="gsearch-section-title">
                        <span>{sec.icon}</span>
                        <span>{sec.label}</span>
                        <span className="gsearch-section-count">
                          {items.length.toLocaleString()} 件
                        </span>
                      </div>
                      <button
                        type="button"
                        className="gsearch-jump-tab-btn"
                        onClick={() =>
                          onJumpToTab && onJumpToTab(sec.tabId, query.trim())
                        }
                      >
                        このタブで開く →
                      </button>
                    </div>

                    {renderSectionItems(sec.key, items)}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}