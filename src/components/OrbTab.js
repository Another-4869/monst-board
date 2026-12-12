// オーブタブ（所持数サマリー・増減履歴・期間集計）

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  matchesMultiSearch,
  hasEffectiveSearchQuery,
} from '../utils/searchHelper';
import FilterAccordion from './FilterAccordion';

const ACCOUNT_ORDER = [
  '1', '2', '3', '4',
  '5', '7', '9',
  '6', '8', '01',
  '02', '04', '06',
  '03', '05', '07',
  '0',
];
const MAIN_ACCOUNTS = ['1', '2', '3', '4'];
const SUB_ACCOUNTS = [
  '5', '7', '9',
  '6', '8', '01',
  '02', '04', '06',
  '03', '05', '07',
];
const MAIN_SUB_ACCOUNTS = [...MAIN_ACCOUNTS, ...SUB_ACCOUNTS];
const ACCOUNT_SET = new Set(ACCOUNT_ORDER);
const GROUP_TARGETS = ['共通', 'メイン,サブ', 'メイン', 'サブ'];

const pad2 = (n) => String(n).padStart(2, '0');

const toDateInputStr = (dateObj) =>
  `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(
    dateObj.getDate()
  )}`;

const formatOrbDate = (val) => {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return `${val.getFullYear()}/${pad2(val.getMonth() + 1)}/${pad2(
      val.getDate()
    )}`;
  }
  const str = val.toString().trim();
  if (str.includes('T') || /^\d{4}-\d{1,2}-\d{1,2}$/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(
        d.getDate()
      )}`;
    }
  }
  const m = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (m) {
    return `${m[1]}/${pad2(Number(m[2]))}/${pad2(Number(m[3]))}`;
  }
  return str;
};

// YYYY/MM/DD -> YYYY-MM-DD（期間比較・input[type="date"]用）
const toIsoDateKey = (formattedDate) => {
  if (!formattedDate) return '';
  const m = formattedDate.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (!m) return '';
  return `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`;
};

// 対象文字列（共通 / メイン,サブ / メイン / サブ / 個別番号 / カンマ複合）を該当アカウント配列へ展開
const resolveAccountsFromTarget = (rawTarget) => {
  if (!rawTarget) return [];
  const trimmed = rawTarget.toString().trim();
  if (!trimmed) return [];

  if (trimmed === '共通') return [...ACCOUNT_ORDER];
  if (trimmed === 'メイン,サブ') return [...MAIN_SUB_ACCOUNTS];

  const resolved = new Set();
  const tokens = trimmed
    .split(/[,、]/)
    .map((s) => s.trim())
    .filter(Boolean);

  tokens.forEach((token) => {
    if (token === '共通') {
      ACCOUNT_ORDER.forEach((a) => resolved.add(a));
    } else if (token === 'メイン') {
      MAIN_ACCOUNTS.forEach((a) => resolved.add(a));
    } else if (token === 'サブ') {
      SUB_ACCOUNTS.forEach((a) => resolved.add(a));
    } else if (ACCOUNT_SET.has(token)) {
      resolved.add(token);
    }
  });

  return ACCOUNT_ORDER.filter((a) => resolved.has(a));
};

// 7行目以降のオーブ増減履歴をパース（OrbTab・全ページ検索で共通利用）
export function parseOrbHistoryLogs(data) {
  if (!Array.isArray(data) || data.length < 6) return [];

  const logs = [];
  for (let i = 6; i < data.length; i++) {
    const row = data[i];
    if (!row) continue;

    const date = formatOrbDate(row[0]);
    const dateKey = toIsoDateKey(date);
    const target =
      row[1] !== null && row[1] !== undefined ? row[1].toString().trim() : '';
    const diffRaw = row[2];
    const balanceRaw = row[3];
    const category = row[4] ? row[4].toString().trim() : '';
    const note = row[5] ? row[5].toString().trim() : '';

    if (
      !date &&
      !target &&
      (diffRaw === '' || diffRaw === null) &&
      !category
    ) {
      continue;
    }

    const parsedDiff =
      diffRaw !== null && diffRaw !== undefined && diffRaw !== ''
        ? Number(diffRaw)
        : 0;
    const diff = isNaN(parsedDiff) ? 0 : parsedDiff;

    const parsedBalance =
      balanceRaw !== null && balanceRaw !== undefined && balanceRaw !== ''
        ? Number(balanceRaw)
        : null;
    const balance =
      parsedBalance !== null && !isNaN(parsedBalance) ? parsedBalance : null;

    const accounts = resolveAccountsFromTarget(target);

    logs.push({
      id: i,
      date,
      dateKey,
      target,
      accounts,
      diff,
      balance,
      category,
      note,
    });
  }
  return logs;
}

const calcInclusiveDays = (startIso, endIso) => {
  if (!startIso || !endIso) return 0;
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return 0;
  const diff = Math.floor((e.getTime() - s.getTime()) / 86400000) + 1;
  return diff > 0 ? diff : 0;
};

const getAccountGroupClass = (accName) => {
  if (['1', '2', '3', '4'].includes(accName)) return 'orb-group-yellow';
  if (['5', '7', '9'].includes(accName)) return 'orb-group-orange';
  if (['6', '8', '01'].includes(accName)) return 'orb-group-blue';
  if (['02', '04', '06'].includes(accName)) return 'orb-group-green';
  if (['03', '05', '07'].includes(accName)) return 'orb-group-pink';
  if (accName === '0') return 'orb-group-zero';
  return '';
};

const formatSigned = (num) => {
  if (num > 0) return `+${num.toLocaleString()}`;
  return num.toLocaleString();
};

const PERIOD_PRESETS = [
  { id: 'thisMonth', label: '今月' },
  { id: 'lastMonth', label: '先月' },
  { id: 'last7', label: '直近7日' },
  { id: 'last30', label: '直近30日' },
  { id: 'thisYear', label: '今年' },
  { id: 'all', label: '全期間' },
];

const getPresetDateRange = (presetId) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  switch (presetId) {
    case 'thisMonth': {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      return { start: toDateInputStr(start), end: toDateInputStr(today) };
    }
    case 'lastMonth': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { start: toDateInputStr(start), end: toDateInputStr(end) };
    }
    case 'last7': {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { start: toDateInputStr(start), end: toDateInputStr(today) };
    }
    case 'last30': {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      return { start: toDateInputStr(start), end: toDateInputStr(today) };
    }
    case 'thisYear': {
      const start = new Date(today.getFullYear(), 0, 1);
      return { start: toDateInputStr(start), end: toDateInputStr(today) };
    }
    case 'all':
    default:
      return { start: '', end: '' };
  }
};

export default function OrbTab({ data, initialSearch = null }) {
  // サブタブ切替（'history': 増減履歴 / 'analytics': 期間集計・ランキング）
  const [viewMode, setViewMode] = useState('history');

  // 共通の絞り込み状態（履歴・集計で連動）
  const [selectedTargets, setSelectedTargets] = useState([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activePreset, setActivePreset] = useState('all');

  // 履歴タブ専用の状態
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('すべて');
  const [diffSignFilter, setDiffSignFilter] = useState('all'); // 'all' | 'minus' | 'plus'
  const [includeGroupLogs, setIncludeGroupLogs] = useState(true);
  const [isCatOpen, setIsCatOpen] = useState(false);
  const [newestFirst, setNewestFirst] = useState(true);
  const [isTwoCol, setIsTwoCol] = useState(false);
  const [visibleCount, setVisibleCount] = useState(50);

  // 集計タブ専用の状態
  const [rankingMetric, setRankingMetric] = useState('spent'); // 'spent' | 'gained'
  const [rankingView, setRankingView] = useState('combined'); // 'combined' | 'perAccount'
  const [expandedRankCat, setExpandedRankCat] = useState(null);
  const [rankingLimit, setRankingLimit] = useState(10);

  const catDropdownRef = useRef(null);
  const lastAppliedNonceRef = useRef(null);

  // 全ページ検索からの検索語引き継ぎ（増減履歴タブへ切り替え＋全期間・全対象で絞り込み）
  useEffect(() => {
    if (!initialSearch || !initialSearch.query) return;
    if (lastAppliedNonceRef.current === initialSearch.nonce) return;
    lastAppliedNonceRef.current = initialSearch.nonce;
    setViewMode('history');
    setSearchTerm(initialSearch.query);
    setSelectedTargets([]);
    setSelectedCategory('すべて');
    setDiffSignFilter('all');
    setStartDate('');
    setEndDate('');
    setActivePreset('all');
    setIsCatOpen(false);
    setVisibleCount(50);
  }, [initialSearch]);

  useEffect(() => {
    if (!isCatOpen) return;
    const handleClickOutside = (e) => {
      if (
        catDropdownRef.current &&
        !catDropdownRef.current.contains(e.target)
      ) {
        setIsCatOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsCatOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCatOpen]);

  // 1. G1:L6からオーブ数を読み取り、指定の順番に整列
  const { accountList, totalOrbs } = useMemo(() => {
    if (!data || data.length < 6) {
      return { accountList: [], totalOrbs: 0 };
    }

    const pairs = [
      { nameRow: 0, valRow: 1 },
      { nameRow: 2, valRow: 3 },
      { nameRow: 4, valRow: 5 },
    ];

    const countMap = {};
    let total = 0;

    pairs.forEach(({ nameRow, valRow }) => {
      for (let col = 6; col <= 11; col++) {
        const rawName = data[nameRow]?.[col];
        const rawVal = data[valRow]?.[col];
        const name =
          rawName !== null && rawName !== undefined
            ? rawName.toString().trim()
            : '';
        const count =
          rawVal !== null && rawVal !== undefined && rawVal !== ''
            ? Number(rawVal)
            : null;

        if (name !== '' && count !== null && !isNaN(count)) {
          countMap[name] = count;
          total += count;
        }
      }
    });

    const list = ACCOUNT_ORDER.map((acc) => ({
      name: acc,
      count: countMap[acc] !== undefined ? countMap[acc] : 0,
    }));

    return { accountList: list, totalOrbs: total };
  }, [data]);

  // 2. 7行目以降から履歴データを抽出
  const baseLogs = useMemo(() => parseOrbHistoryLogs(data), [data]);

  const historyLogs = useMemo(
    () => (newestFirst ? [...baseLogs].reverse() : baseLogs),
    [baseLogs, newestFirst]
  );

  const categories = useMemo(() => {
    const set = new Set(baseLogs.map((l) => l.category).filter(Boolean));
    return ['すべて', ...Array.from(set)];
  }, [baseLogs]);

  // 選択中の対象をアカウント一覧へ展開（未選択なら全17アカウント）
  const effectiveAccounts = useMemo(() => {
    if (selectedTargets.length === 0) return [...ACCOUNT_ORDER];
    const set = new Set();
    selectedTargets.forEach((t) => {
      resolveAccountsFromTarget(t).forEach((acc) => set.add(acc));
    });
    return ACCOUNT_ORDER.filter((acc) => set.has(acc));
  }, [selectedTargets]);

  const effectiveAccountSet = useMemo(
    () => new Set(effectiveAccounts),
    [effectiveAccounts]
  );

  // 期間で絞り込んだログ（開始・終了が逆転していても自動補正）
  const { normalizedStart, normalizedEnd, periodLogs } = useMemo(() => {
    let s = startDate;
    let e = endDate;
    if (s && e && s > e) {
      [s, e] = [e, s];
    }

    const filtered = baseLogs.filter((log) => {
      if (!s && !e) return true;
      if (!log.dateKey) return false;
      if (s && log.dateKey < s) return false;
      if (e && log.dateKey > e) return false;
      return true;
    });

    return { normalizedStart: s, normalizedEnd: e, periodLogs: filtered };
  }, [baseLogs, startDate, endDate]);

  // 3. 期間集計（アカウント別＋選択範囲合算＋イベント別ランキング）
  const analytics = useMemo(() => {
    const perAccount = {};
    ACCOUNT_ORDER.forEach((acc) => {
      perAccount[acc] = {
        account: acc,
        gained: 0,
        spent: 0,
        net: 0,
        spentByCat: {},
        gainedByCat: {},
      };
    });

    let totalGained = 0;
    let totalSpent = 0;
    let matchedLogCount = 0;
    let minDateKey = '';
    let maxDateKey = '';

    const combinedSpentMap = new Map();
    const combinedGainedMap = new Map();

    const addToCatMap = (map, catName, amount, matchedAccs) => {
      if (!map.has(catName)) {
        map.set(catName, {
          category: catName,
          total: 0,
          entryCount: 0,
          accountTotals: {},
        });
      }
      const entry = map.get(catName);
      entry.total += amount * matchedAccs.length;
      entry.entryCount += 1;
      matchedAccs.forEach((acc) => {
        entry.accountTotals[acc] = (entry.accountTotals[acc] || 0) + amount;
      });
    };

    periodLogs.forEach((log) => {
      if (log.diff === 0 || log.accounts.length === 0) return;
      if (log.category === '初期値' || (!log.category && log.note === '初期値'))
        return;

      const catLabel = log.category || '（未分類）';
      const absDiff = Math.abs(log.diff);
      const isGain = log.diff > 0;

      // 全17アカウント個別の集計（上部カード連動＆アカウント別一覧用）
      log.accounts.forEach((acc) => {
        const st = perAccount[acc];
        if (!st) return;
        if (isGain) {
          st.gained += absDiff;
          st.gainedByCat[catLabel] = (st.gainedByCat[catLabel] || 0) + absDiff;
        } else {
          st.spent += absDiff;
          st.spentByCat[catLabel] = (st.spentByCat[catLabel] || 0) + absDiff;
        }
      });

      // 選択アカウント範囲に該当するアカウントだけを抽出
      const matchedAccs = log.accounts.filter((acc) =>
        effectiveAccountSet.has(acc)
      );
      if (matchedAccs.length === 0) return;

      matchedLogCount += 1;
      if (log.dateKey) {
        if (!minDateKey || log.dateKey < minDateKey) minDateKey = log.dateKey;
        if (!maxDateKey || log.dateKey > maxDateKey) maxDateKey = log.dateKey;
      }

      if (isGain) {
        totalGained += absDiff * matchedAccs.length;
        addToCatMap(combinedGainedMap, catLabel, absDiff, matchedAccs);
      } else {
        totalSpent += absDiff * matchedAccs.length;
        addToCatMap(combinedSpentMap, catLabel, absDiff, matchedAccs);
      }
    });

    // 各アカウントの収支・最多イベントを確定
    const pickTopEvent = (catObj) => {
      let topCat = '';
      let topVal = 0;
      Object.entries(catObj).forEach(([cat, val]) => {
        if (val > topVal) {
          topVal = val;
          topCat = cat;
        }
      });
      return topVal > 0 ? { category: topCat, amount: topVal } : null;
    };

    const perAccountList = ACCOUNT_ORDER.map((acc) => {
      const st = perAccount[acc];
      st.net = st.gained - st.spent;
      return {
        ...st,
        topSpent: pickTopEvent(st.spentByCat),
        topGained: pickTopEvent(st.gainedByCat),
      };
    });

    const formatRankings = (map) =>
      Array.from(map.values())
        .map((item) => {
          const breakdown = ACCOUNT_ORDER.filter(
            (acc) => item.accountTotals[acc] > 0
          ).map((acc) => ({
            account: acc,
            amount: item.accountTotals[acc],
          }));
          const accCount = breakdown.length;
          return {
            ...item,
            breakdown,
            accountCount: accCount,
            avgPerAcc: accCount > 0 ? Math.round(item.total / accCount) : 0,
          };
        })
        .sort((a, b) => b.total - a.total);

    const spentRankings = formatRankings(combinedSpentMap);
    const gainedRankings = formatRankings(combinedGainedMap);

    // 日平均の分母となる日数
    const spanStart = normalizedStart || minDateKey;
    const spanEnd = normalizedEnd || maxDateKey;
    const periodDays = calcInclusiveDays(spanStart, spanEnd);

    const netTotal = totalGained - totalSpent;
    const accCount = Math.max(1, effectiveAccounts.length);

    return {
      perAccountMap: perAccount,
      perAccountList,
      totalGained,
      totalSpent,
      netTotal,
      avgGainedPerAcc: Math.round(totalGained / accCount),
      avgSpentPerAcc: Math.round(totalSpent / accCount),
      avgNetPerAcc: Math.round(netTotal / accCount),
      dailyGained:
        periodDays > 0 ? Math.round((totalGained / periodDays) * 10) / 10 : 0,
      dailySpent:
        periodDays > 0 ? Math.round((totalSpent / periodDays) * 10) / 10 : 0,
      dailyGainedPerAcc:
        periodDays > 0
          ? Math.round((totalGained / accCount / periodDays) * 10) / 10
          : 0,
      dailySpentPerAcc:
        periodDays > 0
          ? Math.round((totalSpent / accCount / periodDays) * 10) / 10
          : 0,
      periodDays,
      spanStart,
      spanEnd,
      matchedLogCount,
      spentRankings,
      gainedRankings,
    };
  }, [
    periodLogs,
    effectiveAccountSet,
    effectiveAccounts,
    normalizedStart,
    normalizedEnd,
  ]);

  if (!data || data.length < 6) {
    return (
      <div className="generic-table-wrapper">
        オーブ推移データがありません。
      </div>
    );
  }

  const toggleTarget = (targetName) => {
    setSelectedTargets((prev) =>
      prev.includes(targetName)
        ? prev.filter((t) => t !== targetName)
        : [...prev, targetName]
    );
  };

  const handleApplyPreset = (presetId) => {
    const range = getPresetDateRange(presetId);
    setStartDate(range.start);
    setEndDate(range.end);
    setActivePreset(presetId);
    setExpandedRankCat(null);
  };

  const handleStartDateChange = (val) => {
    setStartDate(val);
    setActivePreset('custom');
    setExpandedRankCat(null);
  };

  const handleEndDateChange = (val) => {
    setEndDate(val);
    setActivePreset('custom');
    setExpandedRankCat(null);
  };

  const handleJumpToHistory = (categoryName, singleAccount = null) => {
    if (singleAccount) {
      setSelectedTargets([singleAccount]);
      setIncludeGroupLogs(true);
    }
    if (categoryName && categoryName !== '（未分類）') {
      setSelectedCategory(categoryName);
    } else {
      setSelectedCategory('すべて');
    }
    setDiffSignFilter('all');
    setSearchTerm('');
    setVisibleCount(50);
    setViewMode('history');
  };

  const hasSearch = hasEffectiveSearchQuery(searchTerm);
  const hasPeriodFilter = Boolean(normalizedStart || normalizedEnd);
  const showCardDeltas = viewMode === 'analytics' || hasPeriodFilter;

  // 4. 履歴タブのフィルタリング
  const filteredLogs = historyLogs.filter((log) => {
    if (hasPeriodFilter) {
      if (!log.dateKey) return false;
      if (normalizedStart && log.dateKey < normalizedStart) return false;
      if (normalizedEnd && log.dateKey > normalizedEnd) return false;
    }

    if (diffSignFilter === 'minus' && log.diff >= 0) return false;
    if (diffSignFilter === 'plus' && log.diff <= 0) return false;

    if (selectedTargets.length > 0) {
      if (includeGroupLogs) {
        const isMatch = log.accounts.some((acc) =>
          effectiveAccountSet.has(acc)
        );
        if (!isMatch) return false;
      } else {
        const rawTarget = log.target;
        let isMatch = false;
        if (rawTarget === 'メイン,サブ') {
          isMatch = selectedTargets.includes('メイン,サブ');
        } else {
          const tokens = rawTarget.split(',').map((s) => s.trim());
          isMatch = selectedTargets.some((sel) => tokens.includes(sel));
        }
        if (!isMatch) return false;
      }
    }

    if (selectedCategory !== 'すべて' && log.category !== selectedCategory) {
      return false;
    }

    if (hasSearch) {
      const haystack = `${log.date} ${log.target} ${log.category} ${log.note}`;
      if (!matchesMultiSearch(haystack, searchTerm)) return false;
    }

    return true;
  });

  const activeFilterCount =
    (hasSearch ? 1 : 0) +
    (selectedTargets.length > 0 ? 1 : 0) +
    (selectedCategory !== 'すべて' ? 1 : 0) +
    (hasPeriodFilter ? 1 : 0) +
    (diffSignFilter !== 'all' ? 1 : 0);

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedTargets([]);
    setSelectedCategory('すべて');
    setDiffSignFilter('all');
    setStartDate('');
    setEndDate('');
    setActivePreset('all');
    setIsCatOpen(false);
    setExpandedRankCat(null);
  };

  const isMultiAccountScope = effectiveAccounts.length > 1;
  const scopeLabel =
    selectedTargets.length === 0
      ? '全17アカウント'
      : effectiveAccounts.length === 1
      ? `アカウント ${effectiveAccounts[0]}（共通・グループ含む）`
      : `選択中 ${effectiveAccounts.length} アカウント（共通・グループ含む）`;

  const currentRankings =
    rankingMetric === 'spent'
      ? analytics.spentRankings
      : analytics.gainedRankings;
  const maxRankValue =
    currentRankings.length > 0 ? currentRankings[0].total : 1;

  const visiblePerAccountRows =
    selectedTargets.length === 0
      ? analytics.perAccountList
      : analytics.perAccountList.filter((row) =>
          effectiveAccountSet.has(row.account)
        );

  return (
    <div className="orb-wrapper">
      {/* 上部：アカウント別オーブ所持数（履歴・集計 共通ヘッダー） */}
      <div className="orb-summary-section">
        <div className="orb-summary-header">
          <div className="orb-title-area">
            <h2 className="orb-section-title">💎 アカウント別所持オーブ</h2>
            <span className="orb-hint">
              ※タップで絞り込み（複数選択可
              {showCardDeltas ? '・下段は期間収支' : ''}）
            </span>
          </div>
          <div className="orb-totals">
            <div className="orb-total-badge">
              全合計: <strong>{totalOrbs.toLocaleString()}</strong> 個
            </div>
          </div>
        </div>

        <div className="orb-account-strip">
          {accountList.map((item) => {
            const isSelected = selectedTargets.includes(item.name);
            const isIncludedByGroup =
              !isSelected &&
              selectedTargets.length > 0 &&
              effectiveAccountSet.has(item.name);
            const groupClass = getAccountGroupClass(item.name);
            const accDelta = analytics.perAccountMap[item.name]?.net || 0;

            return (
              <button
                key={item.name}
                className={`orb-acc-card ${groupClass} ${
                  isSelected ? 'selected' : ''
                } ${isIncludedByGroup ? 'group-included' : ''}`}
                onClick={() => toggleTarget(item.name)}
                title={
                  showCardDeltas
                    ? `アカ ${item.name}｜入手 +${(
                        analytics.perAccountMap[item.name]?.gained || 0
                      ).toLocaleString()} / 消費 -${(
                        analytics.perAccountMap[item.name]?.spent || 0
                      ).toLocaleString()}`
                    : `アカ ${item.name} で絞り込み`
                }
              >
                <div className="orb-acc-name">{item.name}</div>
                <div className="orb-acc-count">
                  {item.count.toLocaleString()}
                </div>
                {showCardDeltas && (
                  <div
                    className={`orb-acc-delta ${
                      accDelta > 0
                        ? 'plus'
                        : accDelta < 0
                        ? 'minus'
                        : 'zero'
                    }`}
                  >
                    {formatSigned(accDelta)}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* サブタブ切り替え（増減履歴 ／ 期間集計・ランキング） */}
      <div className="orb-view-tabs">
        <button
          type="button"
          className={`orb-view-tab-btn ${
            viewMode === 'history' ? 'active' : ''
          }`}
          onClick={() => setViewMode('history')}
        >
          📋 増減履歴
          <span className="orb-view-tab-count">
            {filteredLogs.length.toLocaleString()}
          </span>
        </button>
        <button
          type="button"
          className={`orb-view-tab-btn ${
            viewMode === 'analytics' ? 'active' : ''
          }`}
          onClick={() => setViewMode('analytics')}
        >
          📊 期間集計・ランキング
          {hasPeriodFilter && (
            <span className="orb-view-tab-badge">期間指定中</span>
          )}
        </button>
      </div>

      {/* =========================================================
          サブタブA：期間集計・ランキング
         ========================================================= */}
      {viewMode === 'analytics' && (
        <div className="orb-analytics-section">
          {/* 期間＆対象コントロール */}
          <div className="orb-analytics-controls">
            <div className="orb-period-row">
              <span className="orb-ctrl-label">期間:</span>
              <div className="orb-preset-group">
                {PERIOD_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`orb-preset-btn ${
                      activePreset === p.id ? 'active' : ''
                    }`}
                    onClick={() => handleApplyPreset(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="orb-date-inputs">
                <input
                  type="date"
                  className="orb-date-input"
                  value={startDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  aria-label="開始日"
                />
                <span className="orb-date-sep">〜</span>
                <input
                  type="date"
                  className="orb-date-input"
                  value={endDate}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  aria-label="終了日"
                />
              </div>
            </div>

            <div className="orb-period-row">
              <span className="orb-ctrl-label">対象:</span>
              <div className="attr-filters" style={{ alignItems: 'center' }}>
                <button
                  type="button"
                  className={`attr-btn ${
                    selectedTargets.length === 0 ? 'active' : ''
                  }`}
                  onClick={() => setSelectedTargets([])}
                >
                  すべて
                </button>
                {GROUP_TARGETS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`attr-btn ${
                      selectedTargets.includes(t) ? 'active' : ''
                    }`}
                    onClick={() => toggleTarget(t)}
                  >
                    {t}
                  </button>
                ))}
                <span style={{ color: '#444', margin: '0 2px' }}>|</span>
                {ACCOUNT_ORDER.map((acc) => (
                  <button
                    key={acc}
                    type="button"
                    className={`orb-target-num-btn ${
                      selectedTargets.includes(acc) ? 'active' : ''
                    }`}
                    onClick={() => toggleTarget(acc)}
                  >
                    {acc}
                  </button>
                ))}
              </div>
            </div>

            <div className="orb-analytics-scope-bar">
              <span className="orb-scope-pill">🎯 {scopeLabel}</span>
              <span className="orb-scope-meta">
                {analytics.spanStart && analytics.spanEnd
                  ? `${analytics.spanStart.replace(
                      /-/g,
                      '/'
                    )} 〜 ${analytics.spanEnd.replace(/-/g, '/')}（${
                      analytics.periodDays
                    }日間・${analytics.matchedLogCount.toLocaleString()}件）`
                  : '該当データなし'}
              </span>
            </div>
          </div>

          {/* 期間サマリー4指標カード */}
          <div className="orb-kpi-grid">
            <div className="orb-kpi-card kpi-gain">
              <div className="orb-kpi-label">📥 期間入手</div>
              <div className="orb-kpi-value plus">
                +{analytics.totalGained.toLocaleString()}
                <small> 個</small>
              </div>
              {isMultiAccountScope && (
                <div className="orb-kpi-sub">
                  1アカ平均: +{analytics.avgGainedPerAcc.toLocaleString()} 個
                </div>
              )}
            </div>

            <div className="orb-kpi-card kpi-spent">
              <div className="orb-kpi-label">📤 期間消費</div>
              <div className="orb-kpi-value minus">
                -{analytics.totalSpent.toLocaleString()}
                <small> 個</small>
              </div>
              {isMultiAccountScope && (
                <div className="orb-kpi-sub">
                  1アカ平均: -{analytics.avgSpentPerAcc.toLocaleString()} 個
                </div>
              )}
            </div>

            <div className="orb-kpi-card kpi-net">
              <div className="orb-kpi-label">⚖️ 期間収支（純増減）</div>
              <div
                className={`orb-kpi-value ${
                  analytics.netTotal > 0
                    ? 'plus'
                    : analytics.netTotal < 0
                    ? 'minus'
                    : ''
                }`}
              >
                {formatSigned(analytics.netTotal)}
                <small> 個</small>
              </div>
              {isMultiAccountScope && (
                <div className="orb-kpi-sub">
                  1アカ平均: {formatSigned(analytics.avgNetPerAcc)} 個
                </div>
              )}
            </div>

            <div className="orb-kpi-card kpi-daily">
              <div className="orb-kpi-label">
                📆 1日平均（{analytics.periodDays}日間）
              </div>
              <div className="orb-kpi-daily-lines">
                <span className="orb-kpi-daily-gain">
                  入手 +{analytics.dailyGained.toLocaleString()}
                </span>
                <span className="orb-kpi-daily-sep">/</span>
                <span className="orb-kpi-daily-spent">
                  消費 -{analytics.dailySpent.toLocaleString()}
                </span>
              </div>
              {isMultiAccountScope && (
                <div className="orb-kpi-sub">
                  1アカ/日: +{analytics.dailyGainedPerAcc} / -
                  {analytics.dailySpentPerAcc}
                </div>
              )}
            </div>
          </div>

          {/* ランキング＆アカウント別比較ボード */}
          <div className="orb-ranking-panel">
            <div className="orb-ranking-header">
              <div className="orb-segmented-ctrl">
                <button
                  type="button"
                  className={`orb-seg-btn ${
                    rankingMetric === 'spent' ? 'active is-spent' : ''
                  }`}
                  onClick={() => {
                    setRankingMetric('spent');
                    setExpandedRankCat(null);
                    setRankingLimit(10);
                  }}
                >
                  📤 消費イベント
                </button>
                <button
                  type="button"
                  className={`orb-seg-btn ${
                    rankingMetric === 'gained' ? 'active is-gain' : ''
                  }`}
                  onClick={() => {
                    setRankingMetric('gained');
                    setExpandedRankCat(null);
                    setRankingLimit(10);
                  }}
                >
                  📥 獲得イベント
                </button>
              </div>

              <div className="orb-segmented-ctrl">
                <button
                  type="button"
                  className={`orb-seg-btn ${
                    rankingView === 'combined' ? 'active' : ''
                  }`}
                  onClick={() => setRankingView('combined')}
                >
                  🌐 合算ランキング
                </button>
                <button
                  type="button"
                  className={`orb-seg-btn ${
                    rankingView === 'perAccount' ? 'active' : ''
                  }`}
                  onClick={() => setRankingView('perAccount')}
                >
                  👤 アカウント別最多一覧
                </button>
              </div>
            </div>

            {/* パターン1：合算イベントランキング */}
            {rankingView === 'combined' ? (
              currentRankings.length === 0 ? (
                <div className="orb-analytics-empty">
                  指定期間・対象に一致する
                  {rankingMetric === 'spent' ? '消費' : '獲得'}
                  イベントはありません。
                </div>
              ) : (
                <>
                  <div className="orb-rank-hint">
                    ※イベントをタップするとアカウント別内訳と履歴リンクが開きます
                  </div>
                  <div className="orb-rank-list">
                    {currentRankings.slice(0, rankingLimit).map((item, idx) => {
                      const pct = Math.max(
                        3,
                        Math.round((item.total / maxRankValue) * 100)
                      );
                      const isExpanded = expandedRankCat === item.category;
                      const isSpent = rankingMetric === 'spent';
                      const rankClass =
                        idx === 0
                          ? 'rank-1'
                          : idx === 1
                          ? 'rank-2'
                          : idx === 2
                          ? 'rank-3'
                          : '';

                      return (
                        <div
                          key={item.category}
                          className={`orb-rank-card ${
                            isExpanded ? 'is-expanded' : ''
                          }`}
                        >
                          <button
                            type="button"
                            className="orb-rank-row-btn"
                            onClick={() =>
                              setExpandedRankCat(
                                isExpanded ? null : item.category
                              )
                            }
                          >
                            <div className="orb-rank-top">
                              <div className="orb-rank-left">
                                <span
                                  className={`orb-rank-medal ${rankClass}`}
                                >
                                  {idx + 1}
                                </span>
                                <span className="orb-rank-name">
                                  {item.category}
                                </span>
                              </div>
                              <div className="orb-rank-right">
                                <span
                                  className={`orb-rank-amount ${
                                    isSpent ? 'minus' : 'plus'
                                  }`}
                                >
                                  {isSpent ? '-' : '+'}
                                  {item.total.toLocaleString()} 個
                                </span>
                                <span className="orb-rank-meta">
                                  {isMultiAccountScope
                                    ? `${item.accountCount}アカ・平均 ${item.avgPerAcc.toLocaleString()}`
                                    : `${item.entryCount}回`}
                                </span>
                                <span className="orb-rank-chevron">
                                  {isExpanded ? '▲' : '▼'}
                                </span>
                              </div>
                            </div>

                            <div className="orb-rank-bar-track">
                              <div
                                className={`orb-rank-bar-fill ${
                                  isSpent ? 'is-spent' : 'is-gain'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="orb-rank-detail">
                              <div className="orb-rank-breakdown">
                                {item.breakdown.map((b) => (
                                  <button
                                    key={b.account}
                                    type="button"
                                    className={`orb-breakdown-chip ${getAccountGroupClass(
                                      b.account
                                    )}`}
                                    onClick={() =>
                                      handleJumpToHistory(
                                        item.category,
                                        b.account
                                      )
                                    }
                                    title={`アカ ${b.account} の履歴を見る`}
                                  >
                                    <span className="orb-bd-acc">
                                      {b.account}
                                    </span>
                                    <span
                                      className={`orb-bd-val ${
                                        isSpent ? 'minus' : 'plus'
                                      }`}
                                    >
                                      {isSpent ? '-' : '+'}
                                      {b.amount.toLocaleString()}
                                    </span>
                                  </button>
                                ))}
                              </div>

                              <div className="orb-rank-detail-actions">
                                <button
                                  type="button"
                                  className="orb-jump-history-btn"
                                  onClick={() =>
                                    handleJumpToHistory(item.category)
                                  }
                                >
                                  📋 このイベントの履歴を見る →
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {currentRankings.length > rankingLimit && (
                    <div style={{ textAlign: 'center', marginTop: '12px' }}>
                      <button
                        type="button"
                        className="orb-load-more-btn"
                        onClick={() => setRankingLimit((prev) => prev + 20)}
                      >
                        さらに表示（残り{' '}
                        {currentRankings.length - rankingLimit} イベント）
                      </button>
                    </div>
                  )}
                </>
              )
            ) : (
              /* パターン2：アカウント別 最多イベント一覧 */
              <div className="orb-per-account-list">
                {visiblePerAccountRows.map((row) => {
                  const isSpent = rankingMetric === 'spent';
                  const topEv = isSpent ? row.topSpent : row.topGained;

                  return (
                    <div
                      key={row.account}
                      className={`orb-per-acc-row ${getAccountGroupClass(
                        row.account
                      )}`}
                    >
                      <div className="orb-per-acc-id">
                        <span className="orb-per-acc-badge">{row.account}</span>
                      </div>

                      <div className="orb-per-acc-nums">
                        <span className="orb-per-num plus">
                          +{row.gained.toLocaleString()}
                        </span>
                        <span className="orb-per-num minus">
                          -{row.spent.toLocaleString()}
                        </span>
                        <span
                          className={`orb-per-num net ${
                            row.net > 0
                              ? 'plus'
                              : row.net < 0
                              ? 'minus'
                              : 'zero'
                          }`}
                        >
                          収支 {formatSigned(row.net)}
                        </span>
                      </div>

                      <div className="orb-per-acc-top-ev">
                        {topEv ? (
                          <button
                            type="button"
                            className="orb-per-ev-btn"
                            onClick={() =>
                              handleJumpToHistory(topEv.category, row.account)
                            }
                            title="タップでこのアカウントの該当イベント履歴を見る"
                          >
                            <span className="orb-per-ev-tag">
                              {isSpent ? '最多消費' : '最多獲得'}
                            </span>
                            <span className="orb-per-ev-name">
                              {topEv.category}
                            </span>
                            <span
                              className={`orb-per-ev-val ${
                                isSpent ? 'minus' : 'plus'
                              }`}
                            >
                              {isSpent ? '-' : '+'}
                              {topEv.amount.toLocaleString()}
                            </span>
                          </button>
                        ) : (
                          <span className="orb-per-ev-empty">
                            {isSpent ? '消費なし' : '獲得なし'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================
          サブタブB：増減履歴
         ========================================================= */}
      {viewMode === 'history' && (
        <>
          <FilterAccordion
            title="検索・絞り込み"
            activeCount={activeFilterCount}
            summary={`${filteredLogs.length.toLocaleString()} 件`}
            onReset={handleResetFilters}
            openSignal={initialSearch?.nonce || null}
          >
            <div className="orb-search-bar-row">
              <input
                type="text"
                className="search-input"
                style={{ marginBottom: 0 }}
                placeholder="備考・カテゴリ・日付で検索（,区切りで複数 例: 書庫,ガチャ）..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <button
                className="orb-sort-btn"
                onClick={() => setIsTwoCol(!isTwoCol)}
                title="表示列数の切り替え"
              >
                {isTwoCol ? '📋 1列表示' : '🗂️ 2列表示'}
              </button>
              <button
                className="orb-sort-btn"
                onClick={() => setNewestFirst(!newestFirst)}
              >
                {newestFirst ? '⬇ 最新順' : '⬆ 古い順'}
              </button>
            </div>

            {/* 期間絞り込み（集計タブと連動） */}
            <div
              className="filter-row orb-history-period-row"
              style={{ alignItems: 'center', marginTop: '10px' }}
            >
              <span
                className="filter-label"
                style={{ width: 'auto', marginTop: 0 }}
              >
                期間:
              </span>
              <div className="orb-preset-group">
                {PERIOD_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`orb-preset-btn ${
                      activePreset === p.id ? 'active' : ''
                    }`}
                    onClick={() => handleApplyPreset(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="orb-date-inputs">
                <input
                  type="date"
                  className="orb-date-input"
                  value={startDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  aria-label="開始日"
                />
                <span className="orb-date-sep">〜</span>
                <input
                  type="date"
                  className="orb-date-input"
                  value={endDate}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  aria-label="終了日"
                />
              </div>
            </div>

            <div
              className="filter-row"
              style={{ alignItems: 'center', marginTop: '10px' }}
            >
              <span
                className="filter-label"
                style={{ width: 'auto', marginTop: 0 }}
              >
                対象:
              </span>
              <div className="attr-filters" style={{ alignItems: 'center' }}>
                <button
                  className={`attr-btn ${
                    selectedTargets.length === 0 ? 'active' : ''
                  }`}
                  onClick={() => setSelectedTargets([])}
                >
                  すべて
                </button>

                {GROUP_TARGETS.map((t) => (
                  <button
                    key={t}
                    className={`attr-btn ${
                      selectedTargets.includes(t) ? 'active' : ''
                    }`}
                    onClick={() => toggleTarget(t)}
                  >
                    {t}
                  </button>
                ))}

                <span style={{ color: '#444', margin: '0 2px' }}>|</span>

                {ACCOUNT_ORDER.map((acc) => (
                  <button
                    key={acc}
                    className={`orb-target-num-btn ${
                      selectedTargets.includes(acc) ? 'active' : ''
                    }`}
                    onClick={() => toggleTarget(acc)}
                  >
                    {acc}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="filter-row"
              style={{
                alignItems: 'center',
                marginTop: '10px',
                position: 'relative',
                gap: '12px',
              }}
            >
              <span
                className="filter-label"
                style={{ width: 'auto', marginTop: 0 }}
              >
                増減:
              </span>
              <div className="orb-segmented-ctrl">
                <button
                  type="button"
                  className={`orb-seg-btn ${
                    diffSignFilter === 'all' ? 'active' : ''
                  }`}
                  onClick={() => setDiffSignFilter('all')}
                >
                  すべて
                </button>
                <button
                  type="button"
                  className={`orb-seg-btn ${
                    diffSignFilter === 'minus' ? 'active is-spent' : ''
                  }`}
                  onClick={() => setDiffSignFilter('minus')}
                >
                  📤 消費のみ (-)
                </button>
                <button
                  type="button"
                  className={`orb-seg-btn ${
                    diffSignFilter === 'plus' ? 'active is-gain' : ''
                  }`}
                  onClick={() => setDiffSignFilter('plus')}
                >
                  📥 獲得のみ (+)
                </button>
              </div>

              <span
                className="filter-label"
                style={{ width: 'auto', marginTop: 0 }}
              >
                カテゴリ:
              </span>
              <div className="orb-cat-dropdown-wrap" ref={catDropdownRef}>
                <button
                  className="orb-cat-dropdown-btn"
                  onClick={() => setIsCatOpen(!isCatOpen)}
                >
                  {selectedCategory === 'すべて'
                    ? 'すべてのカテゴリ'
                    : selectedCategory}{' '}
                  ▼
                </button>

                {isCatOpen && (
                  <div className="orb-cat-dropdown-menu">
                    {categories.map((cat) => (
                      <div
                        key={cat}
                        className={`orb-cat-option ${
                          selectedCategory === cat ? 'selected' : ''
                        }`}
                        onClick={() => {
                          setSelectedCategory(cat);
                          setIsCatOpen(false);
                        }}
                      >
                        {cat}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {selectedCategory !== 'すべて' && (
                <button
                  className="orb-clear-btn"
                  onClick={() => setSelectedCategory('すべて')}
                >
                  クリア
                </button>
              )}

              {selectedTargets.length > 0 && (
                <label className="daily-checkbox-label">
                  <input
                    type="checkbox"
                    checked={includeGroupLogs}
                    onChange={(e) => setIncludeGroupLogs(e.target.checked)}
                  />
                  共通・メイン等のグループ行も含める
                </label>
              )}
            </div>
          </FilterAccordion>

          {/* 履歴リスト */}
          <div
            className={`orb-table-container ${
              isTwoCol ? 'two-col' : 'one-col'
            }`}
          >
            {filteredLogs.length === 0 ? (
              <div className="orb-analytics-empty">
                条件に一致する履歴がありません。
              </div>
            ) : (
              filteredLogs.slice(0, visibleCount).map((log) => {
                const isPlus = log.diff > 0;
                const isMinus = log.diff < 0;
                return (
                  <div key={log.id} className="orb-table-row">
                    <span className="orb-col-date">{log.date}</span>
                    <span className="orb-col-target" title={log.target}>
                      {log.target}
                    </span>
                    <span
                      className={`orb-col-diff ${
                        isPlus ? 'plus' : isMinus ? 'minus' : 'zero'
                      }`}
                    >
                      {isPlus ? `+${log.diff}` : log.diff}
                    </span>
                    <span className="orb-col-balance">
                      {log.balance !== null
                        ? `残 ${log.balance.toLocaleString()}`
                        : ''}
                    </span>
                    <span className="orb-col-content">
                      {log.category && (
                        <span className="orb-log-category">{log.category}</span>
                      )}
                      {log.note && (
                        <span className="orb-log-note">{log.note}</span>
                      )}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {/* 続きを表示するボタン */}
          {filteredLogs.length > visibleCount && (
            <div style={{ textAlign: 'center', marginTop: '14px' }}>
              <button
                className="orb-load-more-btn"
                onClick={() => setVisibleCount((prev) => prev + 100)}
              >
                さらに100件表示（残り {filteredLogs.length - visibleCount} 件）
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}