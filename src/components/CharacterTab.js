// キャラタブ（所持一覧・性能絞り込み・キャラ詳細モーダル・横並び性能比較・お気に入り）

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { parseFormationQuests, detectFallbackAttr } from './FormationTab';
import {
  matchesMultiSearch,
  hasEffectiveSearchQuery,
} from '../utils/searchHelper';
import {
  GIMMICK_FILTERS,
  HIT_TYPE_OPTIONS,
  BATTLE_TYPE_OPTIONS,
  FORM_FILTER_OPTIONS,
  buildSpecColMap,
  parseCharaSpecFromRow,
  matchesSelectedGimmicks,
  matchesBattleType,
  getLuckSkillIcon,
} from '../utils/charaSpecHelper';
import FilterAccordion from './FilterAccordion';
import CharacterCompareModal, {
  MAX_COMPARE_SLOTS,
  splitFruitLines,
} from './CharacterCompareModal';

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

const UNREGISTERED_RACE_LABEL = '(未登録)';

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

function getCharUniqueKey(char) {
  return `${String(char?.no ?? '').trim()}__${String(char?.name || '').trim()}`;
}

// お気に入り共通キー（図鑑No.を優先し、空ならキャラ名）
export function getCharFavKey(no, name = '') {
  const noStr = no !== null && no !== undefined ? String(no).trim() : '';
  if (noStr) return noStr;
  return String(name || '').trim();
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

  const headers = (data[0] || []).map((h) =>
    h !== null && h !== undefined ? String(h).trim() : ''
  );
  const bikoIndex = headers.indexOf('備考');
  const shojiIndex = headers.indexOf('所持数');
  const checkStartCol = bikoIndex !== -1 ? bikoIndex + 1 : 7;
  const checkEndCol = shojiIndex !== -1 ? shojiIndex - 1 : headers.length - 2;
  const specColMap = buildSpecColMap(headers, shojiIndex);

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

    const spec = parseCharaSpecFromRow(row, specColMap);
    const raceType = spec.race || UNREGISTERED_RACE_LABEL;

    characters.push({
      rIdx,
      no: row[0],
      attr: charAttr,
      name: charName,
      gachaType,
      gacha: row[5] ? row[5].toString().trim() : '-',
      raceType,
      rawNote,
      note: rawNote || '-',
      ownedCount: ownedAccounts.length,
      ownedAccounts,
      accountStates,
      spec,
    });
  }

  return { characters, accountColumns };
}

// アビリティピル一覧レンダラ
function AbilityPillList({ tokens }) {
  if (!tokens || tokens.length === 0) return null;
  return (
    <div className="spec-ability-pills">
      {tokens.map((tok, idx) => (
        <span
          key={`${tok.raw}-${idx}`}
          className={`spec-ability-pill cat-${tok.category} ${
            tok.isSuper ? 'is-super' : ''
          }`}
          title={tok.isConverted ? `略称: ${tok.raw}` : undefined}
        >
          {tok.display}
        </span>
      ))}
    </div>
  );
}

// 友情コンボ1枠カード
function FriendshipItem({ label, item, isSub = false }) {
  if (!item || !item.name) return null;
  const attrClass = item.attr ? `f-attr-${item.attr}` : 'f-attr-無';
  return (
    <div className={`spec-friendship-box ${isSub ? 'is-sub' : ''}`}>
      <span className={`spec-row-label ${isSub ? 'is-sub' : 'is-main'}`}>
        {label}
      </span>
      <div className="spec-friendship-value">
        {item.attr && (
          <span className={`spec-friendship-orb ${attrClass}`}>
            {item.attr}
          </span>
        )}
        <span className="spec-friendship-name">{item.name}</span>
      </div>
    </div>
  );
}

