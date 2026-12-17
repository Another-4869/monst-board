// キャラ性能データの解析・正式名称変換・ギミック判定ヘルパー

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
    GBキラー: '重力バリアキラー',
    DWキラー: 'ダメージウォールキラー',
    Cキラー: 'カウンターキラー',
    Fキラー: 'ファーストキラー',
    Vキラー: 'バイタルキラー',
    ビ破壊: 'ビットンブレイカー',
    シ破壊: 'シールドブレイカー',
    W破壊: 'ダブルブレイカー',
    Lスピードモード: 'ロングスピードモード',
    Lパワーモード: 'ロングパワーモード',
    Lシールドモード: 'ロングシールドモード',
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
  
    // 1. そのまま辞書に一致する場合（MS / LS / 反風 / SS短縮 など）
    if (ABILITY_NAME_DICT[body]) {
      return `${prefix}${ABILITY_NAME_DICT[body]}`;
    }
  
    // 2. 末尾に等級（EL / L / M / S）が付いている場合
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
  
  function parseConnectField(rawConnect) {
    const text = String(rawConnect || '').trim();
    if (!text) return { skills: [], condition: '' };
  
    const parts = text
      .split(/\s*[｜|]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
  
    return {
      skills: splitAbilityTokens(parts[0] || ''),
      condition: parts.slice(1).join(' / '),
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
  
    // 略称・正式名称のどちらでもテキスト検索にヒットさせる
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