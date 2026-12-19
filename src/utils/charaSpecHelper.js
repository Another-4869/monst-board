// キャラ性能データの解析・正式名称変換・ギミック判定・シナジー/コネクト判定ヘルパー

// GameWith略称 → モンスト正式名称（ベース名）辞書
// ※先頭の「超」と末尾の等級（S / M / L / EL）は自動で引き継がれる
const ABILITY_NAME_DICT = {
  AGB: 'アンチ重力バリア',
  ADW: 'アンチダメージウォール',
  AW: 'アンチワープ',
  AB: 'アンチブロック',
  MS: 'マインスイーパー',
  反風: 'アンチウィンド',
  反魔法陣: 'アンチ魔法陣',
  反減速壁: 'アンチ減速壁',
  反転送壁: 'アンチ転送壁',
  反減速床: 'アンチ減速床',
  LS: 'レーザーストップ',
  壁ブースト: 'ウォールブースト',
  壁SS短縮: '壁SSターン短縮',
  SS短縮: 'SSターン短縮',
  SSチャージ: 'SSターンチャージ',
  SSアクセル: 'SSターンアクセル',
  SSブースト: 'SSターンブースト',
  SSヘイストFV: 'SSターンヘイスト・フルバイタル',
  GBキラー: '重力バリアキラー',
  ATキラー: 'アタックターンキラー',
  Cキラー: 'カウンターキラー',
  Fキラー: 'ファーストキラー',
  Vキラー: 'バイタルキラー',
  ビ破壊: 'ビットンブレイカー',
  シ破壊: 'シールドブレイカー',
  W破壊: 'ダブルブレイカー',
  Lスピードモード: 'ロングスピードモード',
  Lパワーモード: 'ロングパワーモード',
  Lシールドモード: 'ロングシールドモード',
  Rバリア: 'リザレクションバリア',
  全耐性: '全属性耐性',
  無耐性: '無属性耐性',
  火耐性: '火属性耐性',
  水耐性: '水属性耐性',
  木耐性: '木属性耐性',
  光耐性: '光属性耐性',
  闇耐性: '闇属性耐性',
  火キラー: '火属性キラー',
  水キラー: '水属性キラー',
  木キラー: '木属性キラー',
  光キラー: '光属性キラー',
  闇キラー: '闇属性キラー',
};

// 主要ギミック対応フィルタ定義（モンストゲーム内の絞り込み順・通常アビ＋ゲージ＋コネクト合算）
export const GIMMICK_FILTERS = [
  {
    id: 'agb',
    label: '重力',
    fullName: 'アンチ重力バリア',
    match: (raw, display) =>
      /^(超)?(AGB|アンチ重力バリア)$/i.test(raw) ||
      /^(超)?アンチ重力バリア$/.test(display),
  },
  {
    id: 'adw',
    label: 'ダメウォ',
    fullName: 'アンチダメージウォール',
    match: (raw, display) =>
      /^(超)?(ADW|アンチダメージウォール)$/i.test(raw) ||
      /^(超)?アンチダメージウォール$/.test(display),
  },
  {
    id: 'aw',
    label: 'ワープ',
    fullName: 'アンチワープ',
    match: (raw, display) =>
      /^(超)?(AW|アンチワープ)$/i.test(raw) ||
      /^(超)?アンチワープ$/.test(display),
  },
  {
    id: 'mine',
    label: '地雷',
    fullName: 'マインスイーパー/飛行',
    match: (raw, display) =>
      /^(超)?(MS|マインスイーパー)(EL|L|M|S)?$/i.test(raw) ||
      /^(超)?マインスイーパー(EL|L|M|S)?$/.test(display) ||
      raw === '飛行' ||
      display === '飛行',
  },
  {
    id: 'ab',
    label: 'ブロック',
    fullName: 'アンチブロック',
    match: (raw, display) =>
      /^(超)?(AB|アンチブロック)$/i.test(raw) ||
      /^(超)?アンチブロック$/.test(display),
  },
  {
    id: 'wind',
    label: 'ウィンド',
    fullName: 'アンチウィンド',
    match: (raw, display) =>
      /^(超)?(反風|アンチウィンド)$/.test(raw) ||
      /^(超)?アンチウィンド$/.test(display),
  },
  {
    id: 'mahojin',
    label: '魔法陣',
    fullName: 'アンチ魔法陣/ブースト',
    match: (raw, display) =>
      /^(超)?(反魔法陣|アンチ魔法陣)$/.test(raw) ||
      /^(超)?アンチ魔法陣$/.test(display) ||
      /^魔法陣ブースト(EL|L|M|S)?$/.test(display),
  },
  {
    id: 'gensokuWall',
    label: '減速壁',
    fullName: 'アンチ減速壁',
    match: (raw, display) =>
      /^(超)?(反減速壁|アンチ減速壁)$/.test(raw) ||
      /^(超)?アンチ減速壁$/.test(display),
  },
  {
    id: 'tenso',
    label: '転送壁',
    fullName: 'アンチ転送壁',
    match: (raw, display) =>
      /^(超)?(反転送壁|アンチ転送壁)$/.test(raw) ||
      /^(超)?アンチ転送壁$/.test(display),
  },
  {
    id: 'gensokuFloor',
    label: '減速床',
    fullName: 'アンチ減速床',
    match: (raw, display) =>
      /^(超)?(反減速床|アンチ減速床)$/.test(raw) ||
      /^(超)?アンチ減速床$/.test(display),
  },
];

