// 編成タブ（クエスト別パーティ一覧・お気に入り絞り込み対応）

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  matchesMultiSearch,
  hasEffectiveSearchQuery,
} from '../utils/searchHelper';
import FilterAccordion from './FilterAccordion';

const VALID_ATTRS = ['火', '水', '木', '光', '闇'];

const formatFormationDate = (val) => {
  if (!val) return '';
  const str = val.toString().trim();
  if (str.includes('T')) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return `${d.getFullYear()}/${(d.getMonth() + 1)
        .toString()
        .padStart(2, '0')}/${d.getDate().toString().padStart(2, '0')}`;
    }
  }
  return str;
};

const isCheckedCell = (val) => {
  return (
    val === true ||
    val === 1 ||
    (val && val.toString().trim().toUpperCase() === 'TRUE')
  );
};

export const detectFallbackAttr = (questName, slots) => {
  const allCrests = slots.map((s) => s.crest).join(' ');
  if (allCrests.includes('対火') || questName.includes('火獄')) return '火';
  if (allCrests.includes('対水') || questName.includes('水獄')) return '水';
  if (allCrests.includes('対木') || questName.includes('木獄')) return '木';
  if (allCrests.includes('対光') || questName.includes('光獄')) return '光';
  if (allCrests.includes('対闇') || questName.includes('闇獄')) return '闇';
  return 'default';
};

// URLからサービス種別・アイコン・デフォルト表記を判定
function classifyGuideUrl(url) {
  const lower = String(url || '').toLowerCase();
  if (lower.includes('gamewith.jp')) {
    return { type: 'gamewith', icon: '📖', defaultLabel: 'GameWith' };
  }
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) {
    return { type: 'youtube', icon: '▶️', defaultLabel: 'YouTube' };
  }
  if (lower.includes('x.com/') || lower.includes('twitter.com/')) {
    return { type: 'x', icon: '𝕏', defaultLabel: 'X' };
  }
  if (lower.includes('game8.jp')) {
    return { type: 'game8', icon: '📘', defaultLabel: 'Game8' };
  }
  if (lower.includes('appmedia.jp')) {
    return { type: 'appmedia', icon: '📗', defaultLabel: 'AppMedia' };
  }
  return { type: 'other', icon: '🔗', defaultLabel: '攻略リンク' };
}

