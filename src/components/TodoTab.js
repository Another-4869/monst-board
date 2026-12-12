// ToDoタブ（タスク進捗・期限管理）

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  matchesMultiSearch,
  hasEffectiveSearchQuery,
} from '../utils/searchHelper';
import FilterAccordion from './FilterAccordion';

const GROUP_TARGETS = ['共通', 'メイン,サブ', 'メイン', 'サブ'];
const ACCOUNT_ORDER = [
  '1', '2', '3', '4',
  '5', '7', '9',
  '6', '8', '01',
  '02', '04', '06',
  '03', '05', '07',
  '0',
];

const formatTodoDate = (val) => {
  if (val === null || val === undefined || val === '') return '';
  const str = val.toString().trim();
  if (str === '無期限') return '無期限';

  if (str.includes('T') || /^\d{4}-\d{2}-\d{2}/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return `${d.getFullYear()}/${(d.getMonth() + 1)
        .toString()
        .padStart(2, '0')}/${d.getDate().toString().padStart(2, '0')}`;
    }
  }
  const jpMatch = str.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (jpMatch) {
    return `${jpMatch[1]}/${jpMatch[2].padStart(2, '0')}/${jpMatch[3].padStart(2, '0')}`;
  }
  return str;
};

const matchesTargetFilter = (rawTarget, selectedList) => {
  if (selectedList.length === 0) return true;
  if (!rawTarget) return false;
  if (rawTarget === 'メイン,サブ') {
    return selectedList.includes('メイン,サブ');
  }
  const tokens = rawTarget.split(',').map((s) => s.trim());
  return selectedList.some((sel) => tokens.includes(sel));
};