export const HIT_TYPE_OPTIONS = ['すべて', '反射', '貫通'];

export const BATTLE_TYPE_OPTIONS = [
  'すべて',
  'バランス',
  'パワー',
  'スピード',
  '砲撃',
];

export const FORM_FILTER_OPTIONS = [
  'すべて',
  '真獣神化',
  '獣神化・改',
  '獣神化',
  '性能登録済',
];

const BASE_BATTLE_TYPES = ['バランス', 'パワー', 'スピード', '砲撃'];
const ATTR_LIST = ['火', '水', '木', '光', '闇'];

export function normalizeBattleType(battleType) {
  return String(battleType || '').replace(/^超/, '').trim();
}

export function normalizeCharMatchName(str) {
  return String(str || '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .toLowerCase();
}

// 編成スロットのキャラ名がキャラシートのキャラ名と一致するか判定（α等の別キャラ誤爆を防止）
export function isSameCharNameForFormation(slotCharName, targetCharName) {
  const s = normalizeCharMatchName(slotCharName);
  const t = normalizeCharMatchName(targetCharName);
  if (!s || !t) return false;
  if (s === t) return true;
  const sBase = s.replace(/[（(【\[].*$/, '');
  return sBase === t;
}

/**
 * GameWithの略称アビリティを正式名称へ変換する
 * 例: 超MSEL -> 超マインスイーパーEL / 壁ブーストM -> ウォールブーストM
 */
export function formatAbilityName(rawToken) {
  const token = String(rawToken || '').trim();
  if (!token) return '';

  const hasSuper = token.startsWith('超');
  const body = hasSuper ? token.slice(1) : token;
  const prefix = hasSuper ? '超' : '';

  if (ABILITY_NAME_DICT[body]) {
    return `${prefix}${ABILITY_NAME_DICT[body]}`;
  }

  const gradeMatch = body.match(/^(.*?)(EL|L|M|S)$/);
  if (gradeMatch) {
    const [, base, grade] = gradeMatch;
    if (ABILITY_NAME_DICT[base]) {
      return `${prefix}${ABILITY_NAME_DICT[base]}${grade}`;
    }
  }

  return token;
}

function classifyAbilityToken(raw, display) {
  if (GIMMICK_FILTERS.some((g) => g.match(raw, display))) {
    return 'gimmick';
  }
  if (/キラー|封じ/.test(display)) {
    return 'killer';
  }
  if (
    /短縮|チャージ|ヘイスト|ブースト|回復|ドレイン|ソウルスティール|リジェネ|バリア|プロテクション|モード|友情×2|ダッシュ|耐性|底力|オーラ|ガイド/.test(
      display
    )
  ) {
    return 'support';
  }
  return 'normal';
}

function splitAbilityTokens(rawStr) {
  if (!rawStr) return [];
  return String(rawStr)
    .split(/\s*[\/／]\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((raw) => {
      const display = formatAbilityName(raw);
      return {
        raw,
        display,
        isConverted: raw !== display,
        isSuper: display.startsWith('超'),
        category: classifyAbilityToken(raw, display),
      };
    });
}

// コネクト条件文らしい語句を含むか判定
function hasConnectConditionCue(text) {
  const s = String(text || '').normalize('NFKC');
  return /(?:体以上|体以下|体編成|合計(?:ラック|HP|攻撃|スピード)|ラック\d+以上|HP\d+以上|(?:種族|戦型|撃種|属性)が異なる|異なる(?:種族|戦型|撃種|属性)|同じ(?:種族|戦型|撃種|属性)|以外が|すべて異なる|(?:発動)?条件[:：]?|【(?:発動)?条件】)/.test(
    s
  );
}

// 空白区切りの中でコネクト条件の開始位置となる単語か判定
function isConnectConditionStartWord(word) {
  const w = String(word || '').normalize('NFKC').trim();
  if (!w) return false;
  if (
    /キラー|耐性|ブースト|短縮|チャージ|モード|バリア|ドレイン|回復|ブレイカー|破壊|ストップ/.test(
      w
    )
  ) {
    return false;
  }
  return (
    /^(?:【?(?:発動)?条件】?|自身|異なる|同じ|合計|ラック|HP|すべて|全員)/.test(
      w
    ) ||
    /(?:以外|体以上|体以下|体編成|ラック\d+|HP\d+|が異なる)/.test(w) ||
    /^(?:火|水|木|光|闇)属性(?:以外)?が/.test(w) ||
    /^(?:バランス|パワー|スピード|砲撃)型(?:以外)?が/.test(w) ||
    /^(?:反射|貫通)(?:タイプ)?(?:以外)?が/.test(w)
  );
}

function cleanConnectConditionPrefix(text) {
  return String(text || '')
    .replace(/^【(?:発動)?条件】\s*/, '')
    .replace(/^(?:発動)?条件[:：]?\s*/, '')
    .trim();
}

// スキル一覧に紛れ込んだ発動条件（マルタα等）を自動で分離する
function extractEmbeddedConnectCondition(rawSkillStr) {
  const lines = String(rawSkillStr || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const skillParts = [];
  const condParts = [];
  let inCond = false;

  lines.forEach((line) => {
    if (inCond) {
      condParts.push(cleanConnectConditionPrefix(line));
      return;
    }

    const segments = line
      .split(/\s*[\/／]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    segments.forEach((seg) => {
      if (inCond) {
        condParts.push(cleanConnectConditionPrefix(seg));
        return;
      }

      if (!hasConnectConditionCue(seg)) {
        skillParts.push(seg);
        return;
      }

      const words = seg.split(/[\s\u3000]+/).filter(Boolean);
      const condStartIdx = words.findIndex((w) =>
        isConnectConditionStartWord(w)
      );

      if (condStartIdx > 0) {
        skillParts.push(words.slice(0, condStartIdx).join(' '));
        condParts.push(
          cleanConnectConditionPrefix(words.slice(condStartIdx).join(' '))
        );
      } else {
        condParts.push(cleanConnectConditionPrefix(seg));
      }
      inCond = true;
    });
  });

  return {
    skillText: skillParts.join(' / '),
    condText: condParts.filter(Boolean).join(' / '),
  };
}

function parseConnectField(rawConnect) {
  const text = String(rawConnect || '').trim();
  if (!text) return { skills: [], condition: '' };

  // 「【発動条件】」「条件:」が | なしで直結している場合も明示的に分割
  const normalized = text
    .replace(/\s*【(?:発動)?条件】\s*/g, ' | ')
    .replace(/\s*(?:発動)?条件[:：]\s*/g, ' | ');

  const parts = normalized
    .split(/\s*[｜|]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const leftRaw = parts[0] || '';
  const rightRaw = parts.slice(1).join(' / ');

  const extracted = extractEmbeddedConnectCondition(leftRaw);
  const combinedCondition = [extracted.condText, rightRaw]
    .filter(Boolean)
    .join(' / ');

  return {
    skills: splitAbilityTokens(extracted.skillText),
    condition: combinedCondition,
  };
}

function parseSSField(rawSS) {
  const text = String(rawSS || '').trim();
  if (!text) return { desc: '', turn: '' };

  const m = text.match(/[（(]([^）)]+?ターン)[）)]\s*$/);
  if (!m) return { desc: text, turn: '' };

  return {
    desc: text.slice(0, m.index).trim(),
    turn: m[1].trim(),
  };
}

function parseFriendshipField(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return { attr: '', name: '' };

  const m = text.match(/^\[(火|水|木|光|闇|無|全)\]\s*(.*)$/);
  if (!m) return { attr: '', name: text };

  return {
    attr: m[1],
    name: m[2].trim(),
  };
}

export function getLuckSkillIcon(luckSkill) {
  const s = String(luckSkill || '');
  if (s.includes('ガイド')) return '🎯';
  if (s.includes('友情')) return '✨';
  if (s.includes('クリティカル')) return '⚔️';
  if (s.includes('シールド')) return '🛡️';
  return '🍀';
}

/**
 * キャラシートのヘッダー行から性能列インデックスマップを構築
 */
export function buildSpecColMap(headers, shojiIndex) {
  const base = shojiIndex !== -1 ? shojiIndex + 1 : 24;
  const findCol = (names, fallback) => {
    for (let i = 0; i < names.length; i++) {
      const idx = headers.indexOf(names[i]);
      if (idx !== -1) return idx;
    }
    return fallback;
  };

  return {
    hitType: findCol(['撃種'], base),
    battleType: findCol(['戦型'], base + 1),
    race: findCol(['種族'], base + 2),
    ability: findCol(['アビリティ', 'アビ'], base + 3),
    gauge: findCol(['ゲージ'], base + 4),
    connect: findCol(['コネクトスキル', 'コネクト'], base + 5),
    shotSkill: findCol(['ショットスキル', 'ショット'], base + 6),
    assistSkill: findCol(['アシストスキル', 'アシスト'], base + 7),
    ss: findCol(['SS'], base + 8),
    friendship: findCol(['友情'], base + 9),
    subFriendship: findCol(['サブ友情', 'サブ'], base + 10),
    luckSkill: findCol(['ラックスキル', 'ラック'], base + 11),
    gamewithUrl: findCol(['GameWithURL', 'GameWith URL'], base + 12),
  };
}

function readCell(row, idx) {
  if (!row || idx < 0 || idx >= row.length) return '';
  const val = row[idx];
  return val !== null && val !== undefined ? String(val).trim() : '';
}

/**
 * キャラシート1行分から構造化された性能オブジェクトを生成
 */
export function parseCharaSpecFromRow(row, colMap) {
  const hitType = readCell(row, colMap.hitType);
  const battleType = readCell(row, colMap.battleType);
  const race = readCell(row, colMap.race);
  const rawAbility = readCell(row, colMap.ability);
  const rawGauge = readCell(row, colMap.gauge);
  const rawConnect = readCell(row, colMap.connect);
  const shotSkill = readCell(row, colMap.shotSkill);
  const assistSkill = readCell(row, colMap.assistSkill);
  const rawSS = readCell(row, colMap.ss);
  const rawFriendship = readCell(row, colMap.friendship);
  const rawSubFriendship = readCell(row, colMap.subFriendship);
  const luckSkill = readCell(row, colMap.luckSkill);
  const rawGamewithUrl = readCell(row, colMap.gamewithUrl);
  const gamewithUrl = /^https?:\/\//i.test(rawGamewithUrl)
    ? rawGamewithUrl
    : '';

  const hasSpec = Boolean(
    hitType ||
      battleType ||
      race ||
      rawAbility ||
      rawGauge ||
      rawConnect ||
      shotSkill ||
      assistSkill ||
      rawSS ||
      rawFriendship ||
      rawSubFriendship ||
      luckSkill
  );

  let form = '';
  let formKey = 'none';
  if (shotSkill || assistSkill) {
    form = '真獣神化';
    formKey = 'shin';
  } else if (rawConnect) {
    form = '獣神化・改';
    formKey = 'kai';
  } else if (hasSpec) {
    form = '獣神化';
    formKey = 'jushin';
  }

  const abilities = splitAbilityTokens(rawAbility);
  const gauges = splitAbilityTokens(rawGauge);
  const connect = parseConnectField(rawConnect);
  const ss = parseSSField(rawSS);
  const friendship = parseFriendshipField(rawFriendship);
  const subFriendship = parseFriendshipField(rawSubFriendship);

  // 通常アビ＋ゲージ＋コネクトスキルを合算して対応ギミックを抽出
  const allAbilityTokens = [...abilities, ...gauges, ...connect.skills];
  const supportedGimmicks = [];
  const supportedGimmickLabels = [];

  GIMMICK_FILTERS.forEach((g) => {
    if (allAbilityTokens.some((tok) => g.match(tok.raw, tok.display))) {
      supportedGimmicks.push(g.id);
      supportedGimmickLabels.push(g.label);
    }
  });

  // 略称・正式名称のどちらでもテキスト検索にヒットさせる（URLは除外）
  const searchText = [
    form,
    hitType,
    battleType,
    race,
    rawAbility,
    rawGauge,
    rawConnect,
    allAbilityTokens.map((t) => t.display).join(' '),
    supportedGimmickLabels.join(' '),
    shotSkill,
    assistSkill,
    rawSS,
    friendship.name,
    subFriendship.name,
    luckSkill,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    hasSpec,
    form,
    formKey,
    hitType,
    battleType,
    race,
    abilities,
    gauges,
    connect,
    shotSkill,
    assistSkill,
    ss,
    friendship,
    subFriendship,
    luckSkill,
    gamewithUrl,
    supportedGimmicks,
    supportedGimmickLabels,
    searchText,
  };
}

export function matchesSelectedGimmicks(spec, selectedGimmickIds) {
  if (!selectedGimmickIds || selectedGimmickIds.length === 0) return true;
  if (!spec || !spec.hasSpec) return false;
  return selectedGimmickIds.every((id) => spec.supportedGimmicks.includes(id));
}

export function matchesBattleType(spec, filterBattleType) {
  if (!filterBattleType || filterBattleType === 'すべて') return true;
  if (!spec || !spec.battleType) return false;
  return spec.battleType.replace(/^超/, '') === filterBattleType;
}

// =========================================================
// 編成詳細・横並び比較 共通ヘルパー（キャラ照合・実パース・シナジー・コネクト判定）
// =========================================================

// キャラシート2次元配列から性能照合用の軽量配列を構築（循環参照回避用）
export function parseCharactersForSpecLookup(data) {
  if (!Array.isArray(data) || data.length <= 1) return [];

  const headers = (data[0] || []).map((h) =>
    h !== null && h !== undefined ? String(h).trim() : ''
  );
  const bikoIndex = headers.indexOf('備考');
  const shojiIndex = headers.indexOf('所持数');
  const checkStartCol = bikoIndex !== -1 ? bikoIndex + 1 : 7;
  const checkEndCol = shojiIndex !== -1 ? shojiIndex - 1 : headers.length - 2;
  const specColMap = buildSpecColMap(headers, shojiIndex);

  const list = [];
  for (let rIdx = 1; rIdx < data.length; rIdx++) {
    const row = data[rIdx];
    if (!row || !row[2] || row[0] === 9999) continue;

    const ownedAccounts = [];
    for (let i = checkStartCol; i <= checkEndCol; i++) {
      if (row[i] === true || row[i] === 1 || row[i] === 'TRUE') {
        const accName = String(headers[i] || '').trim();
        if (accName) ownedAccounts.push(accName);
      }
    }

    list.push({
      no: row[0],
      attr: String(row[1] || '').trim(),
      name: String(row[2] || '').trim(),
      ownedCount: ownedAccounts.length,
      ownedAccounts,
      spec: parseCharaSpecFromRow(row, specColMap),
    });
  }
  return list;
}

// 編成スロット（キャラ名＋担当垢）に一致するキャラをキャラ一覧から検索
export function findCharacterForFormationSlot(slot, characters) {
  if (!slot || !slot.charName || !Array.isArray(characters)) return null;
  const candidates = characters.filter((c) =>
    isSameCharNameForFormation(slot.charName, c.name)
  );
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  const accNorm = normalizeCharMatchName(slot.account);
  if (accNorm) {
    const byAcc = candidates.find((c) =>
      (c.ownedAccounts || []).some(
        (a) => normalizeCharMatchName(a) === accNorm
      )
    );
    if (byAcc) return byAcc;
  }
  return candidates.find((c) => c.spec?.hasSpec) || candidates[0];
}

// わくわくの実トークンを正規化し、重複判定スコープ（race / hit / battle / party / self）を付与
export function parseFruitTokens(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return [];

  const rawTokens = text
    .split(/[\s\u3000,、/／・]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const normalizeToken = (raw) => {
    const cleaned = raw
      .normalize('NFKC')
      .replace(/[（(].*?[）)]/g, '')
      .trim();
    if (!cleaned) return null;

    if (/スコア|Sランク/i.test(cleaned)) {
      return { raw, key: 'スコア', label: 'スコア', scope: 'party' };
    }

    const s = cleaned.replace(/(?:EL|L|M|S)$/i, '');

    if (/^(?:同族|同)(?:加)?命撃$/.test(s)) {
      return { raw, key: '同命撃', label: '同命撃', scope: 'race' };
    }
    if (/^(?:同族|同)(?:加)?撃速$/.test(s)) {
      return { raw, key: '同撃速', label: '同撃速', scope: 'race' };
    }
    if (/^(?:同族|同)(?:加)?(?:速命|命速)$/.test(s)) {
      return { raw, key: '同速命', label: '同速命', scope: 'race' };
    }
    if (/^(?:同族|同)(?:加)?撃$/.test(s)) {
      return { raw, key: '同撃', label: '同撃', scope: 'race' };
    }
    if (/^(?:同族|同)(?:加)?命$/.test(s)) {
      return { raw, key: '同命', label: '同命', scope: 'race' };
    }
    if (/^(?:同族|同)(?:加)?速$/.test(s)) {
      return { raw, key: '同速', label: '同速', scope: 'race' };
    }

    if (/^(?:撃種|撃)(?:加)?命撃$/.test(s)) {
      return { raw, key: '撃命撃', label: '撃命撃', scope: 'hit' };
    }
    if (/^(?:撃種|撃)(?:加)?撃速$/.test(s)) {
      return { raw, key: '撃撃速', label: '撃撃速', scope: 'hit' };
    }
    if (/^(?:撃種|撃)(?:加)?(?:速命|命速)$/.test(s)) {
      return { raw, key: '撃速命', label: '撃速命', scope: 'hit' };
    }
    if (/^(?:撃種|撃)(?:加)?撃$/.test(s)) {
      return { raw, key: '撃撃', label: '撃撃', scope: 'hit' };
    }
    if (/^(?:撃種|撃)(?:加)?命$/.test(s)) {
      return { raw, key: '撃命', label: '撃命', scope: 'hit' };
    }
    if (/^(?:撃種|撃)(?:加)?速$/.test(s)) {
      return { raw, key: '撃速', label: '撃速', scope: 'hit' };
    }

    if (/^(?:戦型|戦)(?:加)?命撃$/.test(s)) {
      return { raw, key: '戦命撃', label: '戦命撃', scope: 'battle' };
    }
    if (/^(?:戦型|戦)(?:加)?撃速$/.test(s)) {
      return { raw, key: '戦撃速', label: '戦撃速', scope: 'battle' };
    }
    if (/^(?:戦型|戦)(?:加)?(?:速命|命速)$/.test(s)) {
      return { raw, key: '戦速命', label: '戦速命', scope: 'battle' };
    }
    if (/^(?:戦型|戦)(?:加)?撃$/.test(s)) {
      return { raw, key: '戦撃', label: '戦撃', scope: 'battle' };
    }
    if (/^(?:戦型|戦)(?:加)?命$/.test(s)) {
      return { raw, key: '戦命', label: '戦命', scope: 'battle' };
    }
    if (/^(?:戦型|戦)(?:加)?速$/.test(s)) {
      return { raw, key: '戦速', label: '戦速', scope: 'battle' };
    }

    if (/将命/.test(s)) return { raw, key: '将命', label: '将命', scope: 'party' };
    if (/兵命/.test(s)) return { raw, key: '兵命', label: '兵命', scope: 'party' };
    if (/学び/.test(s)) return { raw, key: '学び', label: '学び', scope: 'party' };
    if (/スピクリ/.test(s)) {
      return { raw, key: 'スピクリ', label: 'スピクリ', scope: 'party' };
    }
    if (/荒稼ぎ/.test(s)) {
      return { raw, key: '荒稼ぎ', label: '荒稼ぎ', scope: 'party' };
    }

    if (/速必|速殺/.test(s)) {
      return { raw, key: '速殺', label: raw, scope: 'self' };
    }
    return { raw, key: s, label: raw, scope: 'self' };
  };

  return rawTokens.map(normalizeToken).filter(Boolean);
}

// 友情コンボからサポート役割（誘発・コピー・バフ/加速）を検出
export function detectSupportRoles(spec) {
  if (!spec || !spec.hasSpec) return [];
  const names = [spec.friendship?.name || '', spec.subFriendship?.name || ''].join(
    ' '
  );
  const roles = [];
  if (/爆発/.test(names)) roles.push({ id: 'blast', label: '💥 誘発' });
  if (/コピー/.test(names)) roles.push({ id: 'copy', label: '📋 コピー' });
  if (
    /攻防アップ|攻撃アップ|パワーフィールド|スピードアップ|友スピアップ|防スピアップ|防御アップ|チャージ|バウンドチャージ|ヒーリング/.test(
      names
    )
  ) {
    roles.push({ id: 'buff', label: '⬆️ バフ/加速' });
  }
  return roles;
}

// 2体以上一致する項目グループを構築（各グループに色番号0〜4を割り当て）
export function buildMatchGroups(values) {
  const counts = new Map();
  values.forEach((v) => {
    if (!v) return;
    counts.set(v, (counts.get(v) || 0) + 1);
  });

  const matched = Array.from(counts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1]);

  const colorMap = new Map();
  const list = matched.map(([value, count], idx) => {
    const colorIdx = idx % 5;
    colorMap.set(value, colorIdx);
    return { value, count, colorIdx };
  });

  return { list, colorMap };
}

// 未登録枠を考慮した件数評価ヘルパー
function buildCountVerdict(label, cnt, required, unknownCount) {
  if (cnt >= required) {
    return { status: 'ok', detail: `${label} ${cnt}/${required}` };
  }
  if (cnt + unknownCount >= required) {
    return {
      status: 'manual',
      detail: `${label} ${cnt}/${required} (未登録${unknownCount})`,
    };
  }
  return { status: 'ng', detail: `${label} ${cnt}/${required}` };
}

// コネクトスキルの単一条件文を評価（種族名指定・未登録枠考慮に対応）
function evaluateSingleConnectClause(clauseText, selfIdx, slotProfiles) {
  const text = String(clauseText || '').normalize('NFKC').trim();
  if (!text) return { status: 'manual', detail: '' };

  if (/ラック|HP|運極|わくわく|紋章|レベル|超戦型/.test(text)) {
    return { status: 'manual', detail: '数値条件のため手動確認' };
  }

  const numMatch = text.match(/(\d+)\s*体以上/);
  if (!numMatch) {
    return { status: 'manual', detail: '手動確認' };
  }
  const required = Number(numMatch[1]);
  const self = slotProfiles[selfIdx];
  const others = slotProfiles.filter((_, i) => i !== selfIdx);
  const excludeSelf = /自身以外|自身を除|自身と(?:異なる|違う|別)/.test(text);
  const pool = excludeSelf ? others : slotProfiles;

  // 1. 自身と種族が異なる
  if (/種族が異なる|異なる種族|別(?:の)?種族/.test(text)) {
    if (!self.race) return { status: 'manual', detail: '種族未登録' };
    const known = others.filter((p) => Boolean(p.race));
    const unknown = others.length - known.length;
    const cnt = known.filter((p) => p.race !== self.race).length;
    return buildCountVerdict('別種族', cnt, required, unknown);
  }

  // 2. 自身と戦型が異なる
  if (/戦型が異なる|異なる戦型|別(?:の)?戦型/.test(text)) {
    if (!self.baseBattle) return { status: 'manual', detail: '戦型未登録' };
    const known = others.filter((p) => Boolean(p.baseBattle));
    const unknown = others.length - known.length;
    const cnt = known.filter((p) => p.baseBattle !== self.baseBattle).length;
    return buildCountVerdict('別戦型', cnt, required, unknown);
  }

  // 3. 自身と撃種が異なる
  if (/撃種が異なる|異なる撃種|別(?:の)?撃種/.test(text)) {
    if (!self.hitType) return { status: 'manual', detail: '撃種未登録' };
    const known = others.filter((p) => Boolean(p.hitType));
    const unknown = others.length - known.length;
    const cnt = known.filter((p) => p.hitType !== self.hitType).length;
    return buildCountVerdict('別撃種', cnt, required, unknown);
  }

  // 4. 自身と属性が異なる
  if (/属性が異なる|異なる属性|別(?:の)?属性/.test(text)) {
    if (!self.attr) return { status: 'manual', detail: '属性未登録' };
    const known = others.filter((p) => Boolean(p.attr));
    const unknown = others.length - known.length;
    const cnt = known.filter((p) => p.attr !== self.attr).length;
    return buildCountVerdict('別属性', cnt, required, unknown);
  }

  // 5. 同じ種族
  if (/同じ種族/.test(text)) {
    if (!self.race) return { status: 'manual', detail: '種族未登録' };
    const known = pool.filter((p) => Boolean(p.race));
    const unknown = pool.length - known.length;
    const cnt = known.filter((p) => p.race === self.race).length;
    return buildCountVerdict('同種族', cnt, required, unknown);
  }

  // 6. 同じ戦型
  if (/同じ戦型/.test(text)) {
    if (!self.baseBattle) return { status: 'manual', detail: '戦型未登録' };
    const known = pool.filter((p) => Boolean(p.baseBattle));
    const unknown = pool.length - known.length;
    const cnt = known.filter((p) => p.baseBattle === self.baseBattle).length;
    return buildCountVerdict('同戦型', cnt, required, unknown);
  }

  // 7. 同じ撃種
  if (/同じ撃種/.test(text)) {
    if (!self.hitType) return { status: 'manual', detail: '撃種未登録' };
    const known = pool.filter((p) => Boolean(p.hitType));
    const unknown = pool.length - known.length;
    const cnt = known.filter((p) => p.hitType === self.hitType).length;
    return buildCountVerdict('同撃種', cnt, required, unknown);
  }

  // 8. 同じ属性
  if (/同じ属性/.test(text)) {
    if (!self.attr) return { status: 'manual', detail: '属性未登録' };
    const known = pool.filter((p) => Boolean(p.attr));
    const unknown = pool.length - known.length;
    const cnt = known.filter((p) => p.attr === self.attr).length;
    return buildCountVerdict('同属性', cnt, required, unknown);
  }

  // 9. 特定の戦型指定（例: バランス型以外が2体以上）
  for (let i = 0; i < BASE_BATTLE_TYPES.length; i++) {
    const bt = BASE_BATTLE_TYPES[i];
    if (text.includes(`${bt}型`)) {
      const isExcept = text.includes(`${bt}型以外`);
      const known = pool.filter((p) => Boolean(p.baseBattle));
      const unknown = pool.length - known.length;
      const cnt = known.filter((p) =>
        isExcept ? p.baseBattle !== bt : p.baseBattle === bt
      ).length;
      return buildCountVerdict(
        `${bt}${isExcept ? '以外' : ''}`,
        cnt,
        required,
        unknown
      );
    }
  }

  // 10. 特定の撃種指定（反射 / 貫通）
  if (/反射/.test(text) || /貫通/.test(text)) {
    const targetHit = text.includes('反射') ? '反射' : '貫通';
    const isExcept = text.includes('以外');
    const known = pool.filter((p) => Boolean(p.hitType));
    const unknown = pool.length - known.length;
    const cnt = known.filter((p) =>
      isExcept ? p.hitType !== targetHit : p.hitType === targetHit
    ).length;
    return buildCountVerdict(
      `${targetHit}${isExcept ? '以外' : ''}`,
      cnt,
      required,
      unknown
    );
  }

  // 11. 特定の属性指定（火/水/木/光/闇）
  for (let i = 0; i < ATTR_LIST.length; i++) {
    const a = ATTR_LIST[i];
    if (text.includes(`${a}属性`)) {
      const isExcept = text.includes(`${a}属性以外`);
      const known = pool.filter((p) => Boolean(p.attr));
      const unknown = pool.length - known.length;
      const cnt = known.filter((p) =>
        isExcept ? p.attr !== a : p.attr === a
      ).length;
      return buildCountVerdict(
        `${a}属性${isExcept ? '以外' : ''}`,
        cnt,
        required,
        unknown
      );
    }
  }

  // 12. 特定の種族名指定（例: 聖騎士以外が2体以上 / 亜人族が2体以上）
  const raceMatch = text.match(
    /^(?:自身(?:以外|を除[いく]て?)?の?)?([^\s\u3000、。・/／]+?)(以外)?が\s*\d+\s*体以上/
  );
  if (raceMatch) {
    const rawTarget = raceMatch[1].trim();
    const isExcept = Boolean(raceMatch[2]);
    const isBlockedWord =
      /キャラ|星|★|☆|運極|ガチャ|その他|モンスター|限定|コラボ|獣神化|進化|神化|味方|パーティ|タイプ|属性|型/.test(
        rawTarget
      );
    if (rawTarget && !isBlockedWord) {
      const targetRace =
        rawTarget.endsWith('族') && rawTarget !== '魔族'
          ? rawTarget.slice(0, -1)
          : rawTarget;
      const known = pool.filter((p) => Boolean(p.race));
      const unknown = pool.length - known.length;
      const cnt = known.filter((p) => {
        const same = p.race === rawTarget || p.race === targetRace;
        return isExcept ? !same : same;
      }).length;
      return buildCountVerdict(
        `${targetRace}${isExcept ? '以外' : ''}`,
        cnt,
        required,
        unknown
      );
    }
  }

  return { status: 'manual', detail: '手動確認' };
}

// コネクト条件全体（「または」「/」OR ＆ 「かつ」「、」AND）を評価
export function evaluateConnectCondition(conditionText, selfIdx, slotProfiles) {
  const raw = String(conditionText || '').trim();
  if (!raw) return null;
  if (slotProfiles.length < 2) {
    return { status: 'manual', label: '2体以上で判定', detail: '' };
  }

  const orBranches = raw
    .split(/\s*(?:[、,]?\s*(?:または|もしくは|OR)|[\/／])\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const branchResults = orBranches.map((branch) => {
    const andClauses = branch
      .split(/\s*(?:かつ|、|&|＆|\+)\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    const results = andClauses.map((cl) =>
      evaluateSingleConnectClause(cl, selfIdx, slotProfiles)
    );
    const details = results.map((r) => r.detail).filter(Boolean).join(' / ');

    if (results.some((r) => r.status === 'ng')) {
      return { status: 'ng', detail: details };
    }
    if (results.every((r) => r.status === 'ok')) {
      return { status: 'ok', detail: details };
    }
    return { status: 'manual', detail: details };
  });

  const okBranch = branchResults.find((b) => b.status === 'ok');
  if (okBranch) {
    return { status: 'ok', label: '達成', detail: okBranch.detail };
  }
  const manualBranch = branchResults.find((b) => b.status === 'manual');
  if (manualBranch) {
    return { status: 'manual', label: '要確認', detail: manualBranch.detail };
  }
  return {
    status: 'ng',
    label: '不足',
    detail: branchResults[0]?.detail || '',
  };
}