// L列（攻略情報）の生テキスト配列からリンク一覧を構築（詳細モーダルからも共通利用可）
export function buildQuestGuideLinks(rawTexts) {
  if (!Array.isArray(rawTexts) || rawTexts.length === 0) return [];

  const seenUrls = new Set();
  const parsed = [];

  rawTexts.forEach((cellText) => {
    const lines = String(cellText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    lines.forEach((line) => {
      const urls = line.match(/https?:\/\/[^\s\u3000）」】》]+/gi);
      if (!urls || urls.length === 0) return;

      if (urls.length === 1) {
        const url = urls[0];
        if (seenUrls.has(url)) return;
        seenUrls.add(url);

        const customLabel = line
          .replace(url, '')
          .replace(/^[\s\u3000:：\-|・]+|[\s\u3000:：\-|・]+$/g, '')
          .trim();
        const meta = classifyGuideUrl(url);
        parsed.push({
          url,
          customLabel,
          type: meta.type,
          icon: meta.icon,
          defaultLabel: meta.defaultLabel,
        });
      } else {
        urls.forEach((url) => {
          if (seenUrls.has(url)) return;
          seenUrls.add(url);
          const meta = classifyGuideUrl(url);
          parsed.push({
            url,
            customLabel: '',
            type: meta.type,
            icon: meta.icon,
            defaultLabel: meta.defaultLabel,
          });
        });
      }
    });
  });

  // 無記名で同じサービスが複数ある場合だけ連番（YouTube 1, YouTube 2 等）を付与
  const defaultTotals = {};
  parsed.forEach((item) => {
    if (!item.customLabel) {
      defaultTotals[item.defaultLabel] =
        (defaultTotals[item.defaultLabel] || 0) + 1;
    }
  });

  const defaultCounters = {};
  return parsed.map((item) => {
    let label = item.customLabel;
    if (!label) {
      if (defaultTotals[item.defaultLabel] > 1) {
        defaultCounters[item.defaultLabel] =
          (defaultCounters[item.defaultLabel] || 0) + 1;
        label = `${item.defaultLabel} ${defaultCounters[item.defaultLabel]}`;
      } else {
        label = item.defaultLabel;
      }
    }
    return {
      url: item.url,
      label,
      type: item.type,
      icon: item.icon,
    };
  });
}

// 編成シートをクエスト配列へ変換する共通パーサー（CharacterTab・全ページ検索からも利用）
export function parseFormationQuests(data) {
  if (!data || data.length <= 1) return [];

  const headers = (data[0] || []).map((h) =>
    h !== null && h !== undefined ? String(h).trim() : ''
  );
  const guideHeaderIdx = headers.findIndex((h) =>
    ['攻略情報', '攻略URL', '攻略リンク', '参考URL', 'URL'].includes(h)
  );
  const guideColIdx = guideHeaderIdx !== -1 ? guideHeaderIdx : 11; // L列: 攻略情報

  const quests = [];
  let currentCategory = '';
  let currentQuestObj = null;

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row) continue;

    const displayCell = row[0]; // A列: 表示
    const rawCat = row[1] ? row[1].toString().trim() : ''; // B列: カテゴリ
    const rawQuestCell = row[2] ? row[2].toString().trim() : ''; // C列: クエスト名・属性
    const slotLabel = row[3] ? row[3].toString().trim() : ''; // D列: 枠 (1st〜4th)
    const account =
      row[4] !== null && row[4] !== undefined ? row[4].toString().trim() : ''; // E列: アカ
    const charName = row[5] ? row[5].toString().trim() : ''; // F列: キャラ名
    const fruits = row[6] ? row[6].toString().trim() : ''; // G列: 実
    const crest = row[7] ? row[7].toString().trim() : ''; // H列: 紋章
    const guardian = row[8] ? row[8].toString().trim() : ''; // I列: 守護獣
    const updatedAt = formatFormationDate(row[9]); // J列: 更新日
    const note = row[10] ? row[10].toString().trim() : ''; // K列: 備考
    const guideRaw =
      row[guideColIdx] !== null && row[guideColIdx] !== undefined
        ? row[guideColIdx].toString().trim()
        : ''; // L列: 攻略情報

    if (
      !rawCat &&
      !rawQuestCell &&
      !slotLabel &&
      !account &&
      !charName &&
      !fruits &&
      !crest &&
      !guardian &&
      !updatedAt &&
      !note &&
      !guideRaw
    ) {
      continue;
    }

    if (rawCat) currentCategory = rawCat;

    let questNamePart = rawQuestCell;
    let detectedAttr = '';

    if (VALID_ATTRS.includes(rawQuestCell)) {
      questNamePart = '';
      detectedAttr = rawQuestCell;
    } else if (rawQuestCell.includes('\n')) {
      const lines = rawQuestCell
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      if (lines.length >= 2 && VALID_ATTRS.includes(lines[lines.length - 1])) {
        detectedAttr = lines.pop();
        questNamePart = lines.join(' ');
      }
    }

    if (slotLabel === '1st' || questNamePart !== '') {
      const questName =
        questNamePart ||
        (currentQuestObj ? currentQuestObj.questName : '名称未設定');
      currentQuestObj = {
        id: `${currentCategory}-${questName}-${i}`,
        category: currentCategory || '未分類',
        questName: questName,
        attr: detectedAttr,
        isVisible: isCheckedCell(displayCell),
        guardian: guardian,
        updatedAt: updatedAt,
        notes: [],
        _rawGuideTexts: [],
        guideLinks: [],
        slots: [],
      };
      quests.push(currentQuestObj);
    }

    if (currentQuestObj && currentQuestObj.slots.length < 4) {
      if (detectedAttr) currentQuestObj.attr = detectedAttr;
      if (!currentQuestObj.guardian && guardian)
        currentQuestObj.guardian = guardian;
      if (!currentQuestObj.updatedAt && updatedAt)
        currentQuestObj.updatedAt = updatedAt;
      if (note) currentQuestObj.notes.push(note);
      if (guideRaw) currentQuestObj._rawGuideTexts.push(guideRaw);

      currentQuestObj.slots.push({
        slotLabel: slotLabel || `${currentQuestObj.slots.length + 1}`,
        account,
        charName,
        fruits,
        crest,
      });
    }
  }

  return quests.map((q) => {
    const { _rawGuideTexts, ...rest } = q;
    return {
      ...rest,
      guideLinks: buildQuestGuideLinks(_rawGuideTexts),
    };
  });
}