// キャラ詳細モーダル（キャラタブ＆全ページ検索モーダル＆ホームピン留めで使用）
export function CharacterDetailModal({
  character,
  wakuData = null,
  formationData = null,
  wakuLookup: externalWakuLookup = null,
  parsedFormations: externalParsedFormations = null,
  favoriteCharSet = null,
  onToggleFavorite = null,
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
      };
    });

    // 同名キャラ（例：オリジナル vs コラボ）の誤爆防止用アカウント照合
    const knownAccountSet = new Set(
      (character.accountStates || []).map((a) => normalizeName(a.name))
    );
    const ownedAccountSet = new Set(
      (character.ownedAccounts || []).map((acc) => normalizeName(acc))
    );

    const usedQuests = [];
    activeParsedFormations.forEach((q) => {
      const annotatedSlots = (q.slots || [])
        .filter((s) => s.charName || s.account || s.fruits || s.crest)
        .map((s) => {
          const isMatchedName = isSameCharForFormation(
            s.charName,
            character.name
          );
          const slotAcc = normalizeName(s.account);
          const isAccMismatch =
            slotAcc &&
            knownAccountSet.has(slotAcc) &&
            !ownedAccountSet.has(slotAcc);
          return {
            ...s,
            isTargetChar: Boolean(isMatchedName && !isAccMismatch),
          };
        });

      if (annotatedSlots.some((s) => s.isTargetChar)) {
        usedQuests.push({
          id: q.id,
          category: q.category,
          questName: q.questName,
          attr: q.attr || detectFallbackAttr(q.questName, q.slots),
          isVisible: q.isVisible,
          guardian: q.guardian || q.guardianBeast || q.shugoju || '',
          updatedAt: q.updatedAt || q.date || '',
          guideLinks: Array.isArray(q.guideLinks) ? q.guideLinks : [],
          slots: annotatedSlots,
        });
      }
    });

    const spec = character.spec || { hasSpec: false };
    const searchQuery = `モンスト ${character.name} 評価 gamewith`;
    const fallbackSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(
      searchQuery
    )}`;
    const hasDirectGamewithUrl = Boolean(spec.gamewithUrl);
    const performanceSearchUrl = hasDirectGamewithUrl
      ? spec.gamewithUrl
      : fallbackSearchUrl;

    return {
      ...character,
      spec,
      hasWakuRow: Boolean(fruitsMap),
      ownedFruitEntries,
      usedQuests,
      hasDirectGamewithUrl,
      performanceSearchUrl,
    };
  }, [character, activeWakuLookup, activeParsedFormations]);

  if (!detail) return null;

  const { spec } = detail;
  const hitTypeClass =
    spec.hitType === '反射'
      ? 'is-reflect'
      : spec.hitType === '貫通'
      ? 'is-pierce'
      : '';
  const favKey = getCharFavKey(detail.no, detail.name);
  const isFav = Boolean(favoriteCharSet && favoriteCharSet.has(favKey));

  return (
    <div className="char-modal-overlay" onClick={onClose}>
      <div
        className={`char-modal char-modal-spec-ready char-modal-theme-${detail.attr}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 属性カラー ヒーローヘッダー（画像なし特化デザイン） */}
        <div className={`char-modal-hero hero-attr-${detail.attr}`}>
          <div className="char-modal-hero-top">
            <div className="char-modal-hero-left">
              <div className={`char-emblem emblem-${detail.attr}`}>
                <span className="char-emblem-kanji">{detail.attr}</span>
                {spec.hitType && (
                  <span className={`char-emblem-hit ${hitTypeClass}`}>
                    {spec.hitType}
                  </span>
                )}
              </div>

              <div className="char-modal-hero-titles">
                <div className="char-modal-hero-sub">
                  <span className="char-hero-no">No.{detail.no}</span>
                  {spec.form && (
                    <span className={`char-form-badge form-${spec.formKey}`}>
                      {spec.form}
                    </span>
                  )}
                  <span className="char-hero-owned">
                    所持 <strong>{detail.ownedCount}</strong> 体
                  </span>
                </div>
                <h3 className="char-modal-title">{detail.name}</h3>
              </div>
            </div>

            <div className="modal-header-actions">
              {onToggleFavorite && (
                <button
                  type="button"
                  className={`fav-star-btn modal-star ${isFav ? 'active' : ''}`}
                  onClick={() => onToggleFavorite('char', favKey, !isFav)}
                  title={isFav ? 'お気に入りを解除' : 'お気に入りに登録'}
                  aria-label={isFav ? 'お気に入りを解除' : 'お気に入りに登録'}
                >
                  {isFav ? '★' : '☆'}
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

          {/* 撃種・戦型・種族 ＆ メタチップ */}
          <div className="char-modal-chip-strip">
            {spec.hitType && (
              <span className={`spec-type-chip ${hitTypeClass}`}>
                {spec.hitType}
              </span>
            )}
            {spec.battleType && (
              <span className="spec-type-chip is-battle">{spec.battleType}</span>
            )}
            {spec.race && (
              <span className="spec-type-chip is-race">{spec.race}</span>
            )}
            <span className="char-meta-pill">ガチャ: {detail.gacha}</span>
            {detail.note !== '-' && (
              <span className="char-meta-pill">備考: {detail.note}</span>
            )}
          </div>
        </div>

        <div className="char-modal-body">
          {/* 1. キャラクター性能（Y〜AJ列） */}
          <div className="char-modal-section">
            <div className="char-modal-section-head">
              <h4 className="char-modal-section-title">⚡ キャラクター性能</h4>
              <a
                href={detail.performanceSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="char-perf-mini-link"
              >
                {detail.hasDirectGamewithUrl
                  ? '📖 GameWithで詳細を見る ↗'
                  : '🔎 GameWithで検索 ↗'}
              </a>
            </div>

            {!spec.hasSpec ? (
              <div className="char-modal-empty">
                性能データは未登録です（キャラシートのY〜AJ列に登録するとここに表示されます）
              </div>
            ) : (
              <div className="spec-panel">
                {/* アビリティ / ゲージ / コネクト */}
                {(spec.abilities.length > 0 ||
                  spec.gauges.length > 0 ||
                  spec.connect.skills.length > 0 ||
                  spec.connect.condition) && (
                  <div className="spec-card">
                    {spec.abilities.length > 0 && (
                      <div className="spec-card-row">
                        <span className="spec-row-label is-abi">アビリティ</span>
                        <AbilityPillList tokens={spec.abilities} />
                      </div>
                    )}

                    {spec.gauges.length > 0 && (
                      <div className="spec-card-row">
                        <span className="spec-row-label is-gauge">ゲージ</span>
                        <AbilityPillList tokens={spec.gauges} />
                      </div>
                    )}

                    {(spec.connect.skills.length > 0 ||
                      spec.connect.condition) && (
                      <div className="spec-card-row is-connect-row">
                        <span className="spec-row-label is-connect">
                          コネクト
                        </span>
                        <div className="spec-connect-body">
                          <AbilityPillList tokens={spec.connect.skills} />
                          {spec.connect.condition && (
                            <div className="spec-connect-cond">
                              <span className="spec-cond-tag">条件</span>
                              <span>{spec.connect.condition}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 真獣神化専用：ショットスキル / アシストスキル */}
                {(spec.shotSkill || spec.assistSkill) && (
                  <div className="spec-card is-shin-card">
                    {spec.shotSkill && (
                      <div className="spec-card-row">
                        <span className="spec-row-label is-shot">ショット</span>
                        <div className="spec-skill-text">{spec.shotSkill}</div>
                      </div>
                    )}
                    {spec.assistSkill && (
                      <div className="spec-card-row">
                        <span className="spec-row-label is-assist">
                          アシスト
                        </span>
                        <div className="spec-skill-text">
                          {spec.assistSkill}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ストライクショット */}
                {spec.ss && (spec.ss.desc || spec.ss.turn) && (
                  <div className="spec-card is-ss-card">
                    <div className="spec-ss-head">
                      <span className="spec-row-label is-ss">SS</span>
                      {spec.ss.turn && (
                        <span className="spec-ss-turn-badge">
                          ⏱ {spec.ss.turn}
                        </span>
                      )}
                    </div>
                    <div className="spec-ss-desc">{spec.ss.desc}</div>
                  </div>
                )}

                {/* 友情コンボ ＆ ラックスキル */}
                {(spec.friendship.name ||
                  spec.subFriendship.name ||
                  spec.luckSkill) && (
                  <div className="spec-bottom-grid">
                    <FriendshipItem label="友情" item={spec.friendship} />
                    <FriendshipItem
                      label="サブ"
                      item={spec.subFriendship}
                      isSub
                    />
                    {spec.luckSkill && (
                      <div className="spec-luck-box">
                        <span className="spec-row-label is-luck">ラック</span>
                        <span className="spec-luck-value">
                          {getLuckSkillIcon(spec.luckSkill)} {spec.luckSkill}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. わくわくの実 厳選状況 */}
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
                        !entry.text ? 'is-empty' : ''
                      }`}
                    >
                      {entry.text || '（未厳選）'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. 使用中の編成（編成シート逆引き・パーティ全員表示＋攻略リンク） */}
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
                      <div className="char-used-quest-title-wrap">
                        <span className="quest-category-badge">
                          {q.category}
                        </span>
                        <span className="char-used-quest-name">
                          {q.questName}
                          {!q.isVisible && (
                            <span className="char-hidden-tag"> (非表示)</span>
                          )}
                        </span>
                      </div>
                      {(q.guardian || q.updatedAt) && (
                        <div className="char-used-quest-meta">
                          {q.guardian && (
                            <span className="char-used-guardian-badge">
                              守護獣: {q.guardian}
                            </span>
                          )}
                          {q.updatedAt && (
                            <span className="char-used-date">
                              {q.updatedAt}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="char-used-slots">
                      {q.slots.map((slot, sIdx) => (
                        <div
                          key={sIdx}
                          className={`char-used-slot-line ${
                            slot.isTargetChar ? 'is-target-char' : ''
                          }`}
                        >
                          <span className="slot-number">{slot.slotLabel}</span>
                          <span
                            className={`slot-account ${
                              slot.account ? 'active' : 'empty'
                            }`}
                          >
                            {slot.account || '-'}
                          </span>
                          <span
                            className={`char-used-slot-name ${
                              slot.isTargetChar ? 'is-target' : ''
                            }`}
                          >
                            {slot.charName || '-'}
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

                    {q.guideLinks && q.guideLinks.length > 0 && (
                      <div className="quest-guide-links">
                        {q.guideLinks.map((link, lIdx) => (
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
  favoriteCharSet = null,
  onToggleFavorite = null,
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

  const raceOptions = useMemo(() => {
    const uniqueRaces = new Set();
    allCharacters.forEach((c) => uniqueRaces.add(c.raceType));
    return Array.from(uniqueRaces).sort((a, b) => {
      if (a === UNREGISTERED_RACE_LABEL) return 1;
      if (b === UNREGISTERED_RACE_LABEL) return -1;
      return a.localeCompare(b, 'ja');
    });
  }, [allCharacters]);

  const [searchTerm, setSearchTerm] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [filterAttr, setFilterAttr] = useState('すべて');
  const [filterHitType, setFilterHitType] = useState('すべて');
  const [filterBattleType, setFilterBattleType] = useState('すべて');
  const [filterForm, setFilterForm] = useState('すべて');
  const [filterGimmicks, setFilterGimmicks] = useState([]);
  const [filterAccounts, setFilterAccounts] = useState([]);
  const [selectedGachas, setSelectedGachas] = useState(() => gachaOptions);
  const [selectedRaces, setSelectedRaces] = useState(() => raceOptions);
  const [isGachaMenuOpen, setIsGachaMenuOpen] = useState(false);
  const [isRaceMenuOpen, setIsRaceMenuOpen] = useState(false);
  const [isTwoCol, setIsTwoCol] = useState(true);
  const [selectedChar, setSelectedChar] = useState(null);

  // 横並び比較スロット状態（最大8枠・同キャラ複製可）
  const [compareSlots, setCompareSlots] = useState([]);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const nextSlotSeqRef = useRef(1);

  const gachaDropdownRef = useRef(null);
  const raceDropdownRef = useRef(null);
  const lastAppliedNonceRef = useRef(null);

  useEffect(() => {
    setSelectedGachas(gachaOptions);
  }, [gachaOptions]);

  useEffect(() => {
    setSelectedRaces(raceOptions);
  }, [raceOptions]);

  // 全ページ検索・ホームお気に入り枠からの引き継ぎ
  useEffect(() => {
    if (!initialSearch || (!initialSearch.query && !initialSearch.favOnly)) {
      return;
    }
    if (lastAppliedNonceRef.current === initialSearch.nonce) return;
    lastAppliedNonceRef.current = initialSearch.nonce;
    setSearchTerm(initialSearch.query || '');
    setFavOnly(Boolean(initialSearch.favOnly));
    setFilterAttr('すべて');
    setFilterHitType('すべて');
    setFilterBattleType('すべて');
    setFilterForm('すべて');
    setFilterGimmicks([]);
    setFilterAccounts([]);
    setSelectedGachas(gachaOptions);
    setSelectedRaces(raceOptions);
    setIsGachaMenuOpen(false);
    setIsRaceMenuOpen(false);
  }, [initialSearch, gachaOptions, raceOptions]);

  // ESCキー・外側クリックでガチャ／種族ドロップダウンを閉じる
  useEffect(() => {
    if (!isGachaMenuOpen && !isRaceMenuOpen) return;
    const handleClickOutside = (e) => {
      if (
        isGachaMenuOpen &&
        gachaDropdownRef.current &&
        !gachaDropdownRef.current.contains(e.target)
      ) {
        setIsGachaMenuOpen(false);
      }
      if (
        isRaceMenuOpen &&
        raceDropdownRef.current &&
        !raceDropdownRef.current.contains(e.target)
      ) {
        setIsRaceMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsGachaMenuOpen(false);
        setIsRaceMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isGachaMenuOpen, isRaceMenuOpen]);

  // 実シート＆編成シートを事前構築（モーダル表示を高速化）
  const wakuLookup = useMemo(() => buildWakuLookup(wakuData), [wakuData]);
  const parsedFormations = useMemo(
    () => parseFormationQuests(formationData),
    [formationData]
  );

  // 最新キャラ配列から比較スロットの実体を引き直す
  const charByKey = useMemo(() => {
    const map = new Map();
    allCharacters.forEach((c) => map.set(getCharUniqueKey(c), c));
    return map;
  }, [allCharacters]);

  const activeCompareSlots = useMemo(() => {
    return compareSlots
      .map((s) => {
        const liveChar = charByKey.get(s.charKey) || s.character;
        if (!liveChar) return null;
        return { ...s, character: liveChar };
      })
      .filter(Boolean);
  }, [compareSlots, charByKey]);

  const compareCountByCharKey = useMemo(() => {
    const map = new Map();
    activeCompareSlots.forEach((s) => {
      map.set(s.charKey, (map.get(s.charKey) || 0) + 1);
    });
    return map;
  }, [activeCompareSlots]);

  // 未使用の所持アカウントを優先し、複数体所持時は編成の実と一致する個体を選ぶ
  const pickDefaultAccount = (
    char,
    existingSlots,
    preferredAcc = '',
    preferredFruits = ''
  ) => {
    const owned = char?.ownedAccounts || [];
    if (owned.length === 0) return '';

    let pickedAcc = '';
    if (preferredAcc) {
      pickedAcc =
        owned.find(
          (acc) => normalizeName(acc) === normalizeName(preferredAcc)
        ) || '';
    }
    if (!pickedAcc) {
      const used = new Set(
        existingSlots
          .map((s) => String(s.selectedAccount || '').split('::')[0])
          .filter(Boolean)
      );
      pickedAcc = owned.find((acc) => !used.has(acc)) || owned[0];
    }

    const noKey = String(char?.no || '').trim();
    const nameKey = normalizeName(char?.name);
    const fruitsMap =
      (noKey && wakuLookup.byNo.get(noKey)) ||
      (nameKey && wakuLookup.byName.get(nameKey)) ||
      null;
    const rawFruitText = fruitsMap ? fruitsMap[pickedAcc] || '' : '';
    const lines = splitFruitLines(rawFruitText);

    if (lines.length <= 1) return pickedAcc;

    // 複数行ある場合、編成で指定された実と最も一致数が多い行を選ぶ
    const targetTokens = String(preferredFruits || '')
      .split(/[\s\u3000,、/／・]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (targetTokens.length === 0) return `${pickedAcc}::0`;

    let bestIdx = 0;
    let bestScore = -1;
    lines.forEach((line, idx) => {
      const score = targetTokens.filter((tok) => line.includes(tok)).length;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });
    return `${pickedAcc}::${bestIdx}`;
  };

  const handleAddCompareChar = (char, preferredAcc = '') => {
    setCompareSlots((prev) => {
      if (prev.length >= MAX_COMPARE_SLOTS) return prev;
      const slotId = `cmp-${nextSlotSeqRef.current++}`;
      return [
        ...prev,
        {
          slotId,
          charKey: getCharUniqueKey(char),
          character: char,
          selectedAccount: pickDefaultAccount(char, prev, preferredAcc),
        },
      ];
    });
  };

  // 一覧カード上の「比較」ボタン（未選択なら追加・選択済みなら解除）
  const handleToggleCompareFromCard = (e, char) => {
    e.stopPropagation();
    const key = getCharUniqueKey(char);
    setCompareSlots((prev) => {
      if (prev.some((s) => s.charKey === key)) {
        return prev.filter((s) => s.charKey !== key);
      }
      if (prev.length >= MAX_COMPARE_SLOTS) return prev;
      const slotId = `cmp-${nextSlotSeqRef.current++}`;
      return [
        ...prev,
        {
          slotId,
          charKey: key,
          character: char,
          selectedAccount: pickDefaultAccount(char, prev),
        },
      ];
    });
  };

  const handleRemoveCompareSlot = (slotId) => {
    setCompareSlots((prev) => prev.filter((s) => s.slotId !== slotId));
  };

  const handleMoveCompareSlot = (slotId, direction) => {
    setCompareSlots((prev) => {
      const idx = prev.findIndex((s) => s.slotId === slotId);
      if (idx === -1) return prev;
      const nextIdx = idx + direction;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handleDuplicateCompareSlot = (slotId) => {
    setCompareSlots((prev) => {
      if (prev.length >= MAX_COMPARE_SLOTS) return prev;
      const idx = prev.findIndex((s) => s.slotId === slotId);
      if (idx === -1) return prev;
      const src = prev[idx];
      const liveChar = charByKey.get(src.charKey) || src.character;
      const newSlot = {
        slotId: `cmp-${nextSlotSeqRef.current++}`,
        charKey: src.charKey,
        character: liveChar,
        selectedAccount: pickDefaultAccount(liveChar, prev),
      };
      const copy = [...prev];
      copy.splice(idx + 1, 0, newSlot);
      return copy;
    });
  };

  const handleChangeCompareAccount = (slotId, accountName) => {
    setCompareSlots((prev) =>
      prev.map((s) =>
        s.slotId === slotId ? { ...s, selectedAccount: accountName } : s
      )
    );
  };

  // 登録済み編成（1st〜4th）を比較スロットへ一括読み込み
  const handleLoadFormationIntoCompare = (quest) => {
    const newSlots = [];
    const skippedNames = [];

    (quest?.slots || []).forEach((fSlot) => {
      if (!fSlot.charName || newSlots.length >= MAX_COMPARE_SLOTS) return;

      const candidates = allCharacters.filter((c) =>
        isSameCharForFormation(fSlot.charName, c.name)
      );
      let matched = null;
      if (candidates.length === 1) {
        matched = candidates[0];
      } else if (candidates.length > 1) {
        // 同名キャラがある場合は担当アカウントを所持している方を優先
        const accNorm = normalizeName(fSlot.account);
        matched =
          candidates.find((c) =>
            (c.ownedAccounts || []).some((a) => normalizeName(a) === accNorm)
          ) || candidates[0];
      }

      if (!matched) {
        skippedNames.push(fSlot.charName);
        return;
      }

      newSlots.push({
        slotId: `cmp-${nextSlotSeqRef.current++}`,
        charKey: getCharUniqueKey(matched),
        character: matched,
        selectedAccount: pickDefaultAccount(
          matched,
          newSlots,
          fSlot.account,
          fSlot.fruits
        ),
      });
    });

    if (newSlots.length > 0) {
      setCompareSlots(newSlots);
    }
    return { loadedCount: newSlots.length, skippedNames };
  };

  // カード全体クリック（テキスト選択ドラッグ時は誤爆させない）
  const handleCardClick = (char) => {
    if (typeof window !== 'undefined' && window.getSelection) {
      const selText = window.getSelection().toString();
      if (selText && selText.length > 0) return;
    }
    setSelectedChar(char);
  };

  const toggleGimmick = (gimmickId) => {
    setFilterGimmicks((prev) =>
      prev.includes(gimmickId)
        ? prev.filter((id) => id !== gimmickId)
        : [...prev, gimmickId]
    );
  };

  if (!data) return <div>キャラシートが見つかりません。</div>;

  const hasSearch = hasEffectiveSearchQuery(searchTerm);
  const totalCharCount = allCharacters.length;
  const favCharCount = favoriteCharSet ? favoriteCharSet.size : 0;

  const visibleCharacters = allCharacters.filter((char) => {
    const spec = char.spec || { hasSpec: false, searchText: '' };

    if (favOnly) {
      const fKey = getCharFavKey(char.no, char.name);
      if (!favoriteCharSet || !favoriteCharSet.has(fKey)) return false;
    }
    if (
      hasSearch &&
      !matchesMultiSearch(
        `${char.no || ''} ${char.name} ${char.rawNote} ${char.gachaType} ${
          spec.searchText || ''
        }`,
        searchTerm
      )
    ) {
      return false;
    }
    if (filterAttr !== 'すべて' && char.attr !== filterAttr) return false;
    if (filterHitType !== 'すべて' && spec.hitType !== filterHitType) {
      return false;
    }
    if (!matchesBattleType(spec, filterBattleType)) return false;
    if (filterForm !== 'すべて') {
      if (filterForm === '性能登録済') {
        if (!spec.hasSpec) return false;
      } else if (spec.form !== filterForm) {
        return false;
      }
    }
    if (!matchesSelectedGimmicks(spec, filterGimmicks)) return false;
    if (!selectedGachas.includes(char.gachaType)) return false;
    if (!selectedRaces.includes(char.raceType)) return false;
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
    (favOnly ? 1 : 0) +
    (filterAttr !== 'すべて' ? 1 : 0) +
    (filterHitType !== 'すべて' ? 1 : 0) +
    (filterBattleType !== 'すべて' ? 1 : 0) +
    (filterForm !== 'すべて' ? 1 : 0) +
    (filterGimmicks.length > 0 ? 1 : 0) +
    (gachaOptions.length > 0 && selectedGachas.length !== gachaOptions.length
      ? 1
      : 0) +
    (raceOptions.length > 0 && selectedRaces.length !== raceOptions.length
      ? 1
      : 0) +
    (filterAccounts.length > 0 ? 1 : 0);

  const handleResetFilters = () => {
    setSearchTerm('');
    setFavOnly(false);
    setFilterAttr('すべて');
    setFilterHitType('すべて');
    setFilterBattleType('すべて');
    setFilterForm('すべて');
    setFilterGimmicks([]);
    setSelectedGachas(gachaOptions);
    setSelectedRaces(raceOptions);
    setFilterAccounts([]);
    setIsGachaMenuOpen(false);
    setIsRaceMenuOpen(false);
  };

  return (
    <div
      className={`character-wrapper ${
        activeCompareSlots.length > 0 ? 'has-compare-tray' : ''
      }`}
    >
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
            placeholder="キャラ名・アビ（正式名/略称）・種族・友情・SSで検索（,区切りで複数）..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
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
          <button
            type="button"
            className={`orb-sort-btn cmp-open-top-btn ${
              activeCompareSlots.length > 0 ? 'has-items' : ''
            }`}
            onClick={() => setIsCompareOpen(true)}
            title="選択中のキャラまたは登録済み編成を横並び比較"
          >
            ⚖️ 比較
            {activeCompareSlots.length > 0
              ? ` (${activeCompareSlots.length})`
              : ''}
          </button>
          <button
            type="button"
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

        {/* 撃種 ＆ 戦型フィルタ（同じ行） */}
        <div className="filter-row">
          <span className="filter-label">撃種・戦型:</span>
          <div className="char-spec-filter-group">
            <div className="attr-filters">
              {HIT_TYPE_OPTIONS.map((ht) => (
                <button
                  key={ht}
                  className={`attr-btn char-hit-btn ${
                    ht === '反射'
                      ? 'is-reflect'
                      : ht === '貫通'
                      ? 'is-pierce'
                      : ''
                  } ${filterHitType === ht ? 'active' : ''}`}
                  onClick={() => setFilterHitType(ht)}
                >
                  {ht}
                </button>
              ))}
            </div>
            <span className="char-filter-divider" aria-hidden="true" />
            <div className="attr-filters">
              {BATTLE_TYPE_OPTIONS.map((bt) => (
                <button
                  key={bt}
                  className={`attr-btn char-battle-btn ${
                    bt === 'バランス'
                      ? 'is-balance'
                      : bt === 'パワー'
                      ? 'is-power'
                      : bt === 'スピード'
                      ? 'is-speed'
                      : bt === '砲撃'
                      ? 'is-blast'
                      : ''
                  } ${filterBattleType === bt ? 'active' : ''}`}
                  onClick={() => setFilterBattleType(bt)}
                >
                  {bt}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 進化形態フィルタ */}
        <div className="filter-row">
          <span className="filter-label">形態:</span>
          <div className="attr-filters">
            {FORM_FILTER_OPTIONS.map((fm) => (
              <button
                key={fm}
                className={`attr-btn char-form-filter-btn ${
                  fm === '真獣神化'
                    ? 'is-shin'
                    : fm === '獣神化・改'
                    ? 'is-kai'
                    : fm === '獣神化'
                    ? 'is-jushin'
                    : ''
                } ${filterForm === fm ? 'active' : ''}`}
                onClick={() => setFilterForm(fm)}
              >
                {fm}
              </button>
            ))}
          </div>
        </div>

        {/* 主要ギミック対応フィルタ（モンスト順・AND検索） */}
        <div className="filter-row">
          <div className="account-label-area">
            <span
              className="filter-label"
              style={{ width: 'auto', marginTop: 0 }}
            >
              アビリティ:
            </span>
            {filterGimmicks.length > 0 && (
              <div className="tiny-action-btns">
                <button onClick={() => setFilterGimmicks([])}>クリア</button>
              </div>
            )}
          </div>
          <div className="char-gimmick-filters">
            {GIMMICK_FILTERS.map((g) => {
              const isActive = filterGimmicks.includes(g.id);
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`char-gimmick-btn ${isActive ? 'active' : ''}`}
                  onClick={() => toggleGimmick(g.id)}
                  title={`${g.fullName}対応キャラで絞り込み`}
                >
                  {g.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ガチャ ＆ 種族ドロップダウン */}
        <div className="filter-row" style={{ alignItems: 'center' }}>
          <span className="filter-label" style={{ marginTop: 0 }}>
            ガチャ・種族:
          </span>
          <div className="char-dropdown-group">
            {/* ガチャ選択 */}
            <div className="char-dropdown-wrap" ref={gachaDropdownRef}>
              <button
                type="button"
                className="dropdown-toggle-btn"
                onClick={() => {
                  setIsGachaMenuOpen((prev) => !prev);
                  setIsRaceMenuOpen(false);
                }}
              >
                選択中のガチャ: {selectedGachas.length} / {gachaOptions.length}{' '}
                ▼
              </button>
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

            {/* 種族選択 */}
            <div className="char-dropdown-wrap" ref={raceDropdownRef}>
              <button
                type="button"
                className="dropdown-toggle-btn"
                onClick={() => {
                  setIsRaceMenuOpen((prev) => !prev);
                  setIsGachaMenuOpen(false);
                }}
              >
                選択中の種族: {selectedRaces.length} / {raceOptions.length} ▼
              </button>
              {isRaceMenuOpen && (
                <div className="dropdown-menu">
                  <div className="dropdown-actions">
                    <button onClick={() => setSelectedRaces(raceOptions)}>
                      すべて選択
                    </button>
                    <button onClick={() => setSelectedRaces([])}>クリア</button>
                  </div>
                  <div className="dropdown-list">
                    {raceOptions.map((race) => (
                      <label key={race} className="dropdown-item">
                        <input
                          type="checkbox"
                          checked={selectedRaces.includes(race)}
                          onChange={() => {
                            if (selectedRaces.includes(race))
                              setSelectedRaces(
                                selectedRaces.filter((r) => r !== race)
                              );
                            else setSelectedRaces([...selectedRaces, race]);
                          }}
                        />
                        {race}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <span className="char-result-count">
              表示中: <strong>{visibleCharacters.length}</strong> /{' '}
              {totalCharCount} 体
              <span className="char-tap-hint">（カードタップで性能・厳選）</span>
            </span>
          </div>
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
        {visibleCharacters.map((char) => {
          const spec = char.spec || { hasSpec: false };
          const cKey = getCharUniqueKey(char);
          const favKey = getCharFavKey(char.no, char.name);
          const isFav = Boolean(favoriteCharSet && favoriteCharSet.has(favKey));
          const inCompareCount = compareCountByCharKey.get(cKey) || 0;
          const isInCompare = inCompareCount > 0;
          const isCompareFull =
            !isInCompare && activeCompareSlots.length >= MAX_COMPARE_SLOTS;

          return (
            <div
              key={char.rIdx}
              className={`char-card char-card-clickable char-card-attr-${char.attr} ${
                isInCompare ? 'is-in-compare' : ''
              } ${isFav ? 'is-favorite' : ''}`}
              role="button"
              tabIndex={0}
              title="タップして性能・厳選内容・編成を表示"
              onClick={() => handleCardClick(char)}
              onKeyDown={(e) => {
                if (
                  e.target === e.currentTarget &&
                  (e.key === 'Enter' || e.key === ' ')
                ) {
                  e.preventDefault();
                  setSelectedChar(char);
                }
              }}
            >
              <div className="char-card-header">
                <div className="char-info">
                  <span className="char-no">No.{char.no}</span>
                  <span className={`attr attr-${char.attr}`}>{char.attr}</span>
                  {spec.form && (
                    <span
                      className={`char-form-badge compact form-${spec.formKey}`}
                    >
                      {spec.form}
                    </span>
                  )}
                  <span className="char-name char-name-inline">
                    {char.name}
                    <span className="char-name-chevron">›</span>
                  </span>
                </div>
                <div className="char-header-right">
                  {onToggleFavorite && (
                    <button
                      type="button"
                      className={`fav-star-btn ${isFav ? 'active' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite('char', favKey, !isFav);
                      }}
                      title={isFav ? 'お気に入りを解除' : 'お気に入りに登録'}
                      aria-label={
                        isFav ? 'お気に入りを解除' : 'お気に入りに登録'
                      }
                    >
                      {isFav ? '★' : '☆'}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`char-compare-toggle-btn ${
                      isInCompare ? 'active' : ''
                    }`}
                    disabled={isCompareFull}
                    onClick={(e) => handleToggleCompareFromCard(e, char)}
                    title={
                      isInCompare
                        ? '比較リストから外す'
                        : isCompareFull
                        ? `比較は最大${MAX_COMPARE_SLOTS}体までです`
                        : '比較リストへ追加'
                    }
                  >
                    {isInCompare
                      ? `✓ 比較中${inCompareCount > 1 ? `×${inCompareCount}` : ''}`
                      : '＋ 比較'}
                  </button>
                  <div className="char-count">
                    所持 <span className="count-number">{char.ownedCount}</span>{' '}
                    体
                  </div>
                </div>
              </div>

              <div className="char-meta">
                <span>ガチャ: {char.gacha}</span>
                {char.note !== '-' && <span> | 備考: {char.note}</span>}
                {spec.hasSpec && (
                  <span className="char-card-type-meta">
                    {' | '}
                    {[spec.hitType, spec.battleType, spec.race]
                      .filter(Boolean)
                      .join(' / ')}
                  </span>
                )}
              </div>

              {spec.hasSpec && spec.supportedGimmickLabels.length > 0 && (
                <div className="char-card-gimmicks">
                  {spec.supportedGimmickLabels.map((lbl) => (
                    <span key={lbl} className="char-card-gimmick-chip">
                      {lbl}
                    </span>
                  ))}
                </div>
              )}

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
          );
        })}
      </div>

      {/* 下部フローティング比較トレイ */}
      {activeCompareSlots.length > 0 && (
        <div className="cmp-tray">
          <div className="cmp-tray-chips">
            <span className="cmp-tray-count">
              ⚖️ {activeCompareSlots.length}/{MAX_COMPARE_SLOTS}
            </span>
            {activeCompareSlots.map((s) => (
              <span key={s.slotId} className="cmp-tray-chip">
                <span
                  className={`advent-attr-dot attr-dot-${s.character.attr}`}
                />
                <span className="cmp-tray-chip-name">{s.character.name}</span>
                <button
                  type="button"
                  className="cmp-tray-chip-x"
                  onClick={() => handleRemoveCompareSlot(s.slotId)}
                  aria-label={`${s.character.name}を外す`}
                >
                  ✕
                </button>
              </span>
            ))}
          </div>

          <div className="cmp-tray-actions">
            <button
              type="button"
              className="cmp-tray-clear-btn"
              onClick={() => setCompareSlots([])}
            >
              クリア
            </button>
            <button
              type="button"
              className="cmp-tray-open-btn"
              onClick={() => setIsCompareOpen(true)}
            >
              比較する →
            </button>
          </div>
        </div>
      )}

      {/* キャラ詳細モーダル */}
      <CharacterDetailModal
        character={selectedChar}
        wakuLookup={wakuLookup}
        parsedFormations={parsedFormations}
        favoriteCharSet={favoriteCharSet}
        onToggleFavorite={onToggleFavorite}
        onClose={() => setSelectedChar(null)}
      />

      {/* 横並び性能比較モーダル */}
      <CharacterCompareModal
        isOpen={isCompareOpen}
        slots={activeCompareSlots}
        allCharacters={allCharacters}
        wakuLookup={wakuLookup}
        parsedFormations={parsedFormations}
        favoriteCharSet={favoriteCharSet}
        onClose={() => setIsCompareOpen(false)}
        onAddCharacter={handleAddCompareChar}
        onRemoveSlot={handleRemoveCompareSlot}
        onMoveSlot={handleMoveCompareSlot}
        onDuplicateSlot={handleDuplicateCompareSlot}
        onChangeAccount={handleChangeCompareAccount}
        onLoadFormation={handleLoadFormationIntoCompare}
        onClearAll={() => setCompareSlots([])}
      />
    </div>
  );
}