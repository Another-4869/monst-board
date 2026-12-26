// アプリ本体・ホーム画面・タブ切替＆データ同期・合言葉ロック・毎時00分自動同期・お気に入り同期

import React, { useState, useEffect, useMemo, useRef } from 'react';
import './style.css';

import CharacterTab, {
  CharacterDetailModal,
  parseCharacterRows,
} from './components/CharacterTab';
import WakuwakuTab from './components/WakuwakuTab';
import FormationTab, {
  parseFormationQuests,
  detectFallbackAttr,
} from './components/FormationTab';
import OrbTab from './components/OrbTab';
import TodoTab from './components/TodoTab';
import DailyLogTab, {
  parseDailyDate,
  getTodayDateInfo,
  isMonstDayDate,
} from './components/DailyLogTab';
import ScheduleTab, {
  buildEventDoneKey,
  EventDetailModal,
} from './components/ScheduleTab';
import AdventTab, {
  parseAdventHistorySheet,
  parseAdventCollectionSheet,
  findAdventCollectionInfo,
  formatScheduleLuckBadge,
  getCurrentAdventDay,
  findMatchingFormations,
  getDifficultyClass,
  buildGameWithQuestSearchUrl,
  QuestFormationModal,
} from './components/AdventTab';
import AdventCollectionTab, {
  parseAdventCollectionRows,
  CollectionDetailModal,
} from './components/AdventCollectionTab';
import ChangelogTab, { CHANGELOG_DATA } from './components/ChangelogTab';
import GlobalSearchModal from './components/GlobalSearchModal';

const AUTH_TOKEN_STORAGE_KEY = 'monstBoardAuthToken';
const AUTO_SYNC_RETRY_DELAY_MS = 5 * 60 * 1000; // 通信エラー時の再試行待機（5分）

// 指定時刻が属する「○時00分00秒」のタイムスタンプを取得
const getHourStartMs = (ms = Date.now()) => {
  const d = new Date(ms);
  d.setMinutes(0, 0, 0);
  return d.getTime();
};

// キャラのお気に入りキー生成（キャラタブ・厳選タブ共通で図鑑No.を優先）
const buildCharFavKey = (no, name = '') => {
  const noStr = no !== null && no !== undefined ? String(no).trim() : '';
  if (noStr) return noStr;
  return String(name || '').trim();
};

// ChangelogTab.js の一番上にある最新バージョンと日付を自動取得
const LATEST_RELEASE = CHANGELOG_DATA[0] || {
  version: 'Ver.2.0.0',
  date: '2026/11/19',
};
const IS_V2_RELEASE = /^Ver\.2\./.test(LATEST_RELEASE.version);

// スプレッドシートの順番に合わせて配置
const NAV_ITEMS = [
  { id: 'ホーム', label: 'ホーム', icon: '🏠', desc: 'メインメニュー・今日の予定・直近ToDo' },
  { id: 'ToDo', label: 'ToDo', icon: '📋', desc: 'タスク進捗・期限・対象別管理' },
  { id: 'キャラ', label: 'キャラ', icon: '👾', desc: '各アカウントの所持キャラ一覧' },
  { id: '実', label: '厳選', icon: '🍎', desc: 'わくわくの実の厳選状況テーブル' },
  { id: '編成', label: '編成', icon: '⚔️', desc: 'クエスト別の周回・攻略パーティ' },
  { id: 'オーブ', label: 'オーブ', icon: '💎', desc: '各アカウントのオーブ数・増減履歴' },
  { id: '日別記録', label: '日別記録', icon: '📅', desc: '日ごとのグループ別タスク・消化履歴' },
  { id: 'イベント予定', label: 'イベント予定', icon: '🗓️', desc: '公式イベント・定期イベ・ToDo期限カレンダー' },
  { id: '降臨', label: '降臨', icon: '⚔️', desc: '絶級（滅絶・黎絶・轟絶・爆絶）の降臨スケジュール・履歴' },
  { id: '降臨運極状況', label: '降臨運極状況', icon: '🍀', desc: '降臨キャラの運極達成率・難易度/属性別一覧' },
];

// URLハッシュとタブIDの相互マッピング（戻る・進む・リロード対応用）
const TAB_TO_SLUG = {
  ホーム: '',
  ToDo: 'todo',
  キャラ: 'character',
  実: 'wakuwaku',
  編成: 'formation',
  オーブ: 'orb',
  日別記録: 'daily',
  イベント予定: 'schedule',
  降臨: 'advent',
  降臨運極状況: 'collection',
  変更履歴: 'changelog',
};

const SLUG_TO_TAB = Object.entries(TAB_TO_SLUG).reduce((acc, [tabId, slug]) => {
  if (slug) acc[slug] = tabId;
  return acc;
}, {});

const isValidTabId = (tabId) =>
  Object.prototype.hasOwnProperty.call(TAB_TO_SLUG, tabId);

const getTabIdFromHash = () => {
  if (typeof window === 'undefined') return 'ホーム';
  const rawHash = window.location.hash.replace(/^#/, '').trim();
  if (!rawHash) return 'ホーム';
  if (SLUG_TO_TAB[rawHash]) return SLUG_TO_TAB[rawHash];
  try {
    const decoded = decodeURIComponent(rawHash);
    if (isValidTabId(decoded)) return decoded;
  } catch (e) {}
  return 'ホーム';
};

const buildTabUrl = (tabId) => {
  if (typeof window === 'undefined') return '';
  const base = `${window.location.pathname}${window.location.search}`;
  const slug = TAB_TO_SLUG[tabId] || '';
  return slug ? `${base}#${slug}` : base;
};

const getTabNavInfo = (tabId) => {
  if (tabId === '変更履歴') return { icon: '🕒', label: '変更履歴' };
  return NAV_ITEMS.find((item) => item.id === tabId) || NAV_ITEMS[0];
};

const getTabDisplayLabel = (tabId) => {
  if (!tabId) return '';
  return getTabNavInfo(tabId).label;
};

// イベント予定シートの日時文字列をDateへ変換するヘルパー
const parseEventDateTime = (val, isEnd = false) => {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date && !isNaN(val.getTime())) {
    return { date: val, hasTime: !(val.getHours() === 0 && val.getMinutes() === 0) };
  }

  const str = val.toString().trim();
  if (!str) return null;

  if (str.includes('T') || /^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      const hasTime = !(d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0);
      if (isEnd && !hasTime) {
        d.setHours(23, 59, 59, 999);
      }
      return { date: d, hasTime };
    }
  }

  const m = str.match(
    /^(?:(\d{4})[/-])?(\d{1,2})[/-](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/
  );
  if (m) {
    const nowYear = new Date().getFullYear();
    const year = m[1] ? Number(m[1]) : nowYear;
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    const hasTime = m[4] !== undefined;
    const hour = hasTime ? Number(m[4]) : isEnd ? 23 : 0;
    const minute = hasTime ? Number(m[5]) : isEnd ? 59 : 0;
    const sec = hasTime ? 0 : isEnd ? 59 : 0;
    const d = new Date(year, month, day, hour, minute, sec);
    if (!isNaN(d.getTime())) {
      return { date: d, hasTime };
    }
  }

  return null;
};

// イベント終了日時の表示整形（例: 11/28 11:59 または 11/28）
const formatEventEndLabel = (dateObj, hasTime) => {
  if (!dateObj) return '';
  const md = `${dateObj.getMonth() + 1}/${dateObj.getDate()}`;
  if (!hasTime) return md;
  const hh = dateObj.getHours().toString().padStart(2, '0');
  const mm = dateObj.getMinutes().toString().padStart(2, '0');
  return `${md} ${hh}:${mm}`;
};

