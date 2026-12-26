// キャラ性能 横並び比較モーダル（最大8体・シナジー集計・コネクト自動判定・実かぶりチェック・編成読込・お気に入り連動）

import React, { useState, useMemo, useEffect } from 'react';
import {
  GIMMICK_FILTERS,
  getLuckSkillIcon,
  normalizeBattleType,
  parseFruitTokens,
  detectSupportRoles,
  buildMatchGroups,
  evaluateConnectCondition,
} from '../utils/charaSpecHelper';
import {
  matchesMultiSearch,
  hasEffectiveSearchQuery,
} from '../utils/searchHelper';

export const MAX_COMPARE_SLOTS = 8;

function normalizeText(str) {
  return String(str || '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function getCharFavKey(no, name = '') {
  const noStr = no !== null && no !== undefined ? String(no).trim() : '';
  if (noStr) return noStr;
  return String(name || '').trim();
}

// 1セル内の実テキストを改行で個体ごとの配列へ分割
export function splitFruitLines(rawText) {
  return String(rawText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

// 選択キー（"9::1" または "04"）からアカウント名と行インデックスを取り出す
function parseAccountSelectionValue(val) {
  const str = String(val || '');
  if (!str) return { accName: '', lineIndex: 0 };
  const sepIdx = str.lastIndexOf('::');
  if (sepIdx === -1) return { accName: str, lineIndex: 0 };
  const accName = str.slice(0, sepIdx);
  const parsedIdx = Number(str.slice(sepIdx + 2));
  return {
    accName,
    lineIndex: !isNaN(parsedIdx) && parsedIdx >= 0 ? parsedIdx : 0,
  };
}

export default function CharacterCompareModal({
  isOpen,
  slots = [],
  allCharacters = [],
  wakuLookup = null,
  parsedFormations = [],
  favoriteCharSet = null,
  onClose,
  onAddCharacter,
  onRemoveSlot,
  onMoveSlot,
  onDuplicateSlot,
  onChangeAccount,
  onLoadFormation,
  onClearAll,
}) {
  const [viewMode, setViewMode] = useState('full'); // 'slim' | 'full'
  const [showAllAccountsFruits, setShowAllAccountsFruits] = useState(false);
  const [activePicker, setActivePicker] = useState(null); // null | 'char' | 'formation'
  const [charSearch, setCharSearch] = useState('');
  const [formationSearch, setFormationSearch] = useState('');
  const [loadNotice, setLoadNotice] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (activePicker) setActivePicker(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, activePicker, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setActivePicker(null);
      setCharSearch('');
      setFormationSearch('');
      setLoadNotice('');
    }
  }, [isOpen]);

  // 各スロットの実データ（改行＝個体別に展開）・プロフィールを解決
  const resolvedSlots = useMemo(() => {
    return slots.map((slot, idx) => {
      const char = slot.character;
      const spec = char?.spec || { hasSpec: false };
      const noKey = String(char?.no || '').trim();
      const nameKey = normalizeText(char?.name);
      const fruitsMap = wakuLookup
        ? (noKey && wakuLookup.byNo.get(noKey)) ||
          (nameKey && wakuLookup.byName.get(nameKey)) ||
          null
        : null;

      // プルダウン用オプション（セル内改行があれば個体ごとに別選択肢へ展開）
      const accountOptions = [];
      const ownedFruitEntries = (char?.ownedAccounts || []).map((accName) => {
        const rawText = fruitsMap ? fruitsMap[accName] || '' : '';
        const lines = splitFruitLines(rawText);

        if (lines.length <= 1) {
          const lineText = lines[0] || '';
          accountOptions.push({
            value: accName,
            accName,
            lineIndex: 0,
            text: lineText,
            label: `${accName}：${lineText || '(未厳選)'}`,
          });
        } else {
          lines.forEach((lineText, li) => {
            accountOptions.push({
              value: `${accName}::${li}`,
              accName,
              lineIndex: li,
              text: lineText,
              label: `${accName} (${li + 1}体目)：${lineText}`,
            });
          });
        }

        return {
          accName,
          rawText,
          lines,
        };
      });

      const rawSelected = slot.selectedAccount || '';
      const parsedSel = parseAccountSelectionValue(rawSelected);

      // 選択肢に完全一致するものを優先、なければ同じアカウントの先頭個体へフォールバック
      const matchedOption =
        accountOptions.find((o) => o.value === rawSelected) ||
        (parsedSel.accName
          ? accountOptions.find((o) => o.accName === parsedSel.accName)
          : null) ||
        null;

      const selectedOptionValue = matchedOption ? matchedOption.value : '';
      const selectedAccountName = matchedOption
        ? matchedOption.accName
        : parsedSel.accName;
      const selectedFruitText = matchedOption ? matchedOption.text : '';
      const selectedFruitTokens = parseFruitTokens(selectedFruitText);

      const baseBattle = normalizeBattleType(spec.battleType);
      const supportRoles = detectSupportRoles(spec);

      return {
        slotId: slot.slotId,
        index: idx,
        slotLabel: idx < 4 ? ['1st', '2nd', '3rd', '4th'][idx] : `#${idx + 1}`,
        character: char,
        spec,
        attr: char?.attr || '',
        hitType: spec.hitType || '',
        battleType: spec.battleType || '',
        baseBattle,
        race: spec.race || '',
        accountOptions,
        selectedOptionValue,
        selectedAccountName,
        selectedFruitText,
        selectedFruitTokens,
        ownedFruitEntries,
        supportRoles,
      };
    });
  }, [slots, wakuLookup]);

  // シナジー集計（撃種・戦型・種族・ギミック・サポート・実かぶり＆抜け・コネクト判定）
  const analysis = useMemo(() => {
    const count = resolvedSlots.length;
    const hitGroups = buildMatchGroups(resolvedSlots.map((s) => s.hitType));
    const battleGroups = buildMatchGroups(
      resolvedSlots.map((s) => s.baseBattle)
    );
    const raceGroups = buildMatchGroups(resolvedSlots.map((s) => s.race));

    // ギミック集計（全員対応 / あと1体対応）
    const allGimmicks = [];
    const nearGimmicks = [];
    if (count >= 2) {
      GIMMICK_FILTERS.forEach((g) => {
        const matchedCount = resolvedSlots.filter((s) =>
          s.spec?.supportedGimmicks?.includes(g.id)
        ).length;
        if (matchedCount === count) {
          allGimmicks.push({ ...g, matchedCount });
        } else if (count >= 3 && matchedCount === count - 1) {
          const missingSlot = resolvedSlots.find(
            (s) => !s.spec?.supportedGimmicks?.includes(g.id)
          );
          nearGimmicks.push({
            ...g,
            matchedCount,
            missingName: missingSlot?.character?.name || '',
          });
        }
      });
    }

    // サポート友情集計
    const supportCounts = new Map();
    resolvedSlots.forEach((s) => {
      s.supportRoles.forEach((r) => {
        const prev = supportCounts.get(r.id) || { ...r, count: 0 };
        prev.count += 1;
        supportCounts.set(r.id, prev);
      });
    });

    // 同一アカウント重複チェック（別個体でも同じ端末なら重複として検出）
    const accUsage = new Map();
    resolvedSlots.forEach((s) => {
      if (!s.selectedAccountName) return;
      accUsage.set(
        s.selectedAccountName,
        (accUsage.get(s.selectedAccountName) || 0) + 1
      );
    });
    const duplicateAccounts = Array.from(accUsage.entries())
      .filter(([, c]) => c >= 2)
      .map(([acc, c]) => ({ acc, count: c }));

    // わくわくの実 かぶり＆抜けチェック
    const fruitBucket = new Map();
    const duplicateFruitKeysBySlot = new Map();
    let hasShoumei = false;
    let hasHeimei = false;
    let slotsWithFruits = 0;

    resolvedSlots.forEach((s) => {
      if (s.selectedFruitTokens.length > 0) slotsWithFruits += 1;

      s.selectedFruitTokens.forEach((tok) => {
        if (tok.key === '将命') hasShoumei = true;
        if (tok.key === '兵命') hasHeimei = true;

        if (tok.scope === 'self') return;

        let groupName = '';
        let bucketKey = '';
        if (tok.scope === 'party') {
          bucketKey = `party__${tok.key}`;
          groupName = '全体';
        } else if (tok.scope === 'race') {
          if (!s.race) return;
          bucketKey = `race__${s.race}__${tok.key}`;
          groupName = `同族:${s.race}`;
        } else if (tok.scope === 'hit') {
          if (!s.hitType) return;
          bucketKey = `hit__${s.hitType}__${tok.key}`;
          groupName = `撃種:${s.hitType}`;
        } else if (tok.scope === 'battle') {
          if (!s.baseBattle) return;
          bucketKey = `battle__${s.baseBattle}__${tok.key}`;
          groupName = `戦型:${s.baseBattle}`;
        }

        if (!bucketKey) return;
        if (!fruitBucket.has(bucketKey)) {
          fruitBucket.set(bucketKey, {
            key: tok.key,
            label: tok.label,
            groupName,
            slotIds: new Set(),
          });
        }
        fruitBucket.get(bucketKey).slotIds.add(s.slotId);
      });
    });

    const duplicateFruits = [];
    fruitBucket.forEach((entry) => {
      if (entry.slotIds.size >= 2) {
        duplicateFruits.push({
          label: `${entry.label}（${entry.groupName}）×${entry.slotIds.size}`,
          key: entry.key,
        });
        entry.slotIds.forEach((sid) => {
          if (!duplicateFruitKeysBySlot.has(sid)) {
            duplicateFruitKeysBySlot.set(sid, new Set());
          }
          duplicateFruitKeysBySlot.get(sid).add(entry.key);
        });
      }
    });

    const missingUtilityFruits = [];
    if (slotsWithFruits >= 2) {
      if (!hasShoumei) missingUtilityFruits.push('将命なし');
      if (!hasHeimei) missingUtilityFruits.push('兵命なし');
    }

    // コネクト条件自動判定（各スロットごと）
    const connectChecks = resolvedSlots.map((s, idx) =>
      evaluateConnectCondition(s.spec?.connect?.condition, idx, resolvedSlots)
    );

    return {
      hitGroups,
      battleGroups,
      raceGroups,
      allGimmicks,
      nearGimmicks,
      supportList: Array.from(supportCounts.values()),
      duplicateAccounts,
      duplicateFruits,
      duplicateFruitKeysBySlot,
      missingUtilityFruits,
      connectChecks,
      allGimmickIds: new Set(allGimmicks.map((g) => g.id)),
      nearGimmickIds: new Set(nearGimmicks.map((g) => g.id)),
    };
  }, [resolvedSlots]);

  // モーダル内「キャラ追加」候補（未入力時は★お気に入り表示、検索時は★を上位ソート）
  const hasCharQuery = hasEffectiveSearchQuery(charSearch);
  const favoritePickerChars = useMemo(() => {
    if (activePicker !== 'char' || !favoriteCharSet || favoriteCharSet.size === 0) {
      return [];
    }
    return allCharacters
      .filter((c) => favoriteCharSet.has(getCharFavKey(c.no, c.name)))
      .slice(0, 36);
  }, [activePicker, allCharacters, favoriteCharSet]);

  const charPickerResults = useMemo(() => {
    if (activePicker !== 'char' || !hasCharQuery) return [];
    return allCharacters
      .filter((c) =>
        matchesMultiSearch(
          `${c.no || ''} ${c.name} ${c.spec?.searchText || ''}`,
          charSearch
        )
      )
      .sort((a, b) => {
        const aFav = Boolean(
          favoriteCharSet && favoriteCharSet.has(getCharFavKey(a.no, a.name))
        );
        const bFav = Boolean(
          favoriteCharSet && favoriteCharSet.has(getCharFavKey(b.no, b.name))
        );
        return Number(bFav) - Number(aFav);
      })
      .slice(0, 36);
  }, [activePicker, hasCharQuery, charSearch, allCharacters, favoriteCharSet]);

  // モーダル内「編成から読み込み」候補
  const formationPickerResults = useMemo(() => {
    if (activePicker !== 'formation') return [];
    const valid = (parsedFormations || []).filter((q) =>
      (q.slots || []).some((s) => s.charName)
    );
    const hasQ = hasEffectiveSearchQuery(formationSearch);
    const filtered = hasQ
      ? valid.filter((q) => {
          const hay = [
            q.category,
            q.questName,
            ...(q.slots || []).map((s) => s.charName),
          ].join(' ');
          return matchesMultiSearch(hay, formationSearch);
        })
      : valid;

    return filtered
      .sort((a, b) => Number(b.isVisible) - Number(a.isVisible))
      .slice(0, 30);
  }, [activePicker, formationSearch, parsedFormations]);

  if (!isOpen) return null;

  const canAddMore = resolvedSlots.length < MAX_COMPARE_SLOTS;

  const handlePickFormation = (quest) => {
    if (typeof onLoadFormation !== 'function') return;
    const res = onLoadFormation(quest);
    setActivePicker(null);
    setFormationSearch('');
    if (res && res.skippedNames && res.skippedNames.length > 0) {
      setLoadNotice(
        `「${quest.questName}」を読み込みました（※キャラシート未登録のためスキップ: ${res.skippedNames.join(' / ')}）`
      );
    } else {
      setLoadNotice(`「${quest.questName}」の編成を読み込みました`);
    }
  };

  const hasAnyConnect = resolvedSlots.some(
    (s) => s.spec?.connect?.skills?.length > 0 || s.spec?.connect?.condition
  );
  const hasAnyShin = resolvedSlots.some(
    (s) => s.spec?.shotSkill || s.spec?.assistSkill
  );

  const displayedPickerChars = hasCharQuery
    ? charPickerResults
    : favoritePickerChars;

  return (
    <div className="char-modal-overlay cmp-overlay" onClick={onClose}>
      <div className="cmp-modal" onClick={(e) => e.stopPropagation()}>
        {/* ヘッダー */}
        <div className="cmp-header">
          <div className="cmp-header-left">
            <h3 className="cmp-title">
              ⚖️ キャラ性能比較
              <span className="cmp-count-badge">
                {resolvedSlots.length} / {MAX_COMPARE_SLOTS} 体
              </span>
            </h3>
          </div>

          <div className="cmp-header-actions">
            <div className="cmp-seg-toggle" role="group" aria-label="表示モード">
              <button
                type="button"
                className={`cmp-seg-btn ${viewMode === 'slim' ? 'active' : ''}`}
                onClick={() => setViewMode('slim')}
              >
                スリム
              </button>
              <button
                type="button"
                className={`cmp-seg-btn ${viewMode === 'full' ? 'active' : ''}`}
                onClick={() => setViewMode('full')}
              >
                フル表示
              </button>
            </div>

            <button
              type="button"
              className={`cmp-tool-btn ${
                activePicker === 'formation' ? 'active' : ''
              }`}
              onClick={() =>
                setActivePicker((prev) =>
                  prev === 'formation' ? null : 'formation'
                )
              }
            >
              ⚔️ 編成から読込
            </button>

            <button
              type="button"
              className={`cmp-tool-btn ${
                activePicker === 'char' ? 'active' : ''
              }`}
              disabled={!canAddMore}
              onClick={() =>
                setActivePicker((prev) => (prev === 'char' ? null : 'char'))
              }
            >
              ＋ キャラ追加
            </button>

            {resolvedSlots.length > 0 && (
              <button
                type="button"
                className="cmp-tool-btn is-danger"
                onClick={() => {
                  setLoadNotice('');
                  onClearAll();
                }}
              >
                全クリア
              </button>
            )}

            <button
              type="button"
              className="sch-modal-close-x"
              onClick={onClose}
              aria-label="閉じる"
            >
              ✕
            </button>
          </div>
        </div>

        {/* ピッカーパネル（キャラ追加：未入力時は★お気に入り表示、検索時は★優先） */}
        {activePicker === 'char' && (
          <div className="cmp-picker-panel">
            <div className="cmp-picker-head">
              <input
                type="text"
                className="search-input"
                style={{ marginBottom: 0, flex: 1 }}
                placeholder="追加するキャラ名・No.・アビリティで検索（,区切りで複数）..."
                value={charSearch}
                onChange={(e) => setCharSearch(e.target.value)}
                autoFocus
              />
              <button
                type="button"
                className="cmp-picker-close"
                onClick={() => setActivePicker(null)}
              >
                閉じる
              </button>
            </div>

            {!hasCharQuery && favoritePickerChars.length > 0 && (
              <div className="cmp-picker-sublabel">
                ⭐ お気に入りキャラ（{favoritePickerChars.length}体）から追加
              </div>
            )}

            {displayedPickerChars.length > 0 ? (
              <div className="cmp-picker-grid">
                {displayedPickerChars.map((c) => {
                  const isFav = Boolean(
                    favoriteCharSet &&
                      favoriteCharSet.has(getCharFavKey(c.no, c.name))
                  );
                  return (
                    <button
                      key={c.rIdx}
                      type="button"
                      className={`cmp-picker-item ${isFav ? 'is-fav' : ''}`}
                      disabled={!canAddMore}
                      onClick={() => {
                        onAddCharacter(c);
                        setLoadNotice('');
                      }}
                    >
                      <span className={`attr attr-${c.attr} cmp-mini-attr`}>
                        {c.attr}
                      </span>
                      {isFav && (
                        <span className="cmp-picker-fav-star" title="お気に入り">
                          ★
                        </span>
                      )}
                      <span className="cmp-picker-name">{c.name}</span>
                      <span className="cmp-picker-meta">所持{c.ownedCount}</span>
                    </button>
                  );
                })}
              </div>
            ) : !hasCharQuery ? (
              <div className="cmp-picker-empty">
                🔎 キャラ名・No.・アビリティを入力すると候補が表示されます
              </div>
            ) : (
              <div className="cmp-picker-empty">
                該当するキャラが見つかりませんでした。
              </div>
            )}
          </div>
        )}

        {/* ピッカーパネル（編成から読み込み） */}
        {activePicker === 'formation' && (
          <div className="cmp-picker-panel">
            <div className="cmp-picker-head">
              <input
                type="text"
                className="search-input"
                style={{ marginBottom: 0, flex: 1 }}
                placeholder="クエスト名・カテゴリ・キャラ名で編成を検索..."
                value={formationSearch}
                onChange={(e) => setFormationSearch(e.target.value)}
                autoFocus
              />
              <button
                type="button"
                className="cmp-picker-close"
                onClick={() => setActivePicker(null)}
              >
                閉じる
              </button>
            </div>
            <div className="cmp-formation-list">
              {formationPickerResults.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  className={`cmp-formation-item ${
                    !q.isVisible ? 'is-hidden' : ''
                  }`}
                  onClick={() => handlePickFormation(q)}
                >
                  <div className="cmp-formation-top">
                    <span className="quest-category-badge">{q.category}</span>
                    <span className="cmp-formation-name">
                      {q.questName}
                      {!q.isVisible && (
                        <span className="char-hidden-tag"> (非表示)</span>
                      )}
                    </span>
                    {q.updatedAt && (
                      <span className="cmp-formation-date">{q.updatedAt}</span>
                    )}
                  </div>
                  <div className="cmp-formation-members">
                    {(q.slots || [])
                      .filter((s) => s.charName)
                      .map((s, idx) => (
                        <span key={idx} className="cmp-formation-member-pill">
                          {s.account ? `[${s.account}] ` : ''}
                          {s.charName}
                        </span>
                      ))}
                  </div>
                </button>
              ))}
              {formationPickerResults.length === 0 && (
                <div className="cmp-picker-empty">
                  該当する編成が見つかりませんでした。
                </div>
              )}
            </div>
          </div>
        )}

        {loadNotice && (
          <div className="cmp-notice-bar">
            <span>ℹ️ {loadNotice}</span>
            <button
              type="button"
              className="cmp-notice-close"
              onClick={() => setLoadNotice('')}
            >
              ✕
            </button>
          </div>
        )}

        {/* シナジー集計バー（2体以上で表示） */}
        {resolvedSlots.length >= 2 && (
          <div className="cmp-synergy-bar">
            <div className="cmp-synergy-row">
              <span className="cmp-synergy-label">一致シナジー</span>
              <div className="cmp-synergy-pills">
                {analysis.hitGroups.list.map((g) => (
                  <span
                    key={`hit-${g.value}`}
                    className={`cmp-syn-pill cmp-match-c${g.colorIdx}`}
                  >
                    撃種: {g.value} ×{g.count}
                  </span>
                ))}
                {analysis.battleGroups.list.map((g) => (
                  <span
                    key={`bt-${g.value}`}
                    className={`cmp-syn-pill cmp-match-c${g.colorIdx}`}
                  >
                    戦型: {g.value} ×{g.count}
                  </span>
                ))}
                {analysis.raceGroups.list.map((g) => (
                  <span
                    key={`rc-${g.value}`}
                    className={`cmp-syn-pill cmp-match-c${g.colorIdx}`}
                  >
                    同族: {g.value} ×{g.count}
                  </span>
                ))}
                {analysis.hitGroups.list.length === 0 &&
                  analysis.battleGroups.list.length === 0 &&
                  analysis.raceGroups.list.length === 0 && (
                    <span className="cmp-syn-none">
                      撃種・戦型・種族の一致なし
                    </span>
                  )}
              </div>
            </div>

            <div className="cmp-synergy-row">
              <span className="cmp-synergy-label">ギミック・役割</span>
              <div className="cmp-synergy-pills">
                {analysis.allGimmicks.map((g) => (
                  <span key={g.id} className="cmp-syn-pill is-all-gimmick">
                    ✅ 全員: {g.label}
                  </span>
                ))}
                {analysis.nearGimmicks.map((g) => (
                  <span
                    key={g.id}
                    className="cmp-syn-pill is-near-gimmick"
                    title={`${g.missingName} のみ非対応`}
                  >
                    ⚡ {g.label} ({g.matchedCount}/{resolvedSlots.length}・抜け:{' '}
                    {g.missingName})
                  </span>
                ))}
                {analysis.supportList.map((r) => (
                  <span key={r.id} className="cmp-syn-pill is-support">
                    {r.label} ×{r.count}
                  </span>
                ))}
                {analysis.allGimmicks.length === 0 &&
                  analysis.nearGimmicks.length === 0 &&
                  analysis.supportList.length === 0 && (
                    <span className="cmp-syn-none">共通ギミックなし</span>
                  )}
              </div>
            </div>

            {(analysis.duplicateFruits.length > 0 ||
              analysis.missingUtilityFruits.length > 0 ||
              analysis.duplicateAccounts.length > 0) && (
              <div className="cmp-synergy-row">
                <span className="cmp-synergy-label">実・垢チェック</span>
                <div className="cmp-synergy-pills">
                  {analysis.duplicateFruits.map((d, i) => (
                    <span key={`df-${i}`} className="cmp-syn-pill is-warn">
                      ⚠️ 実かぶり: {d.label}
                    </span>
                  ))}
                  {analysis.missingUtilityFruits.map((m) => (
                    <span key={m} className="cmp-syn-pill is-missing">
                      💡 {m}
                    </span>
                  ))}
                  {analysis.duplicateAccounts.map((da) => (
                    <span
                      key={`acc-${da.acc}`}
                      className="cmp-syn-pill is-acc-dup"
                    >
                      👤 同一垢: {da.acc} ×{da.count}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* メイン比較テーブル */}
        <div className="cmp-body">
          {resolvedSlots.length === 0 ? (
            <div className="cmp-empty-state">
              <p>比較するキャラがまだ選ばれていません。</p>
              <div className="cmp-empty-actions">
                <button
                  type="button"
                  className="cmp-tool-btn active"
                  onClick={() => setActivePicker('char')}
                >
                  ＋ キャラを検索して追加
                </button>
                <button
                  type="button"
                  className="cmp-tool-btn"
                  onClick={() => setActivePicker('formation')}
                >
                  ⚔️ 登録済みの編成を読み込む
                </button>
              </div>
            </div>
          ) : (
            <div className="cmp-table-scroll">
              <table
                className="cmp-table"
                style={{ '--cmp-col-count': resolvedSlots.length }}
              >
                <thead>
                  <tr>
                    <th className="cmp-sticky-col cmp-corner-cell">
                      <label className="cmp-all-fruits-toggle">
                        <input
                          type="checkbox"
                          checked={showAllAccountsFruits}
                          onChange={(e) =>
                            setShowAllAccountsFruits(e.target.checked)
                          }
                        />
                        全垢の実も表示
                      </label>
                    </th>
                    {resolvedSlots.map((s, idx) => (
                      <th
                        key={s.slotId}
                        className={`cmp-char-th cmp-attr-top-${s.attr}`}
                      >
                        <div className="cmp-char-th-controls">
                          <span className="cmp-slot-tag">{s.slotLabel}</span>
                          <div className="cmp-slot-btns">
                            <button
                              type="button"
                              className="cmp-icon-btn"
                              disabled={idx === 0}
                              onClick={() => onMoveSlot(s.slotId, -1)}
                              title="左へ移動"
                            >
                              ←
                            </button>
                            <button
                              type="button"
                              className="cmp-icon-btn"
                              disabled={idx === resolvedSlots.length - 1}
                              onClick={() => onMoveSlot(s.slotId, 1)}
                              title="右へ移動"
                            >
                              →
                            </button>
                            <button
                              type="button"
                              className="cmp-icon-btn"
                              disabled={!canAddMore}
                              onClick={() => onDuplicateSlot(s.slotId)}
                              title="同じキャラをもう1枠追加"
                            >
                              ＋
                            </button>
                            <button
                              type="button"
                              className="cmp-icon-btn is-remove"
                              onClick={() => onRemoveSlot(s.slotId)}
                              title="この枠を外す"
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        <div className="cmp-char-th-head">
                          <span className={`attr attr-${s.attr}`}>
                            {s.attr}
                          </span>
                          {s.spec.form && (
                            <span
                              className={`char-form-badge compact form-${s.spec.formKey}`}
                            >
                              {s.spec.form}
                            </span>
                          )}
                          <span className="cmp-char-owned-mini">
                            所持{s.character.ownedCount}
                          </span>
                        </div>

                        <div className="cmp-char-th-name">
                          {s.spec.gamewithUrl ? (
                            <a
                              href={s.spec.gamewithUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="cmp-char-name-link"
                              title="GameWithで詳細を見る"
                            >
                              {s.character.name} ↗
                            </a>
                          ) : (
                            s.character.name
                          )}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {/* 撃種 */}
                  <tr>
                    <th className="cmp-sticky-col">撃種</th>
                    {resolvedSlots.map((s) => {
                      const matchColor = analysis.hitGroups.colorMap.get(
                        s.hitType
                      );
                      return (
                        <td key={s.slotId}>
                          {s.hitType ? (
                            <span
                              className={`cmp-val-chip ${
                                s.hitType === '反射'
                                  ? 'is-reflect'
                                  : s.hitType === '貫通'
                                  ? 'is-pierce'
                                  : ''
                              } ${
                                matchColor !== undefined
                                  ? `cmp-match-c${matchColor}`
                                  : ''
                              }`}
                            >
                              {s.hitType}
                            </span>
                          ) : (
                            <span className="cmp-empty-dash">-</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  {/* 戦型 */}
                  <tr>
                    <th className="cmp-sticky-col">戦型</th>
                    {resolvedSlots.map((s) => {
                      const matchColor = analysis.battleGroups.colorMap.get(
                        s.baseBattle
                      );
                      return (
                        <td key={s.slotId}>
                          {s.battleType ? (
                            <span
                              className={`cmp-val-chip ${
                                matchColor !== undefined
                                  ? `cmp-match-c${matchColor}`
                                  : ''
                              }`}
                            >
                              {s.battleType}
                            </span>
                          ) : (
                            <span className="cmp-empty-dash">-</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  {/* 種族 */}
                  <tr>
                    <th className="cmp-sticky-col">種族</th>
                    {resolvedSlots.map((s) => {
                      const matchColor = analysis.raceGroups.colorMap.get(
                        s.race
                      );
                      return (
                        <td key={s.slotId}>
                          {s.race ? (
                            <span
                              className={`cmp-val-chip ${
                                matchColor !== undefined
                                  ? `cmp-match-c${matchColor}`
                                  : ''
                              }`}
                            >
                              {s.race}
                            </span>
                          ) : (
                            <span className="cmp-empty-dash">-</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  {/* 対応ギミック */}
                  <tr>
                    <th className="cmp-sticky-col">対応ギミック</th>
                    {resolvedSlots.map((s) => {
                      const ids = s.spec?.supportedGimmicks || [];
                      return (
                        <td key={s.slotId}>
                          {ids.length > 0 ? (
                            <div className="cmp-pill-wrap">
                              {GIMMICK_FILTERS.filter((g) =>
                                ids.includes(g.id)
                              ).map((g) => (
                                <span
                                  key={g.id}
                                  className={`cmp-gimmick-chip ${
                                    analysis.allGimmickIds.has(g.id)
                                      ? 'is-common'
                                      : analysis.nearGimmickIds.has(g.id)
                                      ? 'is-near'
                                      : ''
                                  }`}
                                >
                                  {g.label}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="cmp-empty-dash">
                              {s.spec.hasSpec ? 'なし' : '未登録'}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  {/* コネクトスキル＆条件自動チェック */}
                  {hasAnyConnect && (
                    <tr>
                      <th className="cmp-sticky-col">
                        コネクト
                        {resolvedSlots.length > 4 && (
                          <div className="cmp-th-sub">({resolvedSlots.length}体基準)</div>
                        )}
                      </th>
                      {resolvedSlots.map((s, idx) => {
                        const conn = s.spec?.connect;
                        const check = analysis.connectChecks[idx];
                        const hasConn =
                          conn && (conn.skills?.length > 0 || conn.condition);
                        return (
                          <td key={s.slotId}>
                            {hasConn ? (
                              <div className="cmp-connect-cell">
                                {conn.skills?.length > 0 && (
                                  <div className="cmp-pill-wrap">
                                    {conn.skills.map((tok, i) => (
                                      <span
                                        key={`${tok.raw}-${i}`}
                                        className={`spec-ability-pill cmp-sm-pill cat-${tok.category} ${
                                          tok.isSuper ? 'is-super' : ''
                                        }`}
                                      >
                                        {tok.display}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {conn.condition && (
                                  <div className="cmp-connect-cond-box">
                                    {check && (
                                      <span
                                        className={`cmp-connect-status is-${check.status}`}
                                      >
                                        {check.status === 'ok'
                                          ? '✅ 達成'
                                          : check.status === 'ng'
                                          ? '⚠️ 不足'
                                          : 'ℹ️ 要確認'}
                                        {check.detail ? ` (${check.detail})` : ''}
                                      </span>
                                    )}
                                    <div className="cmp-connect-cond-text">
                                      {conn.condition}
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="cmp-empty-dash">-</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  )}

                  {/* 出撃アカウント仮選択 ＆ わくわくの実（改行＝個体別に展開） */}
                  <tr>
                    <th className="cmp-sticky-col">出撃垢・実</th>
                    {resolvedSlots.map((s) => {
                      const dupSet = analysis.duplicateFruitKeysBySlot.get(
                        s.slotId
                      );
                      return (
                        <td key={s.slotId}>
                          {s.accountOptions.length > 0 ? (
                            <div className="cmp-acc-fruit-box">
                              <select
                                className="cmp-acc-select"
                                value={s.selectedOptionValue}
                                onChange={(e) =>
                                  onChangeAccount(s.slotId, e.target.value)
                                }
                              >
                                <option value="">アカウント未選択</option>
                                {s.accountOptions.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>

                              {s.selectedOptionValue && (
                                <div className="cmp-selected-fruits">
                                  {s.selectedFruitTokens.length > 0 ? (
                                    s.selectedFruitTokens.map((tok, tIdx) => {
                                      const isDup =
                                        dupSet && dupSet.has(tok.key);
                                      return (
                                        <span
                                          key={`${tok.raw}-${tIdx}`}
                                          className={`cmp-fruit-chip ${
                                            isDup ? 'is-dup' : ''
                                          }`}
                                          title={
                                            isDup
                                              ? '他枠と重複している実です'
                                              : undefined
                                          }
                                        >
                                          {isDup ? '⚠️ ' : ''}
                                          {tok.label}
                                        </span>
                                      );
                                    })
                                  ) : (
                                    <span className="cmp-empty-dash">
                                      （未厳選）
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="cmp-empty-dash">未所持</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  {/* フル表示時の詳細スペック行 */}
                  {viewMode === 'full' && (
                    <>
                      <tr>
                        <th className="cmp-sticky-col">アビリティ</th>
                        {resolvedSlots.map((s) => (
                          <td key={s.slotId}>
                            {s.spec.abilities?.length > 0 ? (
                              <div className="cmp-pill-wrap">
                                {s.spec.abilities.map((tok, i) => (
                                  <span
                                    key={`${tok.raw}-${i}`}
                                    className={`spec-ability-pill cmp-sm-pill cat-${tok.category} ${
                                      tok.isSuper ? 'is-super' : ''
                                    }`}
                                  >
                                    {tok.display}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="cmp-empty-dash">-</span>
                            )}
                          </td>
                        ))}
                      </tr>

                      <tr>
                        <th className="cmp-sticky-col">ゲージ</th>
                        {resolvedSlots.map((s) => (
                          <td key={s.slotId}>
                            {s.spec.gauges?.length > 0 ? (
                              <div className="cmp-pill-wrap">
                                {s.spec.gauges.map((tok, i) => (
                                  <span
                                    key={`${tok.raw}-${i}`}
                                    className={`spec-ability-pill cmp-sm-pill cat-${tok.category} ${
                                      tok.isSuper ? 'is-super' : ''
                                    }`}
                                  >
                                    {tok.display}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="cmp-empty-dash">-</span>
                            )}
                          </td>
                        ))}
                      </tr>

                      {hasAnyShin && (
                        <tr>
                          <th className="cmp-sticky-col">ショット / アシスト</th>
                          {resolvedSlots.map((s) => (
                            <td key={s.slotId}>
                              {s.spec.shotSkill || s.spec.assistSkill ? (
                                <div className="cmp-shin-box">
                                  {s.spec.shotSkill && (
                                    <div className="cmp-shin-line">
                                      <span className="spec-row-label is-shot cmp-mini-lbl">
                                        ショット
                                      </span>
                                      <span>{s.spec.shotSkill}</span>
                                    </div>
                                  )}
                                  {s.spec.assistSkill && (
                                    <div className="cmp-shin-line">
                                      <span className="spec-row-label is-assist cmp-mini-lbl">
                                        アシスト
                                      </span>
                                      <span>{s.spec.assistSkill}</span>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="cmp-empty-dash">-</span>
                              )}
                            </td>
                          ))}
                        </tr>
                      )}

                      <tr>
                        <th className="cmp-sticky-col">SS</th>
                        {resolvedSlots.map((s) => (
                          <td key={s.slotId}>
                            {s.spec.ss && (s.spec.ss.turn || s.spec.ss.desc) ? (
                              <div className="cmp-ss-box">
                                {s.spec.ss.turn && (
                                  <span className="spec-ss-turn-badge cmp-ss-turn">
                                    ⏱ {s.spec.ss.turn}
                                  </span>
                                )}
                                <div className="cmp-ss-desc">
                                  {s.spec.ss.desc}
                                </div>
                              </div>
                            ) : (
                              <span className="cmp-empty-dash">-</span>
                            )}
                          </td>
                        ))}
                      </tr>

                      <tr>
                        <th className="cmp-sticky-col">友情コンボ</th>
                        {resolvedSlots.map((s) => (
                          <td key={s.slotId}>
                            {s.spec.friendship?.name ||
                            s.spec.subFriendship?.name ? (
                              <div className="cmp-friend-box">
                                {s.spec.friendship?.name && (
                                  <div className="cmp-friend-line">
                                    <span className="cmp-friend-tag is-main">
                                      主
                                    </span>
                                    {s.spec.friendship.attr && (
                                      <span
                                        className={`spec-friendship-orb cmp-mini-orb f-attr-${s.spec.friendship.attr}`}
                                      >
                                        {s.spec.friendship.attr}
                                      </span>
                                    )}
                                    <span>{s.spec.friendship.name}</span>
                                  </div>
                                )}
                                {s.spec.subFriendship?.name && (
                                  <div className="cmp-friend-line">
                                    <span className="cmp-friend-tag is-sub">
                                      副
                                    </span>
                                    {s.spec.subFriendship.attr && (
                                      <span
                                        className={`spec-friendship-orb cmp-mini-orb f-attr-${s.spec.subFriendship.attr}`}
                                      >
                                        {s.spec.subFriendship.attr}
                                      </span>
                                    )}
                                    <span>{s.spec.subFriendship.name}</span>
                                  </div>
                                )}
                                {s.supportRoles.length > 0 && (
                                  <div className="cmp-friend-roles">
                                    {s.supportRoles.map((r) => (
                                      <span
                                        key={r.id}
                                        className="cmp-role-badge"
                                      >
                                        {r.label}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="cmp-empty-dash">-</span>
                            )}
                          </td>
                        ))}
                      </tr>

                      <tr>
                        <th className="cmp-sticky-col">ラックスキル</th>
                        {resolvedSlots.map((s) => (
                          <td key={s.slotId}>
                            {s.spec.luckSkill ? (
                              <span className="cmp-luck-text">
                                {getLuckSkillIcon(s.spec.luckSkill)}{' '}
                                {s.spec.luckSkill}
                              </span>
                            ) : (
                              <span className="cmp-empty-dash">-</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    </>
                  )}

                  {/* オプション：全所持アカウントの実一覧（改行維持） */}
                  {showAllAccountsFruits && (
                    <tr>
                      <th className="cmp-sticky-col">全所持垢の実</th>
                      {resolvedSlots.map((s) => (
                        <td key={s.slotId}>
                          {s.ownedFruitEntries.length > 0 ? (
                            <div className="cmp-all-fruits-list">
                              {s.ownedFruitEntries.map((ent) => (
                                <div
                                  key={ent.accName}
                                  className={`cmp-all-fruit-row ${
                                    ent.accName === s.selectedAccountName
                                      ? 'is-selected'
                                      : ''
                                  }`}
                                >
                                  <span className="cmp-all-fruit-acc">
                                    {ent.accName}
                                  </span>
                                  <span className="cmp-all-fruit-txt">
                                    {ent.rawText || '（未厳選）'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="cmp-empty-dash">未所持</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* フッター */}
        <div className="sch-modal-footer cmp-footer">
          <span className="cmp-footer-hint">
            💡 同じ色を付けた撃種・戦型・種族は2体以上一致しています（超戦型も同一戦型として集計）
          </span>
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