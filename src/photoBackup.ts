import { DATA_VERSION, photoIdList } from "./helpers";
import { buildDataPreview, photoIdsToAdd } from "./importPreview";
import type { ImportPreview } from "./importPreview";
import { referencedPhotoIds } from "./ownedLogic";
import { fitImportedPhoto, getPhotos } from "./photoStore";
import { parseStoredData } from "./storage";
import type { WishlistData } from "./types";
import { createZipBlob, readZipEntries } from "./zip";

const JSON_NAME = "wishlist-backup.json";
const photoPath = (id: string) => `photos/${id}.jpg`;

export type MissingPhotoCandidate = {
  themeTitle: string;
  candidateName: string;
  photoCount: number;
};

export type MissingPhotos = {
  photoCount: number;
  candidates: MissingPhotoCandidate[];
};

export { referencedPhotoIds };

function missingPhotosOf(data: WishlistData, missingIds: ReadonlySet<string>): MissingPhotos {
  const candidates = data.themes.flatMap((theme) => theme.candidates.flatMap((candidate) => {
    const photoCount = photoIdList(candidate.photos).filter((id) => missingIds.has(id)).length;
    return photoCount > 0
      ? [{ themeTitle: theme.title, candidateName: candidate.shop.trim() || "店名なしの候補", photoCount }]
      : [];
  }));
  // 持ち物の写真は「持ち物：名前」と出す（v1.0.0）
  const owned = data.ownedItems.filter((item) => item.photoId && missingIds.has(item.photoId)).map((item) => ({ themeTitle: "持ち物", candidateName: item.name, photoCount: 1 }));
  return { photoCount: missingIds.size, candidates: [...candidates, ...owned] };
}

export async function buildPhotoBackup(data: WishlistData, exportedAt: string, date: string): Promise<{ blob: Blob; fileName: string; photoCount: number; missingPhotos: MissingPhotos }> {
  const ids = referencedPhotoIds(data);
  const photos = await getPhotos(ids);
  const availableIds = ids.filter((id) => photos.has(id));
  const missingPhotos = missingPhotosOf(data, new Set(ids.filter((id) => !photos.has(id))));
  const json = JSON.stringify({ version: DATA_VERSION, themes: data.themes, refillItems: data.refillItems, ownedItems: data.ownedItems, exportedAt }, null, 2);
  const files = [
    { path: JSON_NAME, blob: new Blob([json], { type: "application/json" }) },
    ...availableIds.map((id) => ({ path: photoPath(id), blob: photos.get(id)! })),
  ];
  return { blob: await createZipBlob(files, new Date(exportedAt)), fileName: `wishlist-backup-with-photos-${date}.zip`, photoCount: availableIds.length, missingPhotos };
}

export async function readPhotoBackup(file: Blob): Promise<{ data: WishlistData; photos: Map<string, Blob>; photoCount: number; missingPhotos: MissingPhotos }> {
  const entries = await readZipEntries(file);
  const json = entries.find((entry) => entry.path.replace(/^.*\//, "") === JSON_NAME);
  if (!json) throw new Error(`ZIPの中に ${JSON_NAME} がありません`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(await json.blob.text());
  } catch {
    throw new Error("ZIPのバックアップデータを読めませんでした");
  }
  const data = parseStoredData(parsed);
  if (!data) throw new Error("かいもの帳のバックアップではありません");
  const root = json.path.slice(0, json.path.length - JSON_NAME.length);
  const entriesByPath = new Map(entries.map((entry) => [entry.path.slice(root.length), entry.blob]));
  const ids = referencedPhotoIds(data);
  const photos = new Map<string, Blob>();
  for (const id of ids) {
    const blob = entriesByPath.get(photoPath(id));
    if (blob) photos.set(id, blob.type === "image/jpeg" ? blob : new Blob([blob], { type: "image/jpeg" }));
  }
  const missingPhotos = missingPhotosOf(data, new Set(ids.filter((id) => !photos.has(id))));
  return { data, photos, photoCount: photos.size, missingPhotos };
}

/**
 * 写真つきZIPから追加する（v1.0.0。最初の登録用）。今のデータは消さず、新しい分だけ足す。
 * 写真は、今の端末に同じIDの写真が無いものだけを入れる（既存の写真は上書きしない）。
 * 長辺1280pxを超える・JPEGでない写真は、候補写真と同じ圧縮をかけてから入れる。
 */
export async function readPhotoBackupForAdd(file: Blob, existing: WishlistData): Promise<{ preview: ImportPreview; photos: Map<string, Blob> }> {
  const backup = await readPhotoBackup(file);
  const preview = buildDataPreview(backup.data, existing);
  const wanted = [...new Set([
    ...preview.newThemes.flatMap((t) => t.candidates.flatMap((c) => photoIdList(c.photos))),
    ...preview.candidateAdds.flatMap((g) => g.candidates.flatMap((c) => photoIdList(c.photos))),
    ...preview.newOwned.flatMap((o) => (o.photoId ? [o.photoId] : [])),
  ])];
  const present = await getPhotos(wanted);
  const ids = photoIdsToAdd(preview, new Set(present.keys()));
  const photos = new Map<string, Blob>();
  for (const id of ids) {
    const blob = backup.photos.get(id);
    if (blob) photos.set(id, await fitImportedPhoto(blob));
  }
  const missing = ids.filter((id) => !photos.has(id)).length;
  if (missing > 0) preview.warnings.push(`ZIPに入っていない写真が ${missing} 枚あります。その候補・持ち物は「読込失敗」と表示されます`);
  return { preview, photos };
}
