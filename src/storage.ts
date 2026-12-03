import { CORRUPT_DATA_BACKUP_PREFIX, DATA_KEY, DATA_VERSION, DEFAULT_INTERVAL_MONTHS, OWNED_STATUSES, PRE_V4_BACKUP_PREFIX, PRE_V5_BACKUP_PREFIX, RELEASE_REASONS, categories, colorNames, emptyPhotos, mainPhotoId, makeId, normalizeThemeStatus, now, numOrNull, oneOf, sats, str, today } from "./helpers.js";
import type { CandidatePhotos, ItemColor, OwnedItem, RefillItem, ReleaseReason, Satisfaction, WishlistCandidate, WishlistData, WishlistTheme } from "./types.js";
import { normalizePriceHistory } from "./priceHistory.js";

// ---------- 読み込み・旧版変換 ----------

// v4で photoId（1枚）→ photos（3スロット）へ変更。旧データの写真は「全体」スロットへ移す。
export const normalizeCandidatePhotos = (item: Record<string, unknown>): CandidatePhotos => {
  const raw = item.photos;
  if (raw && typeof raw === "object") {
    const p = raw as Record<string, unknown>;
    return { tag: str(p.tag) || null, overall: str(p.overall) || null, fitting: str(p.fitting) || null };
  }
  return { tag: null, overall: str(item.photoId) || null, fitting: null };
};

export const normalizeCandidate = (value: unknown): WishlistCandidate | null => {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  return {
    id: str(item.id) || makeId(),
    shop: str(item.shop),
    price: numOrNull(item.price),
    priceHistory: normalizePriceHistory(item.priceHistory),
    memo: str(item.memo),
    photos: normalizeCandidatePhotos(item),
    createdAt: str(item.createdAt) || now(),
    updatedAt: str(item.updatedAt) || now(),
  };
};

export const normalizeTheme = (value: unknown): WishlistTheme | null => {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (!str(item.id) || !str(item.title)) return null;
  const rawSat = typeof item.satisfaction === "number" && sats.includes(item.satisfaction as Satisfaction) ? (item.satisfaction as Satisfaction) : null;
  return {
    id: str(item.id),
    title: str(item.title),
    category: oneOf(item.category, categories, "その他"),
    kind: str(item.kind).trim(),
    status: normalizeThemeStatus(item.status),
    releaseDate: str(item.releaseDate),
    reason: str(item.reason),
    memo: str(item.memo),
    purchasedDate: str(item.purchasedDate),
    purchasedPrice: numOrNull(item.purchasedPrice),
    purchaseNote: str(item.purchaseNote),
    purchasedCandidateId: str(item.purchasedCandidateId),
    satisfaction: rawSat,
    candidates: (Array.isArray(item.candidates) ? item.candidates : []).map(normalizeCandidate).filter(Boolean) as WishlistCandidate[],
    createdAt: str(item.createdAt) || now(),
    updatedAt: str(item.updatedAt) || now(),
  };
};

/**
 * v4→v5：補充の名前を最初の全角「：」で用途と商品名に分ける（前後の空白は除く）。
 * 「：」が無ければ全体を用途に。商品名が「商品名未確認」なら空にする。
 */
export const splitRefillName = (name: string): { purpose: string; productName: string } => {
  const at = name.indexOf("：");
  if (at < 0) return { purpose: name.trim(), productName: "" };
  const purpose = name.slice(0, at).trim();
  const product = name.slice(at + 1).trim();
  if (!purpose) return { purpose: name.trim(), productName: "" };
  return { purpose, productName: product === "商品名未確認" ? "" : product };
};

export const normalizeRefill = (value: unknown): RefillItem | null => {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const names = str(item.purpose).trim() ? { purpose: str(item.purpose).trim(), productName: str(item.productName).trim() } : splitRefillName(str(item.name));
  if (!str(item.id) || !names.purpose) return null;
  const interval = typeof item.intervalMonths === "number" && Number.isFinite(item.intervalMonths) ? Math.min(24, Math.max(1, Math.round(item.intervalMonths))) : DEFAULT_INTERVAL_MONTHS;
  return {
    id: str(item.id),
    ...names,
    intervalMonths: interval,
    purchases: (Array.isArray(item.purchases) ? item.purchases : []).map(str).filter(Boolean),
    resurfacedAt: str(item.resurfacedAt) || null,
    createdAt: str(item.createdAt) || now(),
    updatedAt: str(item.updatedAt) || now(),
  };
};