export default function App() {
  // 合言葉（トークン）認証状態
  const [authToken, setAuthToken] = useState(() => {
    try {
      return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || '';
    } catch (e) {
      return '';
    }
  });
  const [tokenInput, setTokenInput] = useState('');
  const [showTokenText, setShowTokenText] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isCheckingAuth, setIsCheckingAuth] = useState(false);

  const [sheetData, setSheetData] = useState(null);
  const [isFirstLoading, setIsFirstLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState('');

  // URLハッシュから初期タブを決定（未指定なら「ホーム」）
  const [activeTab, setActiveTab] = useState(() => getTabIdFromHash());
  // アプリ内の戻る履歴状態（ブラウザの戻る／進むと同期）
  const [historyState, setHistoryState] = useState({ idx: 0, prevTab: null });
  // 左側のスライドメニュー（ハンバーガーメニュー）の開閉状態
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // 全ページ横断検索モーダル＆各タブへの検索語引き継ぎ用
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [tabSearchPayload, setTabSearchPayload] = useState(null);

  // 共通詳細モーダル群（ホーム画面・編成タブ・全ページ検索で共用）
  const [selectedHomeEvent, setSelectedHomeEvent] = useState(null);
  const [isSavingHomeManualDone, setIsSavingHomeManualDone] = useState(false);
  const [selectedHomeAdventQuest, setSelectedHomeAdventQuest] = useState(null);
  const [selectedGlobalChar, setSelectedGlobalChar] = useState(null);
  const [selectedGlobalCollection, setSelectedGlobalCollection] = useState(null);

  const API_URL =
    'https://script.google.com/macros/s/AKfycbwib0t7ry7W0YFitVtnwLp0FFI1hhMBMFNfpaWz_LqGRau5nB3PdnP2GGxIytCmRnvziA/exec';

  const lastSyncTimestampRef = useRef(0);
  const nextAutoSyncRetryRef = useRef(0);
  const isSyncingRef = useRef(false);
  const fetchLatestDataRef = useRef(null);

  // 認証情報と端末キャッシュを消してロック画面へ戻す
  const clearAuthAndLock = (errorMessage = '') => {
    lastSyncTimestampRef.current = 0;
    nextAutoSyncRetryRef.current = 0;
    isSyncingRef.current = false;
    try {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      localStorage.removeItem('monstData');
      localStorage.removeItem('monstLastSync');
    } catch (e) {}
    setAuthToken('');
    setSheetData(null);
    setLastSyncTime('');
    setIsMenuOpen(false);
    setIsGlobalSearchOpen(false);
    setSelectedHomeEvent(null);
    setSelectedHomeAdventQuest(null);
    setSelectedGlobalChar(null);
    setSelectedGlobalCollection(null);
    setIsFirstLoading(false);
    setIsSyncing(false);
    setAuthError(errorMessage);
  };

  const fetchLatestData = async (forceRefresh = false, tokenOverride = null) => {
    const activeToken = tokenOverride !== null ? tokenOverride : authToken;
    if (!activeToken) {
      setIsFirstLoading(false);
      setIsSyncing(false);
      return false;
    }
    if (isSyncingRef.current && tokenOverride === null) {
      return false;
    }

    isSyncingRef.current = true;
    setIsSyncing(true);
    const qs = new URLSearchParams({ token: activeToken });
    if (forceRefresh) qs.set('refresh', '1');

    try {
      const res = await fetch(`${API_URL}?${qs.toString()}`);
      const result = await res.json();

      if (!result || result.status !== 'success' || !result.data) {
        const errCode = result && result.code ? result.code : '';
        const errMsg =
          (result && result.message) || 'データの取得に失敗しました。';

        if (errCode === 'UNAUTHORIZED' || errCode === 'TOKEN_NOT_CONFIGURED') {
          clearAuthAndLock(
            errCode === 'UNAUTHORIZED'
              ? '合言葉が正しくないか、変更されました。もう一度入力してください。'
              : errMsg
          );
          return false;
        }

        nextAutoSyncRetryRef.current = Date.now() + AUTO_SYNC_RETRY_DELAY_MS;
        setIsSyncing(false);
        setIsFirstLoading(false);
        return false;
      }

      setSheetData(result.data);
      setAuthError('');
      lastSyncTimestampRef.current = Date.now();
      nextAutoSyncRetryRef.current = 0;

      const now = new Date();
      const timeString = `${
        now.getMonth() + 1
      }/${now.getDate()} ${now.getHours()}:${now
        .getMinutes()
        .toString()
        .padStart(2, '0')}`;
      setLastSyncTime(timeString);

      try {
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, activeToken);
        localStorage.setItem('monstData', JSON.stringify(result.data));
        localStorage.setItem('monstLastSync', timeString);
      } catch (e) {}

      setIsFirstLoading(false);
      setIsSyncing(false);
      return true;
    } catch (err) {
      console.error('同期エラー:', err);
      nextAutoSyncRetryRef.current = Date.now() + AUTO_SYNC_RETRY_DELAY_MS;
      setIsSyncing(false);
      setIsFirstLoading(false);
      if (tokenOverride !== null || !sheetData) {
        setAuthError('通信エラーが発生しました。時間をおいて再度お試しください。');
      }
      return false;
    } finally {
      isSyncingRef.current = false;
    }
  };

  fetchLatestDataRef.current = fetchLatestData;

  // ロック画面の送信ハンドラ
  const handleUnlockSubmit = async (e) => {
    e.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      setAuthError('合言葉を入力してください。');
      return;
    }
    setIsCheckingAuth(true);
    setAuthError('');
    const ok = await fetchLatestData(false, trimmed);
    setIsCheckingAuth(false);
    if (ok) {
      setAuthToken(trimmed);
      setTokenInput('');
      setShowTokenText(false);
    }
  };

  // イベントの手動完了を切り替え（画面は即時反映＋裏でGASへ同期）
  const handleToggleManualDone = async (eventKey, nextDone, expiresAtMs) => {
    let prevKeys = [];

    setSheetData((prev) => {
      if (!prev) return prev;
      prevKeys = Array.isArray(prev._manualDoneEvents)
        ? prev._manualDoneEvents
        : [];
      const nextSet = new Set(prevKeys);
      if (nextDone) nextSet.add(eventKey);
      else nextSet.delete(eventKey);

      const updated = {
        ...prev,
        _manualDoneEvents: Array.from(nextSet),
      };
      try {
        localStorage.setItem('monstData', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });

    try {
      const qs = new URLSearchParams({
        token: authToken,
        action: 'toggleManualDone',
        eventKey,
        done: nextDone ? 'true' : 'false',
        expiresAt: expiresAtMs ? String(expiresAtMs) : '',
      });
      const res = await fetch(`${API_URL}?${qs.toString()}`);
      const json = await res.json();

      if (json && json.code === 'UNAUTHORIZED') {
        clearAuthAndLock(
          '合言葉が変更されたためロックしました。新しい合言葉を入力してください。'
        );
        return;
      }

      if (json && json.status === 'success' && Array.isArray(json.manualDoneEvents)) {
        setSheetData((prev) => {
          if (!prev) return prev;
          const synced = {
            ...prev,
            _manualDoneEvents: json.manualDoneEvents,
          };
          try {
            localStorage.setItem('monstData', JSON.stringify(synced));
          } catch (e) {}
          return synced;
        });
      } else {
        throw new Error((json && json.message) || '保存に失敗しました');
      }
    } catch (err) {
      console.error('手動完了の保存エラー:', err);
      setSheetData((prev) => {
        if (!prev) return prev;
        const reverted = { ...prev, _manualDoneEvents: prevKeys };
        try {
          localStorage.setItem('monstData', JSON.stringify(reverted));
        } catch (e) {}
        return reverted;
      });
      alert('完了状態の保存に失敗しました。時間をおいて再度お試しください。');
    }
  };

  // お気に入り（キャラ／クエスト）の同期状態
  const favoriteData = useMemo(() => {
    const raw = sheetData && sheetData._favorites;
    const chars = Array.isArray(raw && raw.chars)
      ? raw.chars.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    const quests = Array.isArray(raw && raw.quests)
      ? raw.quests.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    return {
      chars,
      quests,
      charSet: new Set(chars),
      questSet: new Set(quests),
    };
  }, [sheetData]);

  // お気に入り（★）を切り替え（画面は即時反映＋裏でGASへ同期）
  const handleToggleFavorite = async (type, itemKey, nextFavOverride) => {
    const field = type === 'char' ? 'chars' : type === 'quest' ? 'quests' : '';
    const cleanKey = String(itemKey || '').trim();
    if (!field || !cleanKey) return;

    let prevFavorites = { chars: [], quests: [] };
    let nextFav = true;

    setSheetData((prev) => {
      if (!prev) return prev;
      const curRaw = prev._favorites || {};
      const curChars = Array.isArray(curRaw.chars) ? curRaw.chars : [];
      const curQuests = Array.isArray(curRaw.quests) ? curRaw.quests : [];
      prevFavorites = { chars: [...curChars], quests: [...curQuests] };

      const targetList = field === 'chars' ? curChars : curQuests;
      const currentlyFav = targetList.includes(cleanKey);
      nextFav =
        typeof nextFavOverride === 'boolean' ? nextFavOverride : !currentlyFav;

      const updatedList = targetList.filter((k) => k !== cleanKey);
      if (nextFav) updatedList.push(cleanKey);

      const updated = {
        ...prev,
        _favorites: {
          chars: field === 'chars' ? updatedList : curChars,
          quests: field === 'quests' ? updatedList : curQuests,
        },
      };
      try {
        localStorage.setItem('monstData', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });

    try {
      const qs = new URLSearchParams({
        token: authToken,
        action: 'toggleFavorite',
        type,
        key: cleanKey,
        fav: nextFav ? 'true' : 'false',
      });
      const res = await fetch(`${API_URL}?${qs.toString()}`);
      const json = await res.json();

      if (json && json.code === 'UNAUTHORIZED') {
        clearAuthAndLock(
          '合言葉が変更されたためロックしました。新しい合言葉を入力してください。'
        );
        return;
      }

      if (json && json.status === 'success' && json.favorites) {
        setSheetData((prev) => {
          if (!prev) return prev;
          const synced = {
            ...prev,
            _favorites: json.favorites,
          };
          try {
            localStorage.setItem('monstData', JSON.stringify(synced));
          } catch (e) {}
          return synced;
        });
      } else {
        throw new Error((json && json.message) || '保存に失敗しました');
      }
    } catch (err) {
      console.error('お気に入りの保存エラー:', err);
      setSheetData((prev) => {
        if (!prev) return prev;
        const reverted = { ...prev, _favorites: prevFavorites };
        try {
          localStorage.setItem('monstData', JSON.stringify(reverted));
        } catch (e) {}
        return reverted;
      });
      alert('お気に入りの保存に失敗しました。時間をおいて再度お試しください。');
    }
  };

  useEffect(() => {
    if (!authToken) {
      setIsFirstLoading(false);
      return;
    }

    const savedData = localStorage.getItem('monstData');
    const savedTime = localStorage.getItem('monstLastSync');

    if (savedData) {
      try {
        setSheetData(JSON.parse(savedData));
        setLastSyncTime(savedTime || '不明');
        setIsFirstLoading(false);
      } catch (e) {}
    }

    fetchLatestData(false, authToken);
  }, []);

  // 毎時00分に自動同期（スリープ復帰・タブ復帰時に00分をまたいでいれば即同期）
  useEffect(() => {
    if (!authToken) return;

    let exactTimerId = null;

    const checkAndAutoSync = () => {
      if (document.hidden) return;
      if (isSyncingRef.current) return;
      if (Date.now() < nextAutoSyncRetryRef.current) return;

      if (
        lastSyncTimestampRef.current > 0 &&
        getHourStartMs(Date.now()) > getHourStartMs(lastSyncTimestampRef.current)
      ) {
        if (fetchLatestDataRef.current) {
          fetchLatestDataRef.current(false);
        }
      }
    };

    const scheduleNextHour = () => {
      const now = Date.now();
      const nextHourMs = getHourStartMs(now) + 60 * 60 * 1000;
      const delayMs = Math.max(1000, nextHourMs - now + 1000);
      exactTimerId = window.setTimeout(() => {
        checkAndAutoSync();
        scheduleNextHour();
      }, delayMs);
    };

    scheduleNextHour();
    const fallbackTimerId = window.setInterval(checkAndAutoSync, 30 * 1000);
    window.addEventListener('visibilitychange', checkAndAutoSync);
    window.addEventListener('focus', checkAndAutoSync);

    return () => {
      if (exactTimerId) window.clearTimeout(exactTimerId);
      window.clearInterval(fallbackTimerId);
      window.removeEventListener('visibilitychange', checkAndAutoSync);
      window.removeEventListener('focus', checkAndAutoSync);
    };
  }, [authToken]);

  // ブラウザ／スマホの「戻る・進む」とタブ状態を同期
  useEffect(() => {
    const initialTab = getTabIdFromHash();
    const existingState = window.history.state;

    if (
      existingState &&
      typeof existingState.idx === 'number' &&
      typeof existingState.tabId === 'string' &&
      isValidTabId(existingState.tabId)
    ) {
      setActiveTab(existingState.tabId);
      setHistoryState({
        idx: existingState.idx,
        prevTab: existingState.prevTab || null,
      });
    } else {
      const initState = { tabId: initialTab, idx: 0, prevTab: null };
      try {
        window.history.replaceState(initState, '', buildTabUrl(initialTab));
      } catch (e) {}
      setHistoryState({ idx: 0, prevTab: null });
    }

    const handlePopState = (event) => {
      const st = event.state;
      const nextTab =
        st && typeof st.tabId === 'string' && isValidTabId(st.tabId)
          ? st.tabId
          : getTabIdFromHash();
      const nextIdx = st && typeof st.idx === 'number' ? st.idx : 0;
      const nextPrev =
        st && typeof st.prevTab === 'string' ? st.prevTab : null;

      setActiveTab(nextTab);
      setHistoryState({ idx: nextIdx, prevTab: nextPrev });
      setTabSearchPayload(null);
      setIsMenuOpen(false);
      setIsGlobalSearchOpen(false);
      setSelectedHomeEvent(null);
      setSelectedHomeAdventQuest(null);
      setSelectedGlobalChar(null);
      setSelectedGlobalCollection(null);
      window.scrollTo({ top: 0, behavior: 'auto' });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // タブに応じてページタイトル（ブラウザタブ名＆戻る長押し履歴）を更新
  useEffect(() => {
    if (!authToken) {
      document.title = '🔒 ロック中 | モンスト管理ボード';
      return;
    }
    const nav = getTabNavInfo(activeTab);
    document.title =
      activeTab === 'ホーム'
        ? 'モンスト管理ボード'
        : `${nav.icon} ${nav.label} | モンスト管理ボード`;
  }, [activeTab, authToken]);

  // Ctrl+K（Macは⌘+K）で全ページ検索モーダルを開閉（認証後のみ有効）
  useEffect(() => {
    if (!authToken || !sheetData) return;
    const handleGlobalShortcut = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsMenuOpen(false);
        setIsGlobalSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, [authToken, sheetData]);

  // ESCキーで共通イベント詳細モーダルを閉じる
  useEffect(() => {
    if (!selectedHomeEvent) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedHomeEvent(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedHomeEvent]);

  // ページ切り替え時に履歴を積み、メニューとモーダルを閉じて一番上へスクロール
  const handleSelectTab = (tabId, options = {}) => {
    const { keepSearch = false } = options;

    setIsMenuOpen(false);
    setIsGlobalSearchOpen(false);
    setSelectedHomeEvent(null);
    setSelectedHomeAdventQuest(null);
    setSelectedGlobalChar(null);
    setSelectedGlobalCollection(null);

    if (!keepSearch) {
      setTabSearchPayload(null);
    }

    if (tabId === activeTab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const nextIdx = historyState.idx + 1;
    const nextState = { tabId, idx: nextIdx, prevTab: activeTab };
    try {
      window.history.pushState(nextState, '', buildTabUrl(tabId));
    } catch (e) {
      window.location.hash = TAB_TO_SLUG[tabId] || '';
    }

    setActiveTab(tabId);
    setHistoryState({ idx: nextIdx, prevTab: activeTab });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // 全ページ検索から各タブへ検索語を引き継いでジャンプ
  const handleJumpFromGlobalSearch = (tabId, queryText) => {
    setTabSearchPayload({
      tabId,
      query: queryText || '',
      nonce: Date.now(),
    });
    handleSelectTab(tabId, { keepSearch: true });
  };

  // ホームのお気に入り枠から「★のみ絞り込み」状態でタブへジャンプ
  const handleJumpToFavoritesTab = (tabId) => {
    setTabSearchPayload({
      tabId,
      query: '',
      favOnly: true,
      nonce: Date.now(),
    });
    handleSelectTab(tabId, { keepSearch: true });
  };

  // ヘッダーの「← 戻る」ボタン
  const handleGoBack = () => {
    if (historyState.idx <= 0) return;
    window.history.back();
  };

  // 日付整形ヘルパー
  const formatDate = (val) => {
    if (val === null || val === undefined || val === '') return '';
    const str = val.toString().trim();
    if (str === '無期限') return '無期限';
    if (str.includes('T') || /^\d{4}-\d{2}-\d{2}/.test(str)) {
      const d = new Date(str);
      if (!isNaN(d.getTime())) {
        return `${d.getMonth() + 1}/${d.getDate()}`;
      }
    }
    return str;
  };

  // ホーム画面・全ページ検索から開いているイベント詳細モーダルに最新の手動完了状態を反映
  const activeHomeEvent = useMemo(() => {
    if (!selectedHomeEvent) return null;
    const manualDoneSet = new Set(
      sheetData && Array.isArray(sheetData._manualDoneEvents)
        ? sheetData._manualDoneEvents
        : []
    );
    const isManualDone = manualDoneSet.has(selectedHomeEvent.doneKey);
    const isDone = selectedHomeEvent.isTodoDone || isManualDone;

    return {
      ...selectedHomeEvent,
      isManualDone,
      todoState: isDone
        ? 'done'
        : selectedHomeEvent.linkedTodos && selectedHomeEvent.linkedTodos.length > 0
        ? 'active'
        : selectedHomeEvent.todoChecked
        ? 'pending'
        : 'none',
      todoStatusLabel: selectedHomeEvent.isTodoDone
        ? '完了'
        : isManualDone
        ? '完了済'
        : selectedHomeEvent.linkedTodos && selectedHomeEvent.linkedTodos.length > 0
        ? selectedHomeEvent.linkedTodos.some((t) => t.status === '対応中')
          ? '対応中'
          : 'ToDo'
        : selectedHomeEvent.todoChecked
        ? 'ToDo'
        : '',
    };
  }, [selectedHomeEvent, sheetData]);

  const handleToggleHomeEventDone = async () => {
    if (!activeHomeEvent || isSavingHomeManualDone) return;
    const nextDone = !activeHomeEvent.isManualDone;
    setIsSavingHomeManualDone(true);
    try {
      await handleToggleManualDone(
        activeHomeEvent.doneKey,
        nextDone,
        activeHomeEvent.end ? activeHomeEvent.end.getTime() : null
      );
    } finally {
      setIsSavingHomeManualDone(false);
    }
  };

  // キャラ・編成・降臨集めシートのパース結果
  const allCharacters = useMemo(
    () => (sheetData ? parseCharacterRows(sheetData['キャラ']).characters : []),
    [sheetData]
  );

  const parsedFormations = useMemo(
    () => (sheetData ? parseFormationQuests(sheetData['編成']) : []),
    [sheetData]
  );

  const adventCollectionIndex = useMemo(
    () => parseAdventCollectionSheet(sheetData ? sheetData['降臨集め'] : null),
    [sheetData]
  );

  // ホーム画面用：お気に入り（★）ピン留め一覧を実体データへ解決
  const pinnedFavorites = useMemo(() => {
    const charMap = new Map();
    allCharacters.forEach((c) => {
      const k = buildCharFavKey(c.no, c.name);
      if (k && !charMap.has(k)) charMap.set(k, c);
    });

    const pinnedChars = favoriteData.chars
      .map((key) => charMap.get(key))
      .filter(Boolean);

    const pinnedQuests = favoriteData.quests
      .map((qName) => {
        const matchedFormations = parsedFormations.filter(
          (f) => f.questName === qName
        );
        const visibleFormations = matchedFormations.filter((f) => f.isVisible);
        const primary = visibleFormations[0] || matchedFormations[0] || null;
        const colInfo = findAdventCollectionInfo(
          qName,
          primary ? primary.category : '',
          adventCollectionIndex
        );
        const attr =
          (primary && primary.attr) ||
          (colInfo && colInfo.attr) ||
          (primary ? detectFallbackAttr(primary.questName, primary.slots || []) : '');

        return {
          questName: qName,
          category:
            (primary && primary.category) ||
            (colInfo && colInfo.difficulty) ||
            'クエスト',
          attr: attr === 'default' ? '' : attr,
          primaryQuest: primary,
          formations: matchedFormations,
        };
      })
      .filter(Boolean);

    return { chars: pinnedChars, quests: pinnedQuests };
  }, [allCharacters, parsedFormations, adventCollectionIndex, favoriteData]);

  // ホーム画面のページ一覧バッジ用：運極達成枠数サマリー
  const collectionSummary = useMemo(() => {
    const rows = parseAdventCollectionRows(
      sheetData ? sheetData['降臨集め'] : null
    );
    if (rows.length === 0) return { totalFrames: 0, unkyokuFrames: 0 };
    let totalFrames = 0;
    let unkyokuFrames = 0;
    rows.forEach((r) => {
      totalFrames += r.maxCount;
      unkyokuFrames += r.unkyokuCount;
    });
    return { totalFrames, unkyokuFrames };
  }, [sheetData]);

  // ホーム画面用の「今日の絶級降臨（12:00〜翌11:59）」抽出（「降臨履歴」＋「降臨集め」連携）
  const todayAdventData = useMemo(() => {
    const historyRows = sheetData ? sheetData['降臨履歴'] : null;
    const days = parseAdventHistorySheet(historyRows);
    const { day, isLive } = getCurrentAdventDay(days);
    if (!day) {
      return {
        day: null,
        isLive: false,
        quests: [],
      };
    }

    const quests = (day.quests || []).map((q) => {
      const colInfo = findAdventCollectionInfo(
        q.name,
        q.difficulty,
        adventCollectionIndex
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
        formations: findMatchingFormations(q.name, parsedFormations, q.difficulty),
      };
    });

    return {
      day,
      isLive,
      quests,
    };
  }, [sheetData, parsedFormations, adventCollectionIndex]);

  // 編成タブ・全ページ検索・ホームピン留めのタップ時に詳細モーダルを開く
  const handleOpenFormationQuest = (quest, relatedFormations) => {
    const excludedCats = [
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
    const isNonAdvent =
      excludedCats.some((kw) => String(quest.category || '').includes(kw)) ||
      String(quest.questName || '').includes('星墓');

    const colInfo = isNonAdvent
      ? null
      : findAdventCollectionInfo(
          quest.questName,
          quest.category,
          adventCollectionIndex
        );

    let dayLabel = '';
    if (!isNonAdvent) {
      const historyDays = parseAdventHistorySheet(
        sheetData ? sheetData['降臨履歴'] : null
      );
      const matchedDays = historyDays.filter((d) =>
        (d.quests || []).some((q) => q.name === quest.questName)
      );
      if (matchedDays.length > 0) {
        const nowMs = Date.now();
        const picked =
          matchedDays.find((d) => d.startMs <= nowMs && nowMs <= d.endMs) ||
          matchedDays.find((d) => d.endMs >= nowMs) ||
          matchedDays[matchedDays.length - 1];
        if (picked) dayLabel = picked.label;
      }
    }

    const fallbackAttr = detectFallbackAttr(quest.questName, quest.slots || []);
    const resolvedAttr =
      (colInfo && colInfo.attr) ||
      quest.attr ||
      (fallbackAttr !== 'default' ? fallbackAttr : '');

    setSelectedHomeAdventQuest({
      name: quest.questName,
      difficulty: quest.category,
      dayLabel,
      slots: colInfo ? colInfo.slots : [],
      unkyokuCount: colInfo ? colInfo.unkyokuCount : 0,
      maxCount: colInfo ? colInfo.maxCount : 0,
      inProgressSlots: colInfo ? colInfo.inProgressSlots : [],
      luckTier: colInfo ? colInfo.luckTier : 'none',
      attr: resolvedAttr,
      formations: relatedFormations,
    });
  };

  // ホーム画面用のサマリー＆統合タイムライン（ToDo＋イベント）抽出
  const dashboardStats = useMemo(() => {
    if (!sheetData) return null;

    const manualDoneSet = new Set(
      Array.isArray(sheetData._manualDoneEvents)
        ? sheetData._manualDoneEvents
        : []
    );

    // 1. ToDoデータの集計（イベント連携詳細表示用のMapも同時生成）
    const todoRaw = sheetData['ToDo'] || [];
    let remainingCount = 0;
    let urgentCount = 0;
    let completedCount = 0;
    const activeTasks = [];
    const todoByNo = new Map();

    for (let i = 2; i < todoRaw.length; i++) {
      const row = todoRaw[i];
      if (!row) continue;
      const taskName = row[8] ? row[8].toString().trim() : '';
      if (!taskName) continue;

      const noStr =
        row[0] !== null && row[0] !== undefined ? row[0].toString().trim() : '';
      const status = row[9] ? row[9].toString().trim() : '未着手';
      const doneDate = row[3];
      const isDone =
        status === '完了' ||
        (doneDate !== '' && doneDate !== null && doneDate !== undefined);

      if (noStr) {
        todoByNo.set(noStr, {
          id: `todo-${i}`,
          no: noStr,
          title: taskName,
          status,
          isDone,
        });
      }

      const rawDays = row[4];
      const dueDate = formatDate(row[2]);
      const target =
        row[6] !== null && row[6] !== undefined ? row[6].toString().trim() : '';
      const category = row[7] ? row[7].toString().trim() : '';
      const priority = row[5] ? row[5].toString().trim() : '';

      let remainingDays = null;
      if (
        rawDays !== null &&
        rawDays !== undefined &&
        rawDays !== '' &&
        !isNaN(Number(rawDays))
      ) {
        remainingDays = Number(rawDays);
      }

      if (status === '完了') {
        completedCount++;
      } else {
        remainingCount++;
        const isWithin7Days = remainingDays !== null && remainingDays <= 7;
        if (isWithin7Days) {
          urgentCount++;
        }
        activeTasks.push({
          itemType: 'todo',
          id: `todo-${row[0] || i}-${i}`,
          no: Number(row[0]) || i,
          title: taskName,
          category,
          target,
          priority,
          remainingDays,
          isWithin7Days,
          datePrefix: '期限',
          dateLabel: dueDate,
          sortTimeInDay: 24 * 60,
        });
      }
    }

    // 2. イベント予定シートの集計（開催中＆未完了・手動完了以外のイベントを抽出）
    const eventRaw = sheetData['イベント予定'] || [];
    const activeEvents = [];
    let endingSoonEventCount = 0;

    if (eventRaw.length >= 2) {
      const headers = (eventRaw[0] || []).map((h) =>
        h !== null && h !== undefined ? h.toString().trim() : ''
      );

      const findCol = (keywords, fallback) => {
        const idx = headers.findIndex((h) => keywords.some((kw) => h.includes(kw)));
        return idx !== -1 ? idx : fallback;
      };

      const colTitle = findCol(['イベント名', 'タイトル', '名称'], 1);
      const colCategory = findCol(['カテゴリ', '種別'], 0);
      const colStart = findCol(['開始'], 2);
      const colEnd = findCol(['終了'], 3);
      const colUrl = findCol(['情報元URL', 'URL'], 4);
      const colGroupName = findCol(['親グループ'], 6);
      const colAttrColor = findCol(['属性カラー'], 7);
      const colTodoCheck = findCol(['ToDo化'], -1);
      const colTodoNo = findCol(['連携ToDo', 'ToDo No', 'ToDo連携'], -1);

      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      for (let i = 1; i < eventRaw.length; i++) {
        const row = eventRaw[i];
        if (!row) continue;

        const title = row[colTitle] ? row[colTitle].toString().trim() : '';
        if (!title) continue;

        const startParsed = parseEventDateTime(row[colStart], false);
        const endParsed = parseEventDateTime(row[colEnd], true);
        if (!endParsed) continue;

        if (endParsed.date.getTime() < now.getTime()) continue;

        const startDate = startParsed ? startParsed.date : null;
        const isStarted = !startDate || startDate.getTime() <= now.getTime();
        if (!isStarted) continue;

        const doneKey = buildEventDoneKey(false, title, startDate, endParsed.date);
        if (manualDoneSet.has(doneKey)) continue;

        const rawCheck = colTodoCheck !== -1 ? row[colTodoCheck] : false;
        const todoChecked =
          rawCheck === true ||
          String(rawCheck || '').trim().toUpperCase() === 'TRUE';

        let linkedTodos = [];
        let isLinkedTodo = false;
        let isAllLinkedDone = false;
        if (colTodoNo !== -1 && row[colTodoNo] !== null && row[colTodoNo] !== undefined) {
          const linkedStr = row[colTodoNo].toString().trim();
          if (linkedStr) {
            const linkedNos = linkedStr
              .split(/[,、\s/]+/)
              .map((s) => s.replace(/^No\.?/i, '').trim())
              .filter(Boolean);
            if (linkedNos.length > 0) {
              isLinkedTodo = true;
              linkedTodos = linkedNos
                .map((n) => todoByNo.get(n))
                .filter(Boolean);
              if (
                linkedTodos.length > 0 &&
                linkedTodos.every((t) => t.isDone)
              ) {
                isAllLinkedDone = true;
              }
            }
          }
        }
        if (isAllLinkedDone) continue;

        const endDayOnly = new Date(
          endParsed.date.getFullYear(),
          endParsed.date.getMonth(),
          endParsed.date.getDate()
        );
        const remainingDays = Math.round(
          (endDayOnly.getTime() - todayStart.getTime()) / 86400000
        );
        const isWithin7Days = remainingDays >= 0 && remainingDays <= 7;

        if (isWithin7Days) {
          endingSoonEventCount++;
        }

        const category =
          colCategory !== -1 && row[colCategory]
            ? row[colCategory].toString().trim()
            : 'その他';
        const url =
          colUrl !== -1 && row[colUrl] ? row[colUrl].toString().trim() : '';
        const groupName =
          colGroupName !== -1 && row[colGroupName]
            ? row[colGroupName].toString().trim()
            : '';
        const attrColor =
          colAttrColor !== -1 && row[colAttrColor]
            ? row[colAttrColor].toString().trim()
            : '';

        activeEvents.push({
          itemType: 'event',
          id: `ev-${i}-${title}`,
          no: i,
          title,
          category,
          isLinkedTodo,
          remainingDays,
          isWithin7Days,
          datePrefix: '終了',
          dateLabel: formatEventEndLabel(endParsed.date, endParsed.hasTime),
          sortTimeInDay: endParsed.date.getHours() * 60 + endParsed.date.getMinutes(),
          eventDetail: {
            id: `home-ev-${i}`,
            doneKey,
            category,
            title,
            start: startDate,
            end: endParsed.date,
            url,
            groupName,
            attrColor,
            sourceLabel: '公式発表',
            isPeriodic: false,
            todoChecked,
            linkedTodos,
            isTodoDone: false,
            isManualDone: false,
          },
        });
      }
    }

    // 3. ToDo と イベントを統合し、残り日数が短い順にソート
    const combinedAll = [...activeTasks, ...activeEvents].sort((a, b) => {
      const aDays = a.remainingDays !== null ? a.remainingDays : 999999;
      const bDays = b.remainingDays !== null ? b.remainingDays : 999999;
      if (aDays !== bDays) return aDays - bDays;
      if (a.sortTimeInDay !== b.sortTimeInDay) {
        return a.sortTimeInDay - b.sortTimeInDay;
      }
      if (a.itemType !== b.itemType) {
        return a.itemType === 'event' ? -1 : 1;
      }
      return a.no - b.no;
    });

    const within7Items = combinedAll.filter((item) => item.isWithin7Days);
    const upcomingFeed =
      within7Items.length >= 10 ? within7Items : combinedAll.slice(0, 10);

    // 4. キャラ登録数
    const charRaw = sheetData['キャラ'] || [];
    let charCount = 0;
    for (let i = 1; i < charRaw.length; i++) {
      if (
        charRaw[i] &&
        charRaw[i][2] &&
        charRaw[i][2].toString().trim() !== ''
      ) {
        charCount++;
      }
    }

    return {
      remainingCount,
      urgentCount,
      completedCount,
      endingSoonEventCount,
      activeEventCount: activeEvents.length,
      upcomingFeed,
      within7TotalCount: within7Items.length,
      charCount,
    };
  }, [sheetData]);

  // ホーム画面用の「今日やること（日別記録シートの今日分）」抽出
  const todayDailyData = useMemo(() => {
    const today = getTodayDateInfo();
    const isMonstDay = isMonstDayDate(today.year, today.month, today.day);
    const dailyRaw = sheetData ? sheetData['日別記録'] : null;

    if (!dailyRaw || dailyRaw.length === 0) {
      return { today, isMonstDay, entries: [] };
    }

    const headerRow = dailyRaw[0] || [];
    const defaultShorts = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];
    const colorClasses = [
      'daily-g1',
      'daily-g2',
      'daily-g3',
      'daily-g4',
      'daily-g5',
    ];

    const headers = defaultShorts.map((short, idx) => ({
      index: idx,
      full: headerRow[idx + 1] ? headerRow[idx + 1].toString().trim() : short,
      colorClass: colorClasses[idx],
    }));

    for (let i = 1; i < dailyRaw.length; i++) {
      const row = dailyRaw[i];
      if (!row) continue;
      const parsed = parseDailyDate(row[0], today.year);
      if (parsed && parsed.key === today.key) {
        const entries = headers.map((h) => ({
          ...h,
          text:
            row[h.index + 1] !== null && row[h.index + 1] !== undefined
              ? row[h.index + 1].toString().trim()
              : '',
        }));
        return { today, isMonstDay, entries };
      }
    }

    return { today, isMonstDay, entries: [] };
  }, [sheetData]);

  // 未認証時は合言葉ロック画面のみ表示
  if (!authToken) {
    return (
      <div className="auth-lock-screen">
        <div className="auth-lock-card">
          <div className="auth-lock-icon">🔒</div>
          <h1 className="auth-lock-title">モンスト管理ボード</h1>
          <p className="auth-lock-desc">
            閲覧するには合言葉を入力してください。
            <br />
            一度解除すると、この端末では次回から自動で開きます。
          </p>

          <form className="auth-lock-form" onSubmit={handleUnlockSubmit}>
            <div className="auth-input-wrap">
              <input
                type={showTokenText ? 'text' : 'password'}
                className="auth-input"
                placeholder="合言葉を入力..."
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                autoComplete="current-password"
                autoFocus
                disabled={isCheckingAuth}
              />
              <button
                type="button"
                className="auth-toggle-vis-btn"
                onClick={() => setShowTokenText((prev) => !prev)}
                aria-label={showTokenText ? '合言葉を隠す' : '合言葉を表示'}
                title={showTokenText ? '隠す' : '表示する'}
              >
                {showTokenText ? '🙈' : '👁️'}
              </button>
            </div>

            {authError && <div className="auth-error-msg">⚠️ {authError}</div>}

            <button
              type="submit"
              className="auth-submit-btn"
              disabled={isCheckingAuth}
            >
              {isCheckingAuth ? '🔄 確認・データ読込中...' : '🔓 解除して開く'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (isFirstLoading) {
    return (
      <div className="loading-container">
        <div className="spinner"></div>
        <div className="loading-text">初回データを読み込み中...</div>
        <div style={{ color: '#666', marginTop: '10px', fontSize: '0.85rem' }}>
          ※初回のみ少し時間がかかります
        </div>
      </div>
    );
  }

  if (!sheetData) {
    return (
      <div className="loading-container">
        <div className="error-text">データの取得に失敗しました。</div>
        {authError && (
          <div style={{ color: '#ff8a80', marginTop: '8px', fontSize: '0.88rem' }}>
            {authError}
          </div>
        )}
        <div className="auth-retry-actions">
          <button
            type="button"
            className="auth-retry-btn"
            onClick={() => fetchLatestData(true, authToken)}
          >
            ↻ 再読み込み
          </button>
          <button
            type="button"
            className="auth-retry-btn is-secondary"
            onClick={() => clearAuthAndLock('')}
          >
            🔒 合言葉を入れ直す
          </button>
        </div>
      </div>
    );
  }

  // ホーム画面（メインメニュー）の描画
  const renderHomeDashboard = () => {
    const sheetButtons = NAV_ITEMS.filter((item) => item.id !== 'ホーム');
    const hasTodayTasks = todayDailyData.entries.some((e) => e.text !== '');
    const hasPinnedFavorites =
      pinnedFavorites.chars.length > 0 || pinnedFavorites.quests.length > 0;

    return (
      <div className="home-wrapper">
        {/* 1. メインタイトル＆バージョン＆バージョン更新日 */}
        <div className="home-hero">
          <h2 className="home-title">モンスト管理ボード</h2>
          <div className="home-meta-row">
            <span
              className={`home-version-badge ${IS_V2_RELEASE ? 'ver-v2' : ''}`}
              onClick={() => handleSelectTab('変更履歴')}
              style={{ cursor: 'pointer' }}
              title="変更履歴を見る"
            >
              {LATEST_RELEASE.version}
            </span>
            <span className="home-sync-info">
              最終更新: {LATEST_RELEASE.date}
            </span>
          </div>
        </div>

        {/* 2. クイックステータスサマリー4枚 */}
        {dashboardStats && (
          <div className="home-stats-grid">
            <div className="home-stat-box" onClick={() => handleSelectTab('ToDo')}>
              <span className="home-stat-label">🔥 残タスク</span>
              <span className="home-stat-num">
                {dashboardStats.remainingCount} <small>件</small>
              </span>
            </div>
            <div
              className="home-stat-box urgent"
              onClick={() => handleSelectTab('ToDo')}
            >
              <span className="home-stat-label">⏰ 7日以内の期限</span>
              <span className="home-stat-num">
                {dashboardStats.urgentCount} <small>件</small>
              </span>
            </div>
            <div
              className="home-stat-box event-urgent"
              onClick={() => handleSelectTab('イベント予定')}
            >
              <span className="home-stat-label">🗓️ 7日以内のイベント</span>
              <span className="home-stat-num">
                {dashboardStats.endingSoonEventCount} <small>件</small>
              </span>
            </div>
            <div className="home-stat-box" onClick={() => handleSelectTab('キャラ')}>
              <span className="home-stat-label">👾 登録キャラ数</span>
              <span className="home-stat-num">
                {dashboardStats.charCount} <small>体</small>
              </span>
            </div>
          </div>
        )}

        {/* 2.5. お気に入り（ピン留め）ショートカット */}
        {hasPinnedFavorites && (
          <div className="home-section">
            <div className="home-section-header">
              <h3 className="home-section-title">⭐ お気に入り（ピン留め）</h3>
              <div className="home-more-links-group">
                {pinnedFavorites.chars.length > 0 && (
                  <button
                    type="button"
                    className="home-more-link"
                    onClick={() => handleJumpToFavoritesTab('実')}
                  >
                    🍎 ★の厳選を見る →
                  </button>
                )}
                {pinnedFavorites.chars.length > 0 &&
                  pinnedFavorites.quests.length > 0 && (
                    <span className="home-more-sep">/</span>
                  )}
                {pinnedFavorites.quests.length > 0 && (
                  <button
                    type="button"
                    className="home-more-link"
                    onClick={() => handleJumpToFavoritesTab('編成')}
                  >
                    ⚔️ ★の編成を見る →
                  </button>
                )}
              </div>
            </div>

            <div className="home-fav-card">
              {pinnedFavorites.chars.length > 0 && (
                <div className="home-fav-group">
                  <span className="home-fav-group-label">👾 キャラ</span>
                  <div className="home-fav-chips">
                    {pinnedFavorites.chars.map((char) => (
                      <button
                        key={buildCharFavKey(char.no, char.name)}
                        type="button"
                        className="home-fav-chip"
                        onClick={() => setSelectedGlobalChar(char)}
                        title="タップして性能・厳選・編成を表示"
                      >
                        {char.attr && (
                          <span
                            className={`advent-attr-dot attr-dot-${char.attr}`}
                          />
                        )}
                        <span className="home-fav-chip-name">{char.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {pinnedFavorites.quests.length > 0 && (
                <div className="home-fav-group">
                  <span className="home-fav-group-label">⚔️ クエスト</span>
                  <div className="home-fav-chips">
                    {pinnedFavorites.quests.map((q) => (
                      <button
                        key={q.questName}
                        type="button"
                        className="home-fav-chip is-quest"
                        onClick={() =>
                          handleOpenFormationQuest(
                            q.primaryQuest || {
                              questName: q.questName,
                              category: q.category,
                              attr: q.attr,
                              slots: [],
                            },
                            q.formations
                          )
                        }
                        title="タップして編成・詳細を表示"
                      >
                        {q.attr && (
                          <span
                            className={`advent-attr-dot attr-dot-${q.attr}`}
                          />
                        )}
                        <span className="home-fav-chip-cat">{q.category}</span>
                        <span className="home-fav-chip-name">
                          {q.questName}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. コックピット2カラムエリア */}
        <div className="home-cockpit-grid">
          {/* 左カラム：今日やること ＋ 今日の絶級降臨 ＋ ページ一覧 */}
          <div className="home-col-left">
            <div className="home-section">
              <div className="home-section-header">
                <div className="home-today-title-group">
                  <h3 className="home-section-title">
                    📅 今日やること（{todayDailyData.today.label}）
                  </h3>
                  {todayDailyData.isMonstDay && (
                    <span className="daily-monst-badge">🎉 モンストの日</span>
                  )}
                </div>
                <button
                  className="home-more-link"
                  onClick={() => handleSelectTab('日別記録')}
                >
                  日別記録を開く →
                </button>
              </div>

              <div
                className="home-today-card"
                onClick={() => handleSelectTab('日別記録')}
              >
                {hasTodayTasks ? (
                  <div className="daily-group-rows">
                    {todayDailyData.entries.map((entry) => (
                      <div
                        key={entry.index}
                        className={`daily-group-row ${entry.colorClass}`}
                      >
                        <span className="daily-group-pill">{entry.full}</span>
                        <span
                          className={`daily-group-text ${
                            !entry.text ? 'empty-text' : ''
                          }`}
                        >
                          {entry.text || '（記載なし）'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="home-today-empty">
                    今日の予定は未入力です（タップして日別記録を見る）
                  </div>
                )}
              </div>
            </div>

            {/* 今日の絶級降臨（12:00〜翌11:59）コンパクトカード */}
            <div className="home-section">
              <div className="home-section-header">
                <div className="home-today-title-group">
                  <h3 className="home-section-title">
                    ⚔️ 今日の絶級降臨（12:00〜翌11:59）
                  </h3>
                  {todayAdventData.isLive && (
                    <span className="advent-status-pill is-live">🔥 開催中</span>
                  )}
                </div>
                <button
                  className="home-more-link"
                  onClick={() => handleSelectTab('降臨')}
                >
                  予定・履歴を見る →
                </button>
              </div>

              <div
                className="home-advent-card"
                onClick={() => handleSelectTab('降臨')}
              >
                {todayAdventData.day && todayAdventData.quests.length > 0 ? (
                  <>
                    <div className="home-advent-period">
                      <span>{todayAdventData.day.label}</span>
                      <span className="home-advent-tap-hint">タップで一覧・履歴 →</span>
                    </div>
                    <div className="home-advent-list">
                      {todayAdventData.quests.map((q) => {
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

                        return (
                          <div
                            key={`${q.name}-${q.difficulty}`}
                            className={`home-advent-row ${getDifficultyClass(
                              q.difficulty
                            )} ${tierClass}`}
                          >
                            <div className="home-advent-left">
                              <span
                                className={`advent-diff-badge ${getDifficultyClass(
                                  q.difficulty
                                )}`}
                              >
                                {q.difficulty}
                              </span>
                              {q.attr && (
                                <span
                                  className={`advent-attr-dot attr-dot-${q.attr}`}
                                  title={`${q.attr}属性`}
                                />
                              )}
                              <span className="home-advent-name">{q.name}</span>
                              {luckBadge && (
                                <span
                                  className={`advent-unkyoku-badge compact tier-${q.luckTier}`}
                                  title={luckTitle}
                                >
                                  {luckBadge}
                                </span>
                              )}
                            </div>

                            <div className="home-advent-actions">
                              {q.formations.length > 0 && (
                                <button
                                  type="button"
                                  className="advent-formation-btn compact"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedHomeAdventQuest({
                                      ...q,
                                      dayLabel: todayAdventData.day.label,
                                    });
                                  }}
                                >
                                  📋 編成
                                </button>
                              )}
                              <a
                                href={buildGameWithQuestSearchUrl(q.name, q.difficulty)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="home-advent-guide-link"
                                onClick={(e) => e.stopPropagation()}
                                title="クエストを検索（GameWith / モンスト攻略）"
                              >
                                攻略 ↗
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="home-today-empty">
                    「降臨履歴」シートが未取得です（GASで取得後に再同期してください）
                  </div>
                )}
              </div>
            </div>

            <div className="home-section">
              <h3 className="home-section-title">📂 ページ一覧</h3>
              <div className="home-nav-list">
                {sheetButtons.map((item) => (
                  <button
                    key={item.id}
                    className="home-nav-card"
                    onClick={() => handleSelectTab(item.id)}
                  >
                    <div className="home-nav-left">
                      <span className="home-nav-icon">{item.icon}</span>
                      <div className="home-nav-text">
                        <span className="home-nav-name">{item.label}</span>
                        <span className="home-nav-desc">{item.desc}</span>
                      </div>
                    </div>
                    <div className="home-nav-right">
                      {item.id === 'ToDo' && dashboardStats && (
                        <span className="home-nav-badge">
                          残 {dashboardStats.remainingCount} 件
                        </span>
                      )}
                      {item.id === 'イベント予定' &&
                        dashboardStats &&
                        (dashboardStats.endingSoonEventCount > 0 ? (
                          <span className="home-nav-badge event-badge">
                            7日以内 {dashboardStats.endingSoonEventCount} 件
                          </span>
                        ) : dashboardStats.activeEventCount > 0 ? (
                          <span className="home-nav-badge event-active-badge">
                            開催中 {dashboardStats.activeEventCount} 件
                          </span>
                        ) : null)}
                      {item.id === '降臨' && todayAdventData.quests.length > 0 && (
                        <span className="home-nav-badge advent-nav-badge">
                          今日 {todayAdventData.quests.length} 件
                        </span>
                      )}
                      {item.id === '降臨運極状況' &&
                        collectionSummary.totalFrames > 0 && (
                          <span className="home-nav-badge collection-nav-badge">
                            🍀 {collectionSummary.unkyokuFrames} /{' '}
                            {collectionSummary.totalFrames} 枠
                          </span>
                        )}
                      <span className="home-nav-arrow">→</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 右カラム：期限が近いToDo・イベント統合ピックアップ */}
          <div className="home-col-right">
            {dashboardStats && dashboardStats.upcomingFeed.length > 0 && (
              <div className="home-section">
                <div className="home-section-header">
                  <h3 className="home-section-title">
                    ⏳ 期限が近いToDo・イベント
                  </h3>
                  <div className="home-more-links-group">
                    <button
                      className="home-more-link"
                      onClick={() => handleSelectTab('ToDo')}
                    >
                      ToDo →
                    </button>
                    <span className="home-more-sep">/</span>
                    <button
                      className="home-more-link"
                      onClick={() => handleSelectTab('イベント予定')}
                    >
                      イベント →
                    </button>
                  </div>
                </div>

                <div className="home-urgent-list">
                  {dashboardStats.upcomingFeed.map((item) => {
                    const isEvent = item.itemType === 'event';
                    const isCritical =
                      item.remainingDays !== null && item.remainingDays <= 2;
                    const isWarning =
                      item.remainingDays !== null &&
                      item.remainingDays > 2 &&
                      item.remainingDays <= 7;

                    const daysBadgeClass =
                      item.remainingDays === null
                        ? 'days-infinite'
                        : isCritical
                        ? 'days-urgent'
                        : isWarning
                        ? 'days-warning'
                        : 'days-normal';

                    const cardBorderClass = isCritical
                      ? 'urgent-border'
                      : isEvent
                      ? 'home-event-card'
                      : 'home-todo-card';

                    return (
                      <div
                        key={item.id}
                        className={`home-urgent-card ${cardBorderClass}`}
                        onClick={() => {
                          if (isEvent && item.eventDetail) {
                            setSelectedHomeEvent(item.eventDetail);
                          } else {
                            handleSelectTab('ToDo');
                          }
                        }}
                      >
                        <div className="home-urgent-main">
                          <span className="home-urgent-title">{item.title}</span>
                          <div className="home-urgent-tags">
                            <span
                              className={`home-kind-badge ${
                                isEvent ? 'kind-event' : 'kind-todo'
                              }`}
                            >
                              {isEvent ? '🗓️ イベント' : '📋 ToDo'}
                            </span>
                            {item.category && (
                              <span className="todo-cat-badge">{item.category}</span>
                            )}
                            {!isEvent && item.target && (
                              <span className="todo-target-badge">
                                対象: {item.target}
                              </span>
                            )}
                            {isEvent && item.isLinkedTodo && (
                              <span className="sch-todo-link-badge is-active">
                                📋 ToDo連携中
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="home-urgent-right">
                          <span className={`todo-days-badge ${daysBadgeClass}`}>
                            {item.remainingDays === null ? (
                              '♾️ 無期限'
                            ) : item.remainingDays < 0 ? (
                              `⚠️ ${Math.abs(item.remainingDays)}日超過`
                            ) : item.remainingDays === 0 ? (
                              isEvent ? '🔥 今日終了！' : '🔥 今日まで！'
                            ) : (
                              <>
                                残り <strong>{item.remainingDays}</strong> 日
                              </>
                            )}
                          </span>
                          {item.dateLabel && (
                            <span className="home-urgent-date">
                              {item.datePrefix}: {item.dateLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const getTabInitialSearch = (tabId) =>
    tabSearchPayload && tabSearchPayload.tabId === tabId
      ? tabSearchPayload
      : null;

  const renderTabContent = () => {
    switch (activeTab) {
      case 'ホーム':
        return renderHomeDashboard();
      case 'ToDo':
        return (
          <TodoTab
            data={sheetData['ToDo']}
            initialSearch={getTabInitialSearch('ToDo')}
          />
        );
      case 'キャラ':
        return (
          <CharacterTab
            data={sheetData['キャラ']}
            wakuData={sheetData['実']}
            formationData={sheetData['編成']}
            favoriteCharSet={favoriteData.charSet}
            onToggleFavorite={handleToggleFavorite}
            initialSearch={getTabInitialSearch('キャラ')}
          />
        );
      case '実':
        return (
          <WakuwakuTab
            wakuData={sheetData['実']}
            favoriteCharSet={favoriteData.charSet}
            onToggleFavorite={handleToggleFavorite}
            initialSearch={getTabInitialSearch('実')}
          />
        );
      case '編成':
        return (
          <FormationTab
            data={sheetData['編成']}
            onSelectQuest={handleOpenFormationQuest}
            favoriteQuestSet={favoriteData.questSet}
            onToggleFavorite={handleToggleFavorite}
            initialSearch={getTabInitialSearch('編成')}
          />
        );
      case 'オーブ':
        return (
          <OrbTab
            data={sheetData['オーブ推移'] || sheetData['オーブ']}
            initialSearch={getTabInitialSearch('オーブ')}
          />
        );
      case '日別記録':
        return (
          <DailyLogTab
            data={sheetData['日別記録']}
            initialSearch={getTabInitialSearch('日別記録')}
          />
        );
      case 'イベント予定':
        return (
          <ScheduleTab
            allData={sheetData}
            onToggleManualDone={handleToggleManualDone}
            initialSearch={getTabInitialSearch('イベント予定')}
          />
        );
      case '降臨':
        return (
          <AdventTab
            historyData={sheetData['降臨履歴']}
            collectionData={sheetData['降臨集め']}
            updatedAt={sheetData['_adventUpdatedAt']}
            formationData={sheetData['編成']}
            characterData={sheetData['キャラ']}
            favoriteQuestSet={favoriteData.questSet}
            onToggleFavorite={handleToggleFavorite}
            onJumpToFormation={() => handleSelectTab('編成')}
            initialSearch={getTabInitialSearch('降臨')}
          />
        );
      case '降臨運極状況':
        return (
          <AdventCollectionTab
            data={sheetData['降臨集め']}
            formationData={sheetData['編成']}
            characterData={sheetData['キャラ']}
            favoriteQuestSet={favoriteData.questSet}
            onToggleFavorite={handleToggleFavorite}
            onJumpToFormation={() => handleSelectTab('編成')}
            initialSearch={getTabInitialSearch('降臨運極状況')}
          />
        );
      case '変更履歴':
        return <ChangelogTab />;
      default:
        return renderHomeDashboard();
    }
  };

  const currentNav = getTabNavInfo(activeTab);
  const canGoBack = historyState.idx > 0;
  const prevTabLabel = getTabDisplayLabel(historyState.prevTab);
  const hasGlobalSubModalOpen = Boolean(
    selectedGlobalChar ||
      selectedGlobalCollection ||
      selectedHomeAdventQuest ||
      selectedHomeEvent
  );

  return (
    <div className="app-container">
      {/* 上部固定ヘッダー */}
      <header className="app-header sticky-header">
        <div className="header-top">
          <div className="header-left">
            <button
              className="hamburger-btn"
              onClick={() => setIsMenuOpen(true)}
              aria-label="メニューを開く"
            >
              ☰
            </button>
            {canGoBack && (
              <button
                type="button"
                className="header-back-btn"
                onClick={handleGoBack}
                title={prevTabLabel ? `${prevTabLabel}へ戻る` : '前の画面へ戻る'}
                aria-label={prevTabLabel ? `${prevTabLabel}へ戻る` : '前の画面へ戻る'}
              >
                <span className="header-back-arrow">←</span>
                {prevTabLabel && (
                  <span className="header-back-label">{prevTabLabel}</span>
                )}
              </button>
            )}
            <h1
              className="app-logo-title"
              onClick={() => handleSelectTab('ホーム')}
              title="ホームへ戻る"
            >
              モンスト管理ボード
            </h1>
            <span className="current-page-badge">
              {currentNav.icon} {currentNav.label}
            </span>
          </div>

          <div className="header-right-actions">
            <button
              type="button"
              className="header-search-btn"
              onClick={() => setIsGlobalSearchOpen(true)}
              title="全ページ横断検索（Ctrl + K）"
              aria-label="全ページ横断検索"
            >
              <span>🔍</span>
              <span className="header-search-label">検索</span>
              <kbd className="header-search-kbd">Ctrl+K</kbd>
            </button>

            <div className="sync-status">
              {isSyncing ? (
                <span className="syncing-text">🔄 同期中...</span>
              ) : (
                <button
                  className="sync-btn"
                  onClick={() => fetchLatestData(true)}
                  title="シートから最新データを強制再読み込み"
                >
                  最新: {lastSyncTime} ↻
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 左から出てくるスライドメニュー（ドロワー） */}
      {isMenuOpen && (
        <div className="drawer-overlay" onClick={() => setIsMenuOpen(false)}>
          <aside className="drawer-menu" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <div className="drawer-title">モンスト管理ボード</div>
                <div
                  className={`drawer-version ${IS_V2_RELEASE ? 'ver-v2' : ''}`}
                >
                  {LATEST_RELEASE.version} ({LATEST_RELEASE.date})
                </div>
              </div>
              <button
                className="drawer-close-btn"
                onClick={() => setIsMenuOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="drawer-nav-list">
              <div className="drawer-section-label">メニュー</div>
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  className={`drawer-nav-item ${
                    activeTab === item.id ? 'active' : ''
                  }`}
                  onClick={() => handleSelectTab(item.id)}
                >
                  <span className="drawer-item-icon">{item.icon}</span>
                  <span className="drawer-item-label">{item.label}</span>
                  {item.id === 'ToDo' && dashboardStats && (
                    <span className="drawer-item-count">
                      {dashboardStats.remainingCount}
                    </span>
                  )}
                  {item.id === 'イベント予定' &&
                    dashboardStats &&
                    dashboardStats.endingSoonEventCount > 0 && (
                      <span className="drawer-item-count event-count">
                        {dashboardStats.endingSoonEventCount}
                      </span>
                    )}
                </button>
              ))}
            </div>

            <div className="drawer-footer">
              <button
                className={`drawer-changelog-btn ${
                  activeTab === '変更履歴' ? 'active' : ''
                }`}
                onClick={() => handleSelectTab('変更履歴')}
              >
                <span className="drawer-item-icon">🕒</span>
                <span className="drawer-item-label">変更履歴</span>
                <span
                  className={`drawer-changelog-ver ${
                    IS_V2_RELEASE ? 'ver-v2' : ''
                  }`}
                >
                  {LATEST_RELEASE.version}
                </span>
              </button>

              <button
                type="button"
                className="drawer-lock-btn"
                onClick={() => clearAuthAndLock('')}
                title="端末の合言葉を消去してロック画面に戻す"
              >
                <span className="drawer-item-icon">🔒</span>
                <span className="drawer-item-label">ロックする</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      <main className="tab-content">{renderTabContent()}</main>

      {/* 全ページ横断検索モーダル */}
      <GlobalSearchModal
        isOpen={isGlobalSearchOpen}
        onClose={() => setIsGlobalSearchOpen(false)}
        hasSubModalOpen={hasGlobalSubModalOpen}
        sheetData={sheetData}
        parsedFormations={parsedFormations}
        adventCollectionIndex={adventCollectionIndex}
        onJumpToTab={handleJumpFromGlobalSearch}
        onOpenCharacter={(char) => setSelectedGlobalChar(char)}
        onOpenFormationQuest={handleOpenFormationQuest}
        onOpenAdventQuest={(questInfo) => setSelectedHomeAdventQuest(questInfo)}
        onOpenCollectionItem={(item, formations) =>
          setSelectedGlobalCollection({ item, formations })
        }
        onOpenEvent={(ev) => setSelectedHomeEvent(ev)}
      />

      {/* 共通：イベント詳細モーダル（ホーム画面＆全ページ検索） */}
      <EventDetailModal
        event={activeHomeEvent}
        onClose={() => setSelectedHomeEvent(null)}
        onToggleManualDone={handleToggleHomeEventDone}
        isSaving={isSavingHomeManualDone}
      />

      {/* 共通：クエスト詳細＆編成確認モーダル（ホーム画面＆編成タブ＆全ページ検索） */}
      <QuestFormationModal
        questInfo={selectedHomeAdventQuest}
        characterData={sheetData['キャラ']}
        favoriteQuestSet={favoriteData.questSet}
        onToggleFavorite={handleToggleFavorite}
        onClose={() => setSelectedHomeAdventQuest(null)}
      />

      {/* 共通：キャラ詳細モーダル（全ページ検索＆ホームピン留め用） */}
      <CharacterDetailModal
        character={selectedGlobalChar}
        wakuData={sheetData['実']}
        parsedFormations={parsedFormations}
        favoriteCharSet={favoriteData.charSet}
        onToggleFavorite={handleToggleFavorite}
        onClose={() => setSelectedGlobalChar(null)}
      />

      {/* 共通：降臨キャラ詳細モーダル（全ページ検索用） */}
      <CollectionDetailModal
        item={selectedGlobalCollection ? selectedGlobalCollection.item : null}
        formations={
          selectedGlobalCollection ? selectedGlobalCollection.formations : []
        }
        characterData={sheetData['キャラ']}
        onClose={() => setSelectedGlobalCollection(null)}
      />
    </div>
  );
}