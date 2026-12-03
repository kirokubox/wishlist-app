import { photoIdList } from "./helpers.js";
import { parseStoredData } from "./storage.js";
import type { OwnedItem, RefillItem, WishlistCandidate, WishlistData, WishlistTheme } from "./types.js";

// ---------- 追加型インポート ----------

export type ImportPreview = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  newThemes: WishlistTheme[];
  candidateAdds: { themeId: string; candidates: WishlistCandidate[] }[];
  newRefills: RefillItem[];
  newOwned: OwnedItem[];
  duplicateThemeCount: number;
  duplicateCandidateCount: number;
  duplicateRefillCount: number;
  duplicateOwnedCount: number;
};

export const sameTheme = (a: WishlistTheme, b: WishlistTheme) => a.id === b.id || (a.title === b.title && a.createdAt === b.createdAt);
export const sameCandidate = (a: WishlistCandidate, b: WishlistCandidate) => a.id === b.id || (a.shop === b.shop && a.price === b.price && a.createdAt === b.createdAt);
export const sameRefill = (a: RefillItem, b: RefillItem) => a.id === b.id || (a.purpose === b.purpose && a.productName === b.productName && a.createdAt === b.createdAt);
export const sameOwned = (a: OwnedItem, b: OwnedItem) => a.id === b.id || (a.name === b.name && a.createdAt === b.createdAt);

const failPreview = (message: string): ImportPreview => ({ valid: false, errors: [message], warnings: [], newThemes: [], candidateAdds: [], newRefills: [], newOwned: [], duplicateThemeCount: 0, duplicateCandidateCount: 0, duplicateRefillCount: 0, duplicateOwnedCount: 0 });

/** JSONの追加読み込み。写真は入らないので、写真のある候補・持ち物には警告を出す */
export const buildImportPreview = (text: string, existing: WishlistData): ImportPreview => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return failPreview("バックアップとして読み込めませんでした。ファイルを選び直してください");
  }
  const incoming = parseStoredData(parsed);
  if (!incoming) return failPreview("かいもの帳のバックアップではありません");
  const preview = buildDataPreview(incoming, existing);
  const importedWithPhoto = [...preview.newThemes.flatMap((t) => t.candidates), ...preview.candidateAdds.flatMap((g) => g.candidates)].filter((c) => photoIdList(c.photos).length > 0).length
    + preview.newOwned.filter((o) => o.photoId).length;
  if (importedWithPhoto > 0) preview.warnings.push(`写真はこのバックアップに含まれないため、取り込む候補・持ち物 ${importedWithPhoto} 件の写真はこの端末では表示されません`);
  return preview;
};

/** 読み込んだデータと今のデータの差分（JSON・写真つきZIPの追加読み込みで共通） */
export const buildDataPreview = (incoming: WishlistData, existing: WishlistData): ImportPreview => {
  const warnings: string[] = [];
  let duplicateThemeCount = 0, duplicateCandidateCount = 0, duplicateRefillCount = 0;
  const newThemes: WishlistTheme[] = [];
  const candidateAdds: { themeId: string; candidates: WishlistCandidate[] }[] = [];
  incoming.themes.forEach((theme) => {
    const existingTheme = existing.themes.find((current) => sameTheme(current, theme));
    if (!existingTheme) {
      newThemes.push(theme);
      return;
    }
    duplicateThemeCount += 1;
    const candidates = theme.candidates.filter((candidate) => {
      const dup = existingTheme.candidates.some((current) => sameCandidate(current, candidate));
      if (dup) duplicateCandidateCount += 1;
      return !dup;
    });
    if (candidates.length) candidateAdds.push({ themeId: existingTheme.id, candidates });
  });
  const newRefills = incoming.refillItems.filter((item) => {
    const dup = existing.refillItems.some((current) => sameRefill(current, item));
    if (dup) duplicateRefillCount += 1;
    return !dup;
  });
  let duplicateOwnedCount = 0;
  const newOwned = incoming.ownedItems.filter((item) => {
    const dup = existing.ownedItems.some((current) => sameOwned(current, item));
    if (dup) duplicateOwnedCount += 1;
    return !dup;
  });
  return { valid: true, errors: [], warnings, newThemes, candidateAdds, newRefills, newOwned, duplicateThemeCount, duplicateCandidateCount, duplicateRefillCount, duplicateOwnedCount };
};

/** 追加読み込みを今のデータへ反映する */
export const applyImportPreview = (current: WishlistData, preview: ImportPreview, stamp: string): WishlistData => ({
  themes: [...preview.newThemes, ...current.themes].map((theme) => {
    const add = preview.candidateAdds.find((g) => g.themeId === theme.id);
    return add ? { ...theme, candidates: [...theme.candidates, ...add.candidates], updatedAt: stamp } : theme;
  }),
  refillItems: [...preview.newRefills, ...current.refillItems],
  ownedItems: [...preview.newOwned, ...current.ownedItems],
});

/** 追加で入る写真ID（追加する候補・持ち物が参照していて、今の端末に無いもの） */
export const photoIdsToAdd = (preview: ImportPreview, existingPhotoIds: ReadonlySet<string>): string[] => [...new Set([
  ...preview.newThemes.flatMap((t) => t.candidates.flatMap((c) => photoIdList(c.photos))),
  ...preview.candidateAdds.flatMap((g) => g.candidates.flatMap((c) => photoIdList(c.photos))),
  ...preview.newOwned.flatMap((o) => (o.photoId ? [o.photoId] : [])),
])].filter((id) => !existingPhotoIds.has(id));