// 初期版（v1）のテーマ構造からの変換。
// 「補充する」テーマ→補充リスト、それ以外→軽量化した新テーマ。削除した項目は引き継がない。
export const convertV1 = (rawThemes: unknown[]): WishlistData => {
  const themes: WishlistTheme[] = [];
  const refillItems: RefillItem[] = [];
  rawThemes.forEach((value) => {
    if (!value || typeof value !== "object") return;
    const item = value as Record<string, unknown>;
    if (!str(item.id) || !str(item.title)) return;
    if (item.shoppingType === "補充する") {
      refillItems.push({
        id: str(item.id),
        ...splitRefillName(str(item.title)),
        intervalMonths: DEFAULT_INTERVAL_MONTHS,
        purchases: str(item.purchasedDate) ? [str(item.purchasedDate).slice(0, 10)] : [],
        resurfacedAt: null,
        createdAt: str(item.createdAt) || now(),
        updatedAt: str(item.updatedAt) || now(),
      });
      return;
    }
    const status = normalizeThemeStatus(item.status);
    const purchaseNote = [str(item.goodAfterPurchase), str(item.regretMemo)].filter(Boolean).join(" / ");
    const rawSat = typeof item.satisfaction === "number" && sats.includes(item.satisfaction as Satisfaction) ? (item.satisfaction as Satisfaction) : null;
    const candidates = (Array.isArray(item.candidates) ? item.candidates : []).map((c) => {
      if (!c || typeof c !== "object") return null;
      const cand = c as Record<string, unknown>;
      const shop = [str(cand.name), str(cand.shop)].filter(Boolean).join("・");
      return {
        id: str(cand.id) || makeId(),
        shop,
        price: numOrNull(cand.price),
        priceHistory: [],
        memo: str(cand.memo),
        photos: emptyPhotos(),
        createdAt: str(cand.createdAt) || now(),
        updatedAt: str(cand.updatedAt) || now(),
      } satisfies WishlistCandidate;
    }).filter(Boolean) as WishlistCandidate[];
    themes.push({
      id: str(item.id),
      title: str(item.title),
      category: oneOf(item.category, categories, "その他"),
      kind: "",
      status,
      releaseDate: str(item.releaseDate),
      reason: str(item.reason),
      memo: str(item.memo),
      purchasedDate: str(item.purchasedDate),
      purchasedPrice: numOrNull(item.purchasedPrice),
      purchaseNote,
      purchasedCandidateId: str(item.purchasedCandidateId),
      satisfaction: rawSat,
      candidates,
      createdAt: str(item.createdAt) || now(),
      updatedAt: str(item.updatedAt) || now(),
    });
  });
  return withBoughtThemesAsOwned({ themes, refillItems, ownedItems: [] });
};

const numOrNullMin0 = (v: unknown) => {
  const n = numOrNull(v);
  return n !== null && n >= 0 ? n : null;
};

// 持ち物の正規化（v1.0.0）。欠けた項目は空・null・[] で補い、一覧外の状態・色・理由は既定へ
export const normalizeOwnedItem = (value: unknown): OwnedItem | null => {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (!str(item.id) || !str(item.name).trim()) return null;
  const size = (item.size && typeof item.size === "object" ? item.size : {}) as Record<string, unknown>;
  const rawSat = typeof item.satisfaction === "number" && sats.includes(item.satisfaction as Satisfaction) ? (item.satisfaction as Satisfaction) : null;
  return {
    id: str(item.id),
    name: str(item.name).trim(),
    category: oneOf(item.category, categories, "その他"),
    kind: str(item.kind).trim(),
    color: colorNames.includes(item.color as ItemColor) ? (item.color as ItemColor) : null,
    tags: [...new Set((Array.isArray(item.tags) ? item.tags : []).map((t) => str(t).trim()).filter(Boolean))],
    photoId: str(item.photoId) || null,
    status: oneOf(item.status, OWNED_STATUSES, "持ってる"),
    price: numOrNullMin0(item.price),
    purchasedDate: str(item.purchasedDate),
    shop: str(item.shop),
    satisfaction: rawSat,
    purchaseNote: str(item.purchaseNote),
    modelNumber: str(item.modelNumber),
    warrantyUntil: str(item.warrantyUntil),
    size: { width: numOrNullMin0(size.width), depth: numOrNullMin0(size.depth), height: numOrNullMin0(size.height) },
    releasedDate: str(item.releasedDate),
    releaseReason: RELEASE_REASONS.includes(item.releaseReason as ReleaseReason) ? (item.releaseReason as ReleaseReason) : null,
    refillId: str(item.refillId) || null,
    themeId: str(item.themeId) || null,
    candidateId: str(item.candidateId) || null,
    memo: str(item.memo),
    createdAt: str(item.createdAt) || now(),
    updatedAt: str(item.updatedAt) || now(),
  };
};

