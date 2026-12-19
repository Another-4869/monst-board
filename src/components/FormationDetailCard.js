// 編成詳細カード（横並び性能テーブル・シナジー集計・コネクト自動判定・指定実＆紋章・未登録キャラ対応）

import React, { useState, useMemo } from 'react';
import {
  GIMMICK_FILTERS,
  getLuckSkillIcon,
  normalizeBattleType,
  findCharacterForFormationSlot,
  parseFruitTokens,
  detectSupportRoles,
  buildMatchGroups,
  evaluateConnectCondition,
} from '../utils/charaSpecHelper';

export default function FormationDetailCard({
  quest,
  cardAttr = 'default',
  guideLinks = [],
  characters = [],
  density = 'full', // 'slim' | 'full'
  collapsible = false,
  defaultExpanded = true,
}) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const resolvedSlots = useMemo(() => {
    const activeSlots = (quest?.slots || []).filter(
      (s) => s.charName || s.account || s.fruits || s.crest
    );

    return activeSlots.map((slot, idx) => {
      const matchedChar = findCharacterForFormationSlot(slot, characters);
      const spec = matchedChar?.spec || { hasSpec: false };
      const fruitTokens = parseFruitTokens(slot.fruits);
      const crestTokens = String(slot.crest || '')
        .split(/[\s\u3000,、/／]+/)
        .map((t) => t.trim())
        .filter(Boolean);

      return {
        slotKey: `${quest.id}-slot-${idx}`,
        slotLabel: slot.slotLabel || `${idx + 1}`,
        account: slot.account || '',
        charName: slot.charName || '',
        fruitsRaw: slot.fruits || '',
        fruitTokens,
        crestTokens,
        character: matchedChar,
        spec,
        hasSpec: Boolean(spec.hasSpec),
        attr: matchedChar?.attr || '',
        hitType: spec.hitType || '',
        battleType: spec.battleType || '',
        baseBattle: normalizeBattleType(spec.battleType),
        race: spec.race || '',
        supportRoles: detectSupportRoles(spec),
      };
    });
  }, [quest, characters]);

  const analysis = useMemo(() => {
    const totalCount = resolvedSlots.length;
    const specSlots = resolvedSlots.filter((s) => s.hasSpec);
    const specCount = specSlots.length;
    const unregisteredCount = totalCount - specCount;

    const hitGroups = buildMatchGroups(resolvedSlots.map((s) => s.hitType));
    const battleGroups = buildMatchGroups(
      resolvedSlots.map((s) => s.baseBattle)
    );
    const raceGroups = buildMatchGroups(resolvedSlots.map((s) => s.race));

    // ギミック集計（未登録キャラが混ざる場合は登録済み枠基準で明示）
    const allGimmicks = [];
    const nearGimmicks = [];
    if (specCount >= 2) {
      GIMMICK_FILTERS.forEach((g) => {
        const matchedCount = specSlots.filter((s) =>
          s.spec?.supportedGimmicks?.includes(g.id)
        ).length;

        if (matchedCount === specCount) {
          allGimmicks.push({
            ...g,
            matchedCount,
            isFullParty: unregisteredCount === 0,
            denom: specCount,
          });
        } else if (specCount >= 3 && matchedCount === specCount - 1) {
          const missingSlot = specSlots.find(
            (s) => !s.spec?.supportedGimmicks?.includes(g.id)
          );
          nearGimmicks.push({
            ...g,
            matchedCount,
            denom: specCount,
            missingName: missingSlot?.charName || '',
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

    // 指定実のかぶり・将命/兵命抜けチェック
    const fruitBucket = new Map();
    const duplicateFruitKeysBySlot = new Map();
    let hasShoumei = false;
    let hasHeimei = false;
    let slotsWithFruits = 0;

    resolvedSlots.forEach((s) => {
      if (s.fruitTokens.length > 0) slotsWithFruits += 1;

      s.fruitTokens.forEach((tok) => {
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
            slotKeys: new Set(),
          });
        }
        fruitBucket.get(bucketKey).slotKeys.add(s.slotKey);
      });
    });

    const duplicateFruits = [];
    fruitBucket.forEach((entry) => {
      if (entry.slotKeys.size >= 2) {
        duplicateFruits.push({
          label: `${entry.label}（${entry.groupName}）×${entry.slotKeys.size}`,
          key: entry.key,
        });
        entry.slotKeys.forEach((sk) => {
          if (!duplicateFruitKeysBySlot.has(sk)) {
            duplicateFruitKeysBySlot.set(sk, new Set());
          }
          duplicateFruitKeysBySlot.get(sk).add(entry.key);
        });
      }
    });

    const missingUtilityFruits = [];
    if (slotsWithFruits >= 2) {
      if (!hasShoumei) missingUtilityFruits.push('将命なし');
      if (!hasHeimei) missingUtilityFruits.push('兵命なし');
    }

    // コネクト条件自動判定（未登録キャラの人数も考慮）
    const connectChecks = resolvedSlots.map((s, idx) =>
      evaluateConnectCondition(s.spec?.connect?.condition, idx, resolvedSlots)
    );

    return {
      specCount,
      unregisteredCount,
      hitGroups,
      battleGroups,
      raceGroups,
      allGimmicks,
      nearGimmicks,
      supportList: Array.from(supportCounts.values()),
      duplicateFruits,
      duplicateFruitKeysBySlot,
      missingUtilityFruits,
      connectChecks,
      allGimmickIds: new Set(allGimmicks.map((g) => g.id)),
      nearGimmickIds: new Set(nearGimmicks.map((g) => g.id)),
    };
  }, [resolvedSlots]);

  const hasAnySpec = analysis.specCount > 0;
  const hasAnyConnect = resolvedSlots.some(
    (s) => s.spec?.connect?.skills?.length > 0 || s.spec?.connect?.condition
  );
  const hasAnyShin = resolvedSlots.some(
    (s) => s.spec?.shotSkill || s.spec?.assistSkill
  );
  const hasAnyFruits = resolvedSlots.some((s) => s.fruitTokens.length > 0);
  const hasAnyCrest = resolvedSlots.some((s) => s.crestTokens.length > 0);

  return (
    <div
      className={`quest-card fmd-card quest-attr-${cardAttr} ${
        !quest.isVisible ? 'is-hidden' : ''
      }`}
    >
      {/* カードヘッダー */}
      <div className="quest-card-header fmd-card-header">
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
            <span className="guardian-badge">守護獣: {quest.guardian}</span>
          )}
          {quest.updatedAt && (
            <span className="quest-date">{quest.updatedAt}</span>
          )}
          {collapsible && (
            <button
              type="button"
              className="fmd-collapse-btn"
              onClick={() => setIsExpanded((prev) => !prev)}
            >
              {isExpanded ? '折りたたむ ▲' : '詳細を開く ▼'}
            </button>
          )}
        </div>
      </div>

      {/* 折りたたみ時の簡易メンバー一覧 */}
      {!isExpanded ? (
        <div
          className="fmd-collapsed-members"
          onClick={() => setIsExpanded(true)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsExpanded(true);
            }
          }}
        >
          {resolvedSlots.map((s) => (
            <span key={s.slotKey} className="fmd-collapsed-pill">
              <span className="fmd-collapsed-slot">{s.slotLabel}</span>
              {s.account && (
                <span className="fmd-collapsed-acc">{s.account}</span>
              )}
              <span>{s.charName || '未設定'}</span>
            </span>
          ))}
        </div>
      ) : (
        <>
          {/* シナジー集計バー */}
          {resolvedSlots.length >= 2 && (
            <div className="cmp-synergy-bar fmd-synergy-bar">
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
                        {hasAnySpec
                          ? '撃種・戦型・種族の一致なし'
                          : '性能登録済みのキャラがありません'}
                      </span>
                    )}
                  {analysis.unregisteredCount > 0 && (
                    <span className="cmp-syn-pill fmd-unreg-pill">
                      性能未登録 ×{analysis.unregisteredCount}
                    </span>
                  )}
                </div>
              </div>

              {hasAnySpec && (
                <div className="cmp-synergy-row">
                  <span className="cmp-synergy-label">ギミック・役割</span>
                  <div className="cmp-synergy-pills">
                    {analysis.allGimmicks.map((g) => (
                      <span key={g.id} className="cmp-syn-pill is-all-gimmick">
                        ✅{' '}
                        {g.isFullParty
                          ? `全員: ${g.label}`
                          : `登録済全員: ${g.label} (${g.matchedCount}/${g.denom})`}
                      </span>
                    ))}
                    {analysis.nearGimmicks.map((g) => (
                      <span
                        key={g.id}
                        className="cmp-syn-pill is-near-gimmick"
                        title={`${g.missingName} のみ非対応`}
                      >
                        ⚡ {g.label} ({g.matchedCount}/{g.denom}・抜け:{' '}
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
              )}

              {(analysis.duplicateFruits.length > 0 ||
                analysis.missingUtilityFruits.length > 0) && (
                <div className="cmp-synergy-row">
                  <span className="cmp-synergy-label">指定実チェック</span>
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
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 横並びパーティ詳細テーブル */}
          <div className="cmp-table-scroll fmd-table-scroll">
            <table
              className="cmp-table fmd-table"
              style={{ '--cmp-col-count': Math.max(1, resolvedSlots.length) }}
            >
              <thead>
                <tr>
                  <th className="cmp-sticky-col fmd-corner-cell">項目</th>
                  {resolvedSlots.map((s) => (
                    <th
                      key={s.slotKey}
                      className={`cmp-char-th fmd-char-th ${
                        s.attr ? `cmp-attr-top-${s.attr}` : ''
                      }`}
                    >
                      <div className="cmp-char-th-controls">
                        <span className="cmp-slot-tag">{s.slotLabel}</span>
                        <span
                          className={`slot-account fmd-acc-badge ${
                            s.account ? 'active' : 'empty'
                          }`}
                        >
                          {s.account || '-'}
                        </span>
                      </div>

                      <div className="cmp-char-th-head">
                        {s.attr && (
                          <span className={`attr attr-${s.attr}`}>
                            {s.attr}
                          </span>
                        )}
                        {s.spec.form && (
                          <span
                            className={`char-form-badge compact form-${s.spec.formKey}`}
                          >
                            {s.spec.form}
                          </span>
                        )}
                        {!s.hasSpec && (
                          <span className="fmd-unreg-tag">
                            {s.character ? '性能未登録' : 'キャラ未登録'}
                          </span>
                        )}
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
                            {s.charName} ↗
                          </a>
                        ) : (
                          s.charName || '未設定'
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {/* 性能系行（1体以上性能登録済みがあるときに表示） */}
                {hasAnySpec && (
                  <>
                    <tr>
                      <th className="cmp-sticky-col">撃種</th>
                      {resolvedSlots.map((s) => {
                        const matchColor = analysis.hitGroups.colorMap.get(
                          s.hitType
                        );
                        return (
                          <td key={s.slotKey}>
                            {s.hitType ? (
                              <span
                                className={`cmp-val-chip ${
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

                    <tr>
                      <th className="cmp-sticky-col">戦型</th>
                      {resolvedSlots.map((s) => {
                        const matchColor = analysis.battleGroups.colorMap.get(
                          s.baseBattle
                        );
                        return (
                          <td key={s.slotKey}>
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

                    <tr>
                      <th className="cmp-sticky-col">種族</th>
                      {resolvedSlots.map((s) => {
                        const matchColor = analysis.raceGroups.colorMap.get(
                          s.race
                        );
                        return (
                          <td key={s.slotKey}>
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

                    <tr>
                      <th className="cmp-sticky-col">対応ギミック</th>
                      {resolvedSlots.map((s) => {
                        const ids = s.spec?.supportedGimmicks || [];
                        return (
                          <td key={s.slotKey}>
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
                                {s.hasSpec ? 'なし' : '未登録'}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>

                    {hasAnyConnect && (
                      <tr>
                        <th className="cmp-sticky-col">コネクト</th>
                        {resolvedSlots.map((s, idx) => {
                          const conn = s.spec?.connect;
                          const check = analysis.connectChecks[idx];
                          const hasConn =
                            conn && (conn.skills?.length > 0 || conn.condition);
                          return (
                            <td key={s.slotKey}>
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
                                          {check.detail
                                            ? ` (${check.detail})`
                                            : ''}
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
                  </>
                )}

                {/* 編成の指定実 */}
                {hasAnyFruits && (
                  <tr>
                    <th className="cmp-sticky-col">指定実</th>
                    {resolvedSlots.map((s) => {
                      const dupSet = analysis.duplicateFruitKeysBySlot.get(
                        s.slotKey
                      );
                      return (
                        <td key={s.slotKey}>
                          {s.fruitTokens.length > 0 ? (
                            <div className="cmp-selected-fruits">
                              {s.fruitTokens.map((tok, tIdx) => {
                                const isDup = dupSet && dupSet.has(tok.key);
                                return (
                                  <span
                                    key={`${tok.raw}-${tIdx}`}
                                    className={`cmp-fruit-chip ${
                                      isDup ? 'is-dup' : ''
                                    } ${
                                      tok.key === '速殺' ? 'is-sokuhitsu' : ''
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
                              })}
                            </div>
                          ) : (
                            <span className="cmp-empty-dash">指定なし</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                )}

                {/* 編成の紋章 */}
                {hasAnyCrest && (
                  <tr>
                    <th className="cmp-sticky-col">紋章</th>
                    {resolvedSlots.map((s) => (
                      <td key={s.slotKey}>
                        {s.crestTokens.length > 0 ? (
                          <div className="cmp-pill-wrap">
                            {s.crestTokens.map((cr, cIdx) => (
                              <span
                                key={`${cr}-${cIdx}`}
                                className="fmd-crest-chip"
                              >
                                {cr}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="cmp-empty-dash">指定なし</span>
                        )}
                      </td>
                    ))}
                  </tr>
                )}

                {/* フル表示時の詳細性能行 */}
                {density === 'full' && hasAnySpec && (
                  <>
                    <tr>
                      <th className="cmp-sticky-col">アビリティ</th>
                      {resolvedSlots.map((s) => (
                        <td key={s.slotKey}>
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
                        <td key={s.slotKey}>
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
                          <td key={s.slotKey}>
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
                        <td key={s.slotKey}>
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
                        <td key={s.slotKey}>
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
                        <td key={s.slotKey}>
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
              </tbody>
            </table>
          </div>

          {quest.notes && quest.notes.length > 0 && (
            <div className="quest-note">
              <span className="note-icon">📝</span>
              <div className="note-lines">
                {quest.notes.map((line, nIdx) => (
                  <div key={nIdx}>{line}</div>
                ))}
              </div>
            </div>
          )}

          {guideLinks.length > 0 && (
            <div className="quest-guide-links">
              {guideLinks.map((link, lIdx) => (
                <a
                  key={`${link.url}-${lIdx}`}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`quest-guide-link-btn is-${link.type}`}
                  title={link.url}
                >
                  <span className="quest-guide-link-icon">{link.icon}</span>
                  <span>{link.label}</span>
                  <span className="quest-guide-link-ext">↗</span>
                </a>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}