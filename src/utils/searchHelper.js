// 共通処理：複数キーワード検索（OR / AND）

export function normalizeSearchText(str) {
    return String(str || '')
      .normalize('NFKC')
      .toLowerCase();
  }
  
  /**
   * カンマ（, / ， / 、）区切りで OR 検索、スペース区切りで AND 検索
   * 例: "大典太光世,三日月宗近" -> 大典太光世 OR 三日月宗近
   * 例: "書庫 火, 書庫 水"     -> (書庫 AND 火) OR (書庫 AND 水)
   */
  export function matchesMultiSearch(targetText, query) {
    const raw = String(query || '').trim();
    if (!raw) return true;
  
    const orGroups = raw
      .split(/[,，、]+/)
      .map((group) => group.trim())
      .filter(Boolean);
  
    if (orGroups.length === 0) return true;
  
    const normalizedTarget = normalizeSearchText(targetText);
  
    return orGroups.some((group) => {
      const andTokens = normalizeSearchText(group)
        .split(/\s+/)
        .filter(Boolean);
      if (andTokens.length === 0) return false;
      return andTokens.every((tk) => normalizedTarget.includes(tk));
    });
  }
  
  /**
   * 区切り記号や空白を除いて実質的な検索語があるか判定
   */
  export function hasEffectiveSearchQuery(query) {
    return String(query || '').replace(/[,，、\s]+/g, '').length > 0;
  }