export default function TodoTab({ data, initialSearch = null }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('残タスク');
  const [selectedTargets, setSelectedTargets] = useState([]);
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);

  const [sortBy, setSortBy] = useState('days');
  const [isTwoCol, setIsTwoCol] = useState(true);

  const catDropdownRef = useRef(null);
  const lastAppliedNonceRef = useRef(null);

  // カテゴリドロップダウンを外側クリック／ESCで閉じる
  useEffect(() => {
    if (!isCategoryMenuOpen) return;
    const handleClickOutside = (e) => {
      if (catDropdownRef.current && !catDropdownRef.current.contains(e.target)) {
        setIsCategoryMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsCategoryMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCategoryMenuOpen]);

  // 1. スプレッドシートの3行目以降（インデックス2〜）からタスク一覧とカテゴリ一覧を抽出
  const { tasks, extractedCategories } = useMemo(() => {
    if (!data || data.length <= 2) {
      return { tasks: [], extractedCategories: [] };
    }

    const list = [];
    const catSet = new Set();

    for (let i = 2; i < data.length; i++) {
      const row = data[i];
      if (!row) continue;

      const rawNo = row[0];
      const startDate = formatTodoDate(row[1]);
      const dueDate = formatTodoDate(row[2]);
      const endDate = formatTodoDate(row[3]);
      const rawDays = row[4];
      const priority = row[5] ? row[5].toString().trim() : '';
      const target =
        row[6] !== null && row[6] !== undefined ? row[6].toString().trim() : '';
      const category = row[7] ? row[7].toString().trim() : '(空白)';
      const taskName = row[8] ? row[8].toString().trim() : '';
      const status = row[9] ? row[9].toString().trim() : '未着手';
      const note = row[10] ? row[10].toString().trim() : '';

      if (!taskName) continue;

      const no = Number(rawNo) || i;

      let remainingDays = null;
      if (
        rawDays !== null &&
        rawDays !== undefined &&
        rawDays !== '' &&
        !isNaN(Number(rawDays))
      ) {
        remainingDays = Number(rawDays);
      }

      const prioMatch = priority.match(/\d+/);
      const priorityNum = prioMatch ? Number(prioMatch[0]) : 99;

      catSet.add(category);

      list.push({
        id: `${no}-${i}`,
        no,
        startDate,
        dueDate,
        endDate,
        remainingDays,
        priority,
        priorityNum,
        target,
        category,
        taskName,
        status,
        note,
      });
    }

    return {
      tasks: list,
      extractedCategories: Array.from(catSet),
    };
  }, [data]);

  useEffect(() => {
    setCategoryOptions(extractedCategories);
    setSelectedCategories(extractedCategories);
  }, [extractedCategories]);

  // 全ページ検索からの検索語引き継ぎ
  useEffect(() => {
    if (!initialSearch || !initialSearch.query) return;
    if (lastAppliedNonceRef.current === initialSearch.nonce) return;
    lastAppliedNonceRef.current = initialSearch.nonce;
    setSearchTerm(initialSearch.query);
    setStatusFilter('すべて');
    setSelectedTargets([]);
    setSelectedCategories(extractedCategories);
    setIsCategoryMenuOpen(false);
  }, [initialSearch, extractedCategories]);

  // 選択中の「対象」に合わせて上部の集計ボードの件数も連動させる
  const counts = useMemo(() => {
    let notStarted = 0;
    let inProgress = 0;
    let completed = 0;

    tasks.forEach((t) => {
      if (!matchesTargetFilter(t.target, selectedTargets)) return;
      if (t.status === '完了') completed++;
      else if (t.status === '対応中') inProgress++;
      else notStarted++;
    });

    const all = notStarted + inProgress + completed;
    return {
      remainingTotal: notStarted + inProgress,
      notStarted,
      inProgress,
      completed,
      all,
    };
  }, [tasks, selectedTargets]);

  // 2. フィルタリングと並び替え（,区切りでOR / スペース区切りでAND検索対応）
  const filteredAndSortedTasks = useMemo(() => {
    const hasSearch = hasEffectiveSearchQuery(searchTerm);

    const filtered = tasks.filter((t) => {
      if (statusFilter === '残タスク' && t.status === '完了') return false;
      if (statusFilter === '未着手' && t.status !== '未着手') return false;
      if (statusFilter === '対応中' && t.status !== '対応中') return false;
      if (statusFilter === '完了' && t.status !== '完了') return false;

      if (!matchesTargetFilter(t.target, selectedTargets)) return false;

      if (!selectedCategories.includes(t.category)) {
        return false;
      }

      if (hasSearch) {
        const haystack = `${t.no} ${t.taskName} ${t.category} ${t.target} ${t.note}`;
        if (!matchesMultiSearch(haystack, searchTerm)) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'days') {
        const aDays = a.remainingDays !== null ? a.remainingDays : 999999;
        const bDays = b.remainingDays !== null ? b.remainingDays : 999999;
        if (aDays !== bDays) return aDays - bDays;
        return a.no - b.no;
      }
      if (sortBy === 'no-asc') {
        return a.no - b.no;
      }
      if (sortBy === 'no-desc') {
        return b.no - a.no;
      }
      if (sortBy === 'priority') {
        if (a.priorityNum !== b.priorityNum) return a.priorityNum - b.priorityNum;
        const aDays = a.remainingDays !== null ? a.remainingDays : 999999;
        const bDays = b.remainingDays !== null ? b.remainingDays : 999999;
        if (aDays !== bDays) return aDays - bDays;
        return a.no - b.no;
      }
      return 0;
    });
  }, [tasks, statusFilter, selectedTargets, selectedCategories, searchTerm, sortBy]);

  if (!data || data.length <= 2) {
    return <div className="generic-table-wrapper">ToDoデータがありません。</div>;
  }

  const toggleTarget = (targetName) => {
    setSelectedTargets((prev) =>
      prev.includes(targetName)
        ? prev.filter((t) => t !== targetName)
        : [...prev, targetName]
    );
  };

  const getDaysBadgeClass = (days, dueDate, status) => {
    if (status === '完了') return 'days-done';
    if (days === null || dueDate === '無期限') return 'days-infinite';
    if (days <= 7) return 'days-urgent';
    if (days <= 30) return 'days-warning';
    return 'days-normal';
  };

  const getPriorityClass = (prioNum) => {
    if (prioNum === 1) return 'prio-1';
    if (prioNum === 2) return 'prio-2';
    if (prioNum === 3) return 'prio-3';
    return 'prio-4';
  };

  const getStatusClass = (status) => {
    if (status === '完了') return 'status-done';
    if (status === '対応中') return 'status-progress';
    return 'status-todo';
  };

  const progressRate =
    counts.all > 0 ? Math.round((counts.completed / counts.all) * 100) : 0;

  const activeFilterCount =
    (hasEffectiveSearchQuery(searchTerm) ? 1 : 0) +
    (statusFilter !== '残タスク' ? 1 : 0) +
    (selectedTargets.length > 0 ? 1 : 0) +
    (categoryOptions.length > 0 &&
    selectedCategories.length !== categoryOptions.length
      ? 1
      : 0);

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('残タスク');
    setSelectedTargets([]);
    setSelectedCategories(categoryOptions);
    setIsCategoryMenuOpen(false);
  };

  return (
    <div className="todo-wrapper">
      {/* 上部：残タスク＆ステータス別サマリーボード */}
      <div className="todo-summary-board">
        <button
          className={`todo-stat-card stat-remaining ${
            statusFilter === '残タスク' ? 'selected' : ''
          }`}
          onClick={() => setStatusFilter('残タスク')}
        >
          <div className="todo-stat-label">🔥 残タスク合計</div>
          <div className="todo-stat-value">
            {counts.remainingTotal} <span className="todo-stat-unit">件</span>
          </div>
        </button>

        <button
          className={`todo-stat-card stat-not-started ${
            statusFilter === '未着手' ? 'selected' : ''
          }`}
          onClick={() =>
            setStatusFilter(statusFilter === '未着手' ? '残タスク' : '未着手')
          }
        >
          <div className="todo-stat-label">🟦 未着手</div>
          <div className="todo-stat-value">
            {counts.notStarted} <span className="todo-stat-unit">件</span>
          </div>
        </button>

        <button
          className={`todo-stat-card stat-in-progress ${
            statusFilter === '対応中' ? 'selected' : ''
          }`}
          onClick={() =>
            setStatusFilter(statusFilter === '対応中' ? '残タスク' : '対応中')
          }
        >
          <div className="todo-stat-label">🟨 対応中</div>
          <div className="todo-stat-value">
            {counts.inProgress} <span className="todo-stat-unit">件</span>
          </div>
        </button>

        <button
          className={`todo-stat-card stat-completed ${
            statusFilter === '完了' ? 'selected' : ''
          }`}
          onClick={() =>
            setStatusFilter(statusFilter === '完了' ? '残タスク' : '完了')
          }
        >
          <div className="todo-stat-label">
            🟩 完了（達成率 {progressRate}%）
          </div>
          <div className="todo-stat-value">
            {counts.completed}{' '}
            <span className="todo-stat-unit">/ {counts.all} 件</span>
          </div>
        </button>
      </div>

      {/* 中部：折りたたみ式 検索＆並び替え＆各種フィルター */}
      <FilterAccordion
        title="検索・絞り込み"
        activeCount={activeFilterCount}
        summary={`${filteredAndSortedTasks.length} 件`}
        onReset={handleResetFilters}
        openSignal={initialSearch?.nonce || null}
      >
        <div className="orb-search-bar-row" style={{ flexWrap: 'wrap' }}>
          <input
            type="text"
            className="search-input"
            style={{ marginBottom: 0, flex: 1, minWidth: '200px' }}
            placeholder="タスク名・カテゴリ・対象・No.で検索（,区切りで複数）..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          <div className="todo-sort-group">
            <button
              className={`orb-sort-btn ${sortBy === 'days' ? 'active-sort' : ''}`}
              onClick={() => setSortBy('days')}
            >
              ⏳ 残日数順
            </button>
            <button
              className={`orb-sort-btn ${
                sortBy.startsWith('no') ? 'active-sort' : ''
              }`}
              onClick={() =>
                setSortBy(sortBy === 'no-asc' ? 'no-desc' : 'no-asc')
              }
            >
              {sortBy === 'no-desc' ? '🔢 No.降順' : '🔢 No.順'}
            </button>
            <button
              className={`orb-sort-btn ${
                sortBy === 'priority' ? 'active-sort' : ''
              }`}
              onClick={() => setSortBy('priority')}
            >
              🔥 優先度順
            </button>
            <button
              className="orb-sort-btn"
              onClick={() => setIsTwoCol(!isTwoCol)}
            >
              {isTwoCol ? '📋 1列表示' : '🗂️ 2列表示'}
            </button>
          </div>
        </div>

        {/* 表示ステータス＆カテゴリ */}
        <div
          className="filter-row"
          style={{
            alignItems: 'center',
            marginTop: '10px',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
            }}
          >
            <span
              className="filter-label"
              style={{ width: 'auto', marginTop: 0 }}
            >
              表示:
            </span>
            <div className="attr-filters">
              {['残タスク', '未着手', '対応中', '完了', 'すべて'].map((st) => (
                <button
                  key={st}
                  className={`attr-btn ${statusFilter === st ? 'active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === '残タスク' ? '🔥 残タスク(完了以外)' : st}
                </button>
              ))}
            </div>
          </div>

          <div
            ref={catDropdownRef}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              position: 'relative',
            }}
          >
            <span
              className="filter-label"
              style={{ width: 'auto', marginTop: 0 }}
            >
              カテゴリ:
            </span>
            <button
              className="dropdown-toggle-btn"
              onClick={() => setIsCategoryMenuOpen(!isCategoryMenuOpen)}
            >
              選択中のカテゴリ: {selectedCategories.length} /{' '}
              {categoryOptions.length} ▼
            </button>
            {isCategoryMenuOpen && (
              <div className="dropdown-menu todo-cat-dropdown">
                <div className="dropdown-actions">
                  <button onClick={() => setSelectedCategories(categoryOptions)}>
                    すべて選択
                  </button>
                  <button onClick={() => setSelectedCategories([])}>クリア</button>
                </div>
                <div className="dropdown-list">
                  {categoryOptions.map((cat) => (
                    <label key={cat} className="dropdown-item">
                      <input
                        type="checkbox"
                        checked={selectedCategories.includes(cat)}
                        onChange={() => {
                          if (selectedCategories.includes(cat)) {
                            setSelectedCategories(
                              selectedCategories.filter((c) => c !== cat)
                            );
                          } else {
                            setSelectedCategories([...selectedCategories, cat]);
                          }
                        }}
                      />
                      {cat}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 対象フィルター */}
        <div
          className="filter-row"
          style={{ alignItems: 'center', marginTop: '6px' }}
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
      </FilterAccordion>

      {/* 下部：ToDoカード一覧 */}
      {filteredAndSortedTasks.length === 0 ? (
        <div
          className="generic-table-wrapper"
          style={{ textAlign: 'center', color: '#888', padding: '32px' }}
        >
          該当するタスクがありません。
        </div>
      ) : (
        <div className={`todo-grid ${isTwoCol ? 'two-col' : 'one-col'}`}>
          {filteredAndSortedTasks.map((task) => {
            const statusClass = getStatusClass(task.status);
            const daysClass = getDaysBadgeClass(
              task.remainingDays,
              task.dueDate,
              task.status
            );
            const prioClass = getPriorityClass(task.priorityNum);

            return (
              <div key={task.id} className={`todo-card ${statusClass}`}>
                <div className="todo-card-top">
                  <div className="todo-badges-left">
                    <span className="todo-no">No.{task.no}</span>
                    <span className={`todo-status-badge ${statusClass}`}>
                      {task.status}
                    </span>
                    {task.priority && (
                      <span className={`todo-prio-badge ${prioClass}`}>
                        優先度: {task.priority}
                      </span>
                    )}
                    {task.category && task.category !== '(空白)' && (
                      <span className="todo-cat-badge">{task.category}</span>
                    )}
                    {task.target && (
                      <span className="todo-target-badge">
                        対象: {task.target}
                      </span>
                    )}
                  </div>

                  <div className={`todo-days-badge ${daysClass}`}>
                    {task.status === '完了' ? (
                      '✅ 完了'
                    ) : task.remainingDays !== null ? (
                      task.remainingDays < 0 ? (
                        `⚠️ 期限切れ (${Math.abs(task.remainingDays)}日超過)`
                      ) : task.remainingDays === 0 ? (
                        '🔥 今日まで！'
                      ) : (
                        <>
                          残り <strong>{task.remainingDays}</strong> 日
                        </>
                      )
                    ) : (
                      '♾️ 無期限'
                    )}
                  </div>
                </div>

                <div className="todo-task-title">{task.taskName}</div>

                <div className="todo-card-bottom">
                  <div className="todo-dates">
                    {task.startDate && <span>開始: {task.startDate}</span>}
                    {task.dueDate && (
                      <span>
                        期限: <strong>{task.dueDate}</strong>
                      </span>
                    )}
                    {task.endDate && <span>終了: {task.endDate}</span>}
                  </div>

                  {task.note && (
                    <div className="todo-note">📝 {task.note}</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}