/** ほしいものから買ったときの持ち物（v1.0.0）。写真は候補の「全体」→値札→試着の順 */
export const ownedFromTheme = (
  theme: WishlistTheme,
  purchase: { candidateId: string; date: string; price: number | null; satisfaction: Satisfaction | null; note: string; name?: string },
  stamp: string = now(),
  id: string = makeId(),
): OwnedItem => {
  const candidate = theme.candidates.find((c) => c.id === purchase.candidateId);
  return {
    id,
    name: (purchase.name ?? theme.title).trim() || theme.title,
    category: theme.category,
    kind: theme.kind,
    color: null,
    tags: [],
    photoId: candidate ? mainPhotoId(candidate.photos) : null,
    status: "持ってる",
    price: purchase.price,
    purchasedDate: purchase.date,
    shop: candidate?.shop ?? "",
    satisfaction: purchase.satisfaction,
    purchaseNote: purchase.note,
    modelNumber: "",
    warrantyUntil: "",
    size: { width: null, depth: null, height: null },
    releasedDate: "",
    releaseReason: null,
    refillId: null,
    themeId: theme.id,
    candidateId: candidate?.id ?? null,
    memo: "",
    createdAt: stamp,
    updatedAt: stamp,
  };
};

/** v4→v5：「買った」のテーマごとに、同じ内容の持ち物を1件作る（テーマは「買った」のまま残す） */
export const withBoughtThemesAsOwned = (data: WishlistData): WishlistData => {
  const made = data.themes
    .filter((t) => t.status === "買った" && !data.ownedItems.some((o) => o.themeId === t.id))
    .map((t) => ownedFromTheme(t, { candidateId: t.purchasedCandidateId, date: t.purchasedDate, price: t.purchasedPrice, satisfaction: t.satisfaction, note: t.purchaseNote }, t.updatedAt, `owned-${t.id}`));
  return made.length ? { ...data, ownedItems: [...made, ...data.ownedItems] } : data;
};

// localStorage・バックアップJSONの両方をここで受ける（v1配列 / v1バックアップ / v2〜v5）
export const parseStoredData = (parsed: unknown): WishlistData | null => {
  if (Array.isArray(parsed)) return convertV1(parsed);
  if (!parsed || typeof parsed !== "object") return null;
  const root = parsed as Record<string, unknown>;
  if (!Array.isArray(root.themes)) return null;
  if (root.version === 2 || root.version === 3 || root.version === 4 || root.version === DATA_VERSION || Array.isArray(root.refillItems)) {
    const data: WishlistData = {
      themes: (root.themes as unknown[]).map(normalizeTheme).filter(Boolean) as WishlistTheme[],
      refillItems: (Array.isArray(root.refillItems) ? root.refillItems : []).map(normalizeRefill).filter(Boolean) as RefillItem[],
      ownedItems: (Array.isArray(root.ownedItems) ? root.ownedItems : []).map(normalizeOwnedItem).filter(Boolean) as OwnedItem[],
    };
    // v5より前のデータだけ、買ったテーマから持ち物を作る（v5のデータでは作らない）
    return root.version === DATA_VERSION ? data : withBoughtThemesAsOwned(data);
  }
  return convertV1(root.themes as unknown[]);
};

export type LoadDataResult = {
  data: WishlistData;
  recovery: null | {
    backupKey: string | null;
    backupSucceeded: boolean;
  };
};

const emptyData = (): WishlistData => ({ themes: [], refillItems: [], ownedItems: [] });

const backUpUnreadableData = (raw: string): LoadDataResult["recovery"] => {
  const date = today().replaceAll("-", "");
  for (let suffix = 0; suffix < 100; suffix += 1) {
    const backupKey = `${CORRUPT_DATA_BACKUP_PREFIX}${date}${suffix === 0 ? "" : `-${suffix + 1}`}`;
    try {
      const existing = localStorage.getItem(backupKey);
      if (existing === raw) return { backupKey, backupSucceeded: true };
      if (existing !== null) continue;
      localStorage.setItem(backupKey, raw);
      return { backupKey, backupSucceeded: true };
    } catch {
      return { backupKey, backupSucceeded: false };
    }
  }
  return { backupKey: null, backupSucceeded: false };
};

export const loadData = (): LoadDataResult => {
  let raw: string | null;
  try {
    raw = localStorage.getItem(DATA_KEY);
  } catch {
    return { data: emptyData(), recovery: { backupKey: null, backupSucceeded: false } };
  }
  if (!raw) return { data: emptyData(), recovery: null };

  try {
    const parsed = JSON.parse(raw);
    const data = parseStoredData(parsed);
    if (!data) return { data: emptyData(), recovery: backUpUnreadableData(raw) };
    const version = !Array.isArray(parsed) && parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>).version : undefined;
    if (version !== DATA_VERSION) {
      // 旧形式を変換して上書きする前に、生の文字列を一度だけ退避しておく（v3・v4移行時と同じ保全）
      const backupKey = `${version === 4 ? PRE_V5_BACKUP_PREFIX : PRE_V4_BACKUP_PREFIX}${today().replaceAll("-", "")}`;
      if (!localStorage.getItem(backupKey)) {
        try {
          localStorage.setItem(backupKey, raw);
        } catch {
          // 容量不足などで退避できなくても、既存データの読み込みは続ける。
        }
      }
    }
    return { data, recovery: null };
  } catch {
    return { data: emptyData(), recovery: backUpUnreadableData(raw) };
  }
};