export default function FormationTab({
  data,
  onSelectQuest,
  favoriteQuestSet = null,
  onToggleFavorite = null,
  initialSearch = null,
}) {
  const [selectedCategory, setSelectedCategory] = useState('すべて');
  const [searchTerm, setSearchTerm] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [hideEmptyQuests, setHideEmptyQuests] = useState(true);
  const [showHiddenQuests, setShowHiddenQuests] = useState(false);

  const lastAppliedNonceRef = useRef(null);

  // 全ページ検索・ホームお気に入り枠からの引き継ぎ
  useEffect(() => {
    if (!initialSearch || (!initialSearch.query && !initialSearch.favOnly)) {
      return;
    }
    if (lastAppliedNonceRef.current === initialSearch.nonce) return;
    lastAppliedNonceRef.current = initialSearch.nonce;
    setSearchTerm(initialSearch.query || '');
    setFavOnly(Boolean(initialSearch.favOnly));
    setSelectedCategory('すべて');
    if (initialSearch.query) {
      setShowHiddenQuests(true);
    }
  }, [initialSearch]);

  const quests = useMemo(() => parseFormationQuests(data), [data]);

  if (!data || data.length <= 1) {
    return (
      <div className="generic-table-wrapper">編成データがありません。</div>
    );
  }

  const activeQuestsForCat = quests.filter(
    (q) => q.isVisible || showHiddenQuests
  );
  const categories = [
    'すべて',
    ...Array.from(new Set(activeQuestsForCat.map((q) => q.category))),
  ];

  const hasSearch = hasEffectiveSearchQuery(searchTerm);
  const favQuestCount = favoriteQuestSet ? favoriteQuestSet.size : 0;

  const filteredQuests = quests.filter((q) => {
    if (!q.isVisible && !showHiddenQuests) return false;

    const hasAnyChar = q.slots.some((s) => s.charName !== '');
    if (hideEmptyQuests && !hasAnyChar) return false;

    if (favOnly) {
      const fKey = String(q.questName || '').trim();
      if (!favoriteQuestSet || !favoriteQuestSet.has(fKey)) return false;
    }

    if (selectedCategory !== 'すべて' && q.category !== selectedCategory)
      return false;

    if (hasSearch) {
      const haystack = [
        q.questName,
        q.category,
        q.guardian,
        ...q.slots.map((s) => `${s.charName} ${s.fruits} ${s.crest}`),
        ...q.notes,
        ...q.guideLinks.map((l) => l.label),
      ].join(' ');
      if (!matchesMultiSearch(haystack, searchTerm)) return false;
    }

    return true;
  });

  const activeFilterCount =
    (hasSearch ? 1 : 0) +
    (favOnly ? 1 : 0) +
    (selectedCategory !== 'すべて' ? 1 : 0) +
    (!hideEmptyQuests ? 1 : 0) +
    (showHiddenQuests ? 1 : 0);

  const handleResetFilters = () => {
    setSearchTerm('');
    setFavOnly(false);
    setSelectedCategory('すべて');
    setHideEmptyQuests(true);
    setShowHiddenQuests(false);
  };

  const handleOpenQuestDetail = (quest) => {
    if (typeof onSelectQuest !== 'function') return;
    // 同カテゴリ・同クエスト名の編成を非表示（過去編成）も含めてまとめる
    const relatedFormations = quests
      .filter(
        (q) =>
          q.category === quest.category &&
          q.questName === quest.questName &&
          q.slots.some((s) => s.charName !== '')
      )
      .sort((a, b) => Number(b.isVisible) - Number(a.isVisible));

    onSelectQuest(
      quest,
      relatedFormations.length > 0 ? relatedFormations : [quest]
    );
  };

  return (
    <div className="formation-wrapper">
      <FilterAccordion
        title="検索・絞り込み"
        activeCount={activeFilterCount}
        summary={`${filteredQuests.length} 件`}
        onReset={handleResetFilters}
        openSignal={initialSearch?.nonce || null}
      >
        <div className="orb-search-bar-row" style={{ marginBottom: '12px' }}>
          <input
            type="text"
            className="search-input"
            style={{ marginBottom: 0 }}
            placeholder="クエスト名・キャラ名で検索（,区切りで複数）..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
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
          <span
            className="filter-label"
            style={{ width: 'auto', marginTop: 0 }}
          >
            カテゴリ:
          </span>
          <div className="attr-filters">
            {categories.map((cat) => (
              <button
                key={cat}
                className={`attr-btn ${
                  selectedCategory === cat ? 'active' : ''
                }`}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div
          className="filter-row"
          style={{
            marginTop: '8px',
            display: 'flex',
            gap: '16px',
            flexWrap: 'wrap',
          }}
        >
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
              color: '#bbb',
              fontSize: '0.9rem',
            }}
          >
            <input
              type="checkbox"
              style={{ width: '16px', height: '16px', cursor: 'pointer' }}
              checked={hideEmptyQuests}
              onChange={(e) => setHideEmptyQuests(e.target.checked)}
            />
            キャラ未入力のクエストを非表示
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
              color: '#bbb',
              fontSize: '0.9rem',
            }}
          >
            <input
              type="checkbox"
              style={{ width: '16px', height: '16px', cursor: 'pointer' }}
              checked={showHiddenQuests}
              onChange={(e) => setShowHiddenQuests(e.target.checked)}
            />
            非表示（チェックOFF）の編成も表示
          </label>
        </div>
      </FilterAccordion>

      {filteredQuests.length === 0 ? (
        <div className="sch-search-empty">
          {favOnly && favQuestCount === 0
            ? 'お気に入り登録されているクエストがまだありません（編成カードやクエスト詳細の「☆」から登録できます）。'
            : '条件に一致する編成が見つかりません。'}
        </div>
      ) : (
        <div className="quest-grid">
          {filteredQuests.map((quest) => {
            const attr =
              quest.attr || detectFallbackAttr(quest.questName, quest.slots);
            const isClickable = typeof onSelectQuest === 'function';
            const favKey = String(quest.questName || '').trim();
            const isFav = Boolean(
              favoriteQuestSet && favoriteQuestSet.has(favKey)
            );

            return (
              <div
                key={quest.id}
                role={isClickable ? 'button' : undefined}
                tabIndex={isClickable ? 0 : undefined}
                className={`quest-card quest-attr-${attr} ${
                  isClickable ? 'is-clickable' : ''
                } ${isFav ? 'is-favorite' : ''}`}
                style={!quest.isVisible ? { opacity: 0.6 } : {}}
                onClick={() => handleOpenQuestDetail(quest)}
                onKeyDown={(e) => {
                  if (
                    isClickable &&
                    e.target === e.currentTarget &&
                    (e.key === 'Enter' || e.key === ' ')
                  ) {
                    e.preventDefault();
                    handleOpenQuestDetail(quest);
                  }
                }}
              >
                <div className="quest-card-header">
                  <div className="quest-title-group">
                    <span className="quest-category-badge">
                      {quest.category}
                    </span>
                    <h3 className="quest-name">
                      {quest.questName}
                      {!quest.isVisible && (
                        <span
                          style={{
                            fontSize: '0.75rem',
                            color: '#aaa',
                            marginLeft: '8px',
                            fontWeight: 'normal',
                          }}
                        >
                          (非表示)
                        </span>
                      )}
                    </h3>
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
                    {onToggleFavorite && (
                      <button
                        type="button"
                        className={`fav-star-btn compact ${
                          isFav ? 'active' : ''
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite('quest', favKey, !isFav);
                        }}
                        title={
                          isFav ? 'お気に入りを解除' : 'お気に入りに登録'
                        }
                        aria-label={
                          isFav ? 'お気に入りを解除' : 'お気に入りに登録'
                        }
                      >
                        {isFav ? '★' : '☆'}
                      </button>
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

                {quest.guideLinks && quest.guideLinks.length > 0 && (
                  <div
                    className="quest-guide-links"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {quest.guideLinks.map((link, lIdx) => (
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
  );
}