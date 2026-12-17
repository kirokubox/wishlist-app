import { useNavigation } from "./navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { APP_NAME, APP_VERSION, DATA_KEY, DATA_VERSION, DEFAULT_INTERVAL_MONTHS, HINTS_DISMISSED_KEY, VIEW_KEY, categories, dateLabel, dateShort, emptyPhotos, fmtPrice, parseIntInput, isRefillVisible, kindOrder, KINDS, lastPurchase, makeId, nextShowDate, now, photoIdList, photoSlots, refillName, releaseDateLabel, satLabels, sats, today, themeStatusLabel } from "./helpers";
import { downloadBlob, downloadText } from "./fileUtils";
import { applyImportPreview, buildImportPreview } from "./importPreview";
import type { ImportPreview } from "./importPreview";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";
import { createMarkdown } from "./markdownExport";
import { Modal } from "./Modal";
import { ChipRow, KindPicker, KindStrip, LeftoverKindForm, OwnedDetail, OwnedForm, OwnedView, ReleaseForm, defaultOwnedFilter } from "./OwnedViews";
import type { OwnedDraftResult, OwnedFilter } from "./OwnedViews";
import { detachRefill, hasLeftover, leftoverFrom, purchasePriceAfterCandidateChange, sameKindOwned, shouldAskLeftover, unreferencedPhotoIds } from "./ownedLogic";
import { buildPhotoBackup, readPhotoBackup, readPhotoBackupForAdd } from "./photoBackup";
import type { MissingPhotos } from "./photoBackup";
import { addPhotos, compressImage, deletePhoto, photoErrorMessage, putPhoto, replacePhotos } from "./photoStore";
import { PhotoThumb } from "./PhotoThumb";
import { latestPriceChange, sortPriceHistory } from "./priceHistory";
import { loadData, ownedFromTheme, splitRefillName } from "./storage";
import { SummaryView } from "./SummaryView";
import { IconButton, OverflowMenu, UnitInput, YenInput } from "./ui";
import { refillIntervalLabel } from "./yearlySummary";
import type { ActiveView, Category, OwnedItem, PhotoSlot, RefillItem, Satisfaction, WishlistCandidate, WishlistData, WishlistTheme } from "./types";
import { TEXT_MAX } from "./textLimits";

// ---------- 本体 ----------

const emptyThemeDraft = { title: "", category: "その他" as Category, kind: "", releaseDate: "", reason: "", memo: "" };
const emptyCandidateDraft = { shop: "", price: "", memo: "" };

// 候補の入力途中を、タブの中だけに一時保存する（v0.6.2）。
// Androidではカメラを起動している間にタブが読み込み直されることがあり、入力途中の店名・金額・メモが消えていた。
// sessionStorage はタブを閉じれば消えるので、端末に残り続けない。写真はファイルの読み込みが途中で切れるため戻さない。
const CANDIDATE_DRAFT_KEY = "yuki-wishlist-candidate-draft";
type SavedCandidateDraft = { themeId: string; candidateId: string; shop: string; price: string; memo: string };
const loadCandidateDraft = (): SavedCandidateDraft | null => {
  try {
    const raw = sessionStorage.getItem(CANDIDATE_DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<SavedCandidateDraft>;
    if (typeof d.themeId !== "string" || !d.themeId) return null;
    const str = (v: unknown) => (typeof v === "string" ? v : "");
    return { themeId: d.themeId, candidateId: str(d.candidateId), shop: str(d.shop), price: str(d.price), memo: str(d.memo) };
  } catch {
    return null;
  }
};
const emptyPriceRecordDraft = () => ({ date: today(), price: "" });
type SlotDraft = { blob: Blob | null; previewUrl: string | null; removed: boolean };
const emptySlotDrafts = (): Record<PhotoSlot, SlotDraft> => ({
  tag: { blob: null, previewUrl: null, removed: false },
  overall: { blob: null, previewUrl: null, removed: false },
  fitting: { blob: null, previewUrl: null, removed: false },
});
const emptyPurchaseDraft = () => ({ name: "", candidateId: "", date: today(), price: "", priceAuto: false, satisfaction: "", note: "", endTheme: false });
const missingPhotosText = ({ photoCount, candidates }: MissingPhotos) => {
  if (photoCount === 0) return "";
  const names = candidates.map(({ themeTitle, candidateName, photoCount: count }) => `${themeTitle}（${candidateName}）${count}枚`).join("、");
  return `入らなかった写真 ${photoCount}枚：${names}`;
};
const blankOwned = (patch: Partial<OwnedItem> = {}): OwnedItem => {
  const stamp = now();
  return {
    id: makeId(), name: "", category: "服", kind: "", color: null, tags: [], photoId: null, status: "持ってる",
    price: null, purchasedDate: "", shop: "", satisfaction: null, purchaseNote: "", modelNumber: "", warrantyUntil: "",
    size: { width: null, depth: null, height: null }, releasedDate: "", releaseReason: null,
    refillId: null, themeId: null, candidateId: null, memo: "", createdAt: stamp, updatedAt: stamp, ...patch,
  };
};

// 確認・お知らせのダイアログ。onConfirm が無いときは「閉じる」だけのお知らせになる
type DialogState = { message: string; detail?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; onConfirm?: () => void };
// 操作直後のお知らせ。undo があるときは「取り消す」を出す。onDone は取り消されずに消えたときに走る（写真の後片付けなど）
type ToastState = { text: string; undo?: () => void; onDone?: () => void };
const TOAST_MS = 6000;

const loadDismissedHints = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(HINTS_DISMISSED_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
};

const MAIN_VIEWS: ActiveView[] = ["search", "owned", "refill", "summary"];

function App() {
  const [initialLoad] = useState(loadData);
  const [data, setDataState] = useState<WishlistData>(initialLoad.data);
  // 写真の後片付けで「変更後のデータ」をすぐ見るため、最新のデータを ref にも持つ。データの変更は必ず apply を通す
  const dataRef = useRef(data);
  const apply = (fn: (d: WishlistData) => WishlistData) => {
    const next = fn(dataRef.current);
    dataRef.current = next;
    setDataState(next);
    return next;
  };
  const { themes, refillItems, ownedItems } = data;
  const [saveBlocked, setSaveBlocked] = useState(Boolean(initialLoad.recovery));
  const [storageError, setStorageError] = useState("");
  /** 設定を開く前のタブ（設定の「‹」で戻る先。v0.6.0） */
  const [backView, setBackView] = useState<ActiveView>("search");
  const [activeView, setActiveView] = useState<ActiveView>(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      if (v === "bought") return "owned"; // v0.6.2までの「買った」タブは持ち物タブになった
      return MAIN_VIEWS.includes(v as ActiveView) ? (v as ActiveView) : "search";
    } catch {
      return "search";
    }
  });
  const [quickTheme, setQuickTheme] = useState("");
  const [quickRefill, setQuickRefill] = useState("");
  const [finishedOpen, setFinishedOpen] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [searchKind, setSearchKind] = useState<string | null>(null);
  const [ownedFilter, setOwnedFilter] = useState<OwnedFilter>(defaultOwnedFilter);
  const [ownedDetailId, setOwnedDetailId] = useState("");
  const [ownedForm, setOwnedForm] = useState<{ item: OwnedItem; isNew: boolean; focusBuy?: boolean } | null>(null);
  const [ownedDirty, setOwnedDirty] = useState(false);
  const [releaseId, setReleaseId] = useState("");
  const [leftoverAsk, setLeftoverAsk] = useState<{ refillId: string; productName: string } | null>(null);
  const [editingThemeId, setEditingThemeId] = useState("");
  const [themeDraft, setThemeDraft] = useState(emptyThemeDraft);
  const [restoredCandidateDraft] = useState(loadCandidateDraft);
  const [candidateFormThemeId, setCandidateFormThemeId] = useState(restoredCandidateDraft?.themeId ?? "");
  const [editingCandidateId, setEditingCandidateId] = useState(restoredCandidateDraft?.candidateId ?? "");
  const [candidateDraft, setCandidateDraft] = useState(() => restoredCandidateDraft
    ? { shop: restoredCandidateDraft.shop, price: restoredCandidateDraft.price, memo: restoredCandidateDraft.memo }
    : emptyCandidateDraft);
  const [priceRecordOpen, setPriceRecordOpen] = useState(false);
  const [priceRecordDraft, setPriceRecordDraft] = useState(emptyPriceRecordDraft);
  const [slotDrafts, setSlotDrafts] = useState<Record<PhotoSlot, SlotDraft>>(emptySlotDrafts());
  const [slotBusyCount, setSlotBusyCount] = useState(0); // 圧縮処理中のスロット数。処理中は保存を押せないようにする
  const [candidateSaving, setCandidateSaving] = useState(false);
  const [purchaseThemeId, setPurchaseThemeId] = useState("");
  const [purchaseDraft, setPurchaseDraft] = useState(emptyPurchaseDraft());
  const [editingRefillId, setEditingRefillId] = useState("");
  const [refillDraft, setRefillDraft] = useState({ purpose: "", productName: "", intervalMonths: String(DEFAULT_INTERVAL_MONTHS) });
  const [waitingOpen, setWaitingOpen] = useState(false);
  const [overlayPhoto, setOverlayPhoto] = useState<{ photoId: string; label: string; category?: Category; kind?: string } | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importPhotos, setImportPhotos] = useState<Map<string, Blob> | null>(null);
  const [importMessage, setImportMessage] = useState("");
  const [photoBackupBusy, setPhotoBackupBusy] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const confirmDiscard = (close: () => void) => setDialog({ message: "入力した内容を破棄しますか？", confirmLabel: "破棄", cancelLabel: "キャンセル", onConfirm: close });
  const [toast, setToastState] = useState<ToastState | null>(null);
  const toastRef = useRef<ToastState | null>(null);
  const [dismissedHints, setDismissedHints] = useState<string[]>(loadDismissedHints);

  /** お知らせを出す（前のお知らせが取り消されずに消えるときは、その後片付けを走らせる） */
  const showToast = (next: ToastState | null) => {
    const prev = toastRef.current;
    toastRef.current = next;
    setToastState(next);
    if (prev && prev !== next) prev.onDone?.();
  };
  const undoToast = () => {
    const current = toastRef.current;
    toastRef.current = null;
    setToastState(null);
    current?.undo?.();
  };

  useEffect(() => {
    if (saveBlocked) return;
    try {
      localStorage.setItem(DATA_KEY, JSON.stringify({ version: DATA_VERSION, themes, refillItems, ownedItems }));
      setStorageError("");
    } catch {
      setStorageError("保存できませんでした。画面を閉じず、設定からバックアップを保存してください。端末の空き容量も確認してください。");
    }
  }, [themes, refillItems, ownedItems, saveBlocked]);
  useEffect(() => {
    try {
      if (activeView !== "settings") localStorage.setItem(VIEW_KEY, activeView);
    } catch {
      setStorageError((current) => current || "画面の状態を端末へ保存できませんでした。端末の空き容量を確認してください。");
    }
  }, [activeView]);
  useEffect(() => {
    try {
      localStorage.setItem(HINTS_DISMISSED_KEY, JSON.stringify(dismissedHints));
    } catch {
      setStorageError((current) => current || "画面の状態を端末へ保存できませんでした。端末の空き容量を確認してください。");
    }
  }, [dismissedHints]);
  useEffect(() => {
    // 候補の入力中だけ一時保存し、閉じたら消す
    try {
      const themeExists = candidateFormThemeId !== "" && themes.some((t) => t.id === candidateFormThemeId);
      if (themeExists) {
        const saved: SavedCandidateDraft = { themeId: candidateFormThemeId, candidateId: editingCandidateId, ...candidateDraft };
        sessionStorage.setItem(CANDIDATE_DRAFT_KEY, JSON.stringify(saved));
      } else {
        sessionStorage.removeItem(CANDIDATE_DRAFT_KEY);
      }
    } catch {
      // 一時保存できなくても入力はそのまま続けられる
    }
  }, [candidateFormThemeId, editingCandidateId, candidateDraft, themes]);
  useEffect(() => {
    if (!restoredCandidateDraft || !themes.some((t) => t.id === restoredCandidateDraft.themeId)) return;
    showToast({ text: "入力途中の候補を戻しました。写真は選び直してください" });
    // 起動時の1回だけ
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => showToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /** どの候補・持ち物からも参照されなくなった写真だけを消す（持ち物は候補の写真を共有するため） */
  const dropUnreferencedPhotos = (ids: readonly (string | null | undefined)[]) => {
    unreferencedPhotoIds(ids, dataRef.current).forEach((id) => deletePhoto(id).catch(() => {}));
  };

  const updateThemes = (fn: (all: WishlistTheme[]) => WishlistTheme[]) => apply((d) => ({ ...d, themes: fn(d.themes) }));
  const updateRefills = (fn: (all: RefillItem[]) => RefillItem[]) => apply((d) => ({ ...d, refillItems: fn(d.refillItems) }));
  const updateOwned = (fn: (all: OwnedItem[]) => OwnedItem[]) => apply((d) => ({ ...d, ownedItems: fn(d.ownedItems) }));
  const updateTheme = (id: string, fn: (theme: WishlistTheme) => WishlistTheme) => updateThemes((all) => all.map((t) => (t.id === id ? { ...fn(t), updatedAt: now() } : t)));
  const updateRefill = (id: string, fn: (item: RefillItem) => RefillItem) => updateRefills((all) => all.map((r) => (r.id === id ? { ...fn(r), updatedAt: now() } : r)));
  const updateOwnedItem = (id: string, fn: (item: OwnedItem) => OwnedItem) => updateOwned((all) => all.map((o) => (o.id === id ? { ...fn(o), updatedAt: now() } : o)));

  /** 持ち物タブを、決めた絞り込みで開く（照らし合わせの「すべて」・集計・余りあり から） */
  const openOwned = (patch: Partial<OwnedFilter>) => {
    setOwnedFilter({ ...defaultOwnedFilter(), ...patch });
    setOverlayPhoto(null);
    setActiveView("owned");
  };
  const openOwnedDetail = (item: OwnedItem) => {
    setOverlayPhoto(null);
    setOwnedDetailId(item.id);
  };

  // ----- クイック追加（名前だけで登録できることを最優先） -----

  const submitQuickTheme = (e: FormEvent) => {
    e.preventDefault();
    const title = quickTheme.trim();
    if (!title) return;
    updateThemes((all) => [{ id: makeId(), title, category: "その他", kind: "", status: "未購入", releaseDate: "", reason: "", memo: "", purchasedDate: "", purchasedPrice: null, purchaseNote: "", purchasedCandidateId: "", satisfaction: null, candidates: [], createdAt: now(), updatedAt: now() }, ...all]);
    setQuickTheme("");
  };

  const submitQuickRefill = (e: FormEvent) => {
    e.preventDefault();
    const name = quickRefill.trim();
    if (!name) return;
    // 「用途：商品名」と打てば分けて入る。「：」が無ければ用途だけ
    const { purpose, productName } = splitRefillName(name);
    updateRefills((all) => [{ id: makeId(), purpose, productName, intervalMonths: DEFAULT_INTERVAL_MONTHS, purchases: [], resurfacedAt: null, createdAt: now(), updatedAt: now() }, ...all]);
    setQuickRefill("");
  };

  // ----- テーマ編集・削除 -----

  const startEditTheme = (theme: WishlistTheme) => {
    setEditingThemeId(theme.id);
    setThemeDraft({ title: theme.title, category: theme.category, kind: theme.kind, releaseDate: theme.releaseDate, reason: theme.reason, memo: theme.memo });
    closeCandidateForm();
    setPurchaseThemeId("");
  };

  const submitThemeEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!themeDraft.title.trim()) return;
    updateTheme(editingThemeId, (t) => ({ ...t, ...themeDraft, title: themeDraft.title.trim(), kind: themeDraft.kind.trim() }));
    setEditingThemeId("");
  };

  const stopTheme = (theme: WishlistTheme) => setDialog({
    message: `「${theme.title}」を見送りますか？`,
    detail: "「完了」へ移ります。あとから戻せます。",
    confirmLabel: "見送り",
    onConfirm: () => {
      updateTheme(theme.id, (t) => ({ ...t, status: "やめた" }));
      setEditingThemeId("");
      showToast({ text: `「${theme.title}」を見送りにしました`, undo: () => updateTheme(theme.id, (t) => ({ ...t, status: "未購入" })) });
    },
  });

  const restoreTheme = (theme: WishlistTheme) => {
    updateTheme(theme.id, (t) => ({ ...t, status: "未購入" }));
    setEditingThemeId("");
  };

  const deleteTheme = (theme: WishlistTheme) => setDialog({
    message: `「${theme.title}」を削除しますか？`,
    detail: "候補と写真も一緒に削除されます。このテーマから入れた持ち物は残ります。",
    confirmLabel: "削除",
    danger: true,
    onConfirm: () => {
      const ids = theme.candidates.flatMap((c) => photoIdList(c.photos));
      updateThemes((all) => all.filter((t) => t.id !== theme.id));
      dropUnreferencedPhotos(ids);
      setEditingThemeId("");
      setPurchaseThemeId("");
    },
  });

  // ----- 候補（店名が必須。写真・金額・メモは任意） -----

  // モーダルを閉じた・開き直した後に、前のフォームで選んだ写真の圧縮完了が遅れて届いても混入しないよう、
  // フォームの世代番号で古い処理結果を捨てる。
  const slotSessionRef = useRef(0);

  const resetSlotDrafts = () => {
    slotSessionRef.current += 1;
    setSlotDrafts((prev) => {
      photoSlots.forEach(({ key }) => {
        if (prev[key].previewUrl) URL.revokeObjectURL(prev[key].previewUrl!);
      });
      return emptySlotDrafts();
    });
  };

  const openCandidateForm = (themeId: string, candidate?: WishlistCandidate) => {
    setCandidateFormThemeId(themeId);
    setEditingCandidateId(candidate?.id ?? "");
    resetSlotDrafts();
    setCandidateDraft(candidate ? { shop: candidate.shop, price: candidate.price === null ? "" : String(candidate.price), memo: candidate.memo } : emptyCandidateDraft);
    setPriceRecordOpen(false);
    setPriceRecordDraft(emptyPriceRecordDraft());
    setEditingThemeId("");
    setPurchaseThemeId("");
  };

  const closeCandidateForm = () => {
    resetSlotDrafts();
    setCandidateFormThemeId("");
    setEditingCandidateId("");
    setCandidateDraft(emptyCandidateDraft);
    setPriceRecordOpen(false);
    setPriceRecordDraft(emptyPriceRecordDraft());
  };

  // 選択した瞬間に読み込み・圧縮してメモリ内Blobにする。
  // Androidの選択ファイル（content URI）は時間が経つと読めなくなることがあり、
  // 保存ボタンを押した時点で読むと静かに失敗するため、選択時に読み切ってしまう。
  const selectSlotFile = async (slot: PhotoSlot, file: File | undefined) => {
    if (!file) return;
    const session = slotSessionRef.current;
    setSlotBusyCount((n) => n + 1);
    try {
      const blob = await compressImage(file);
      if (session !== slotSessionRef.current) return; // フォームが閉じられた・開き直された後の遅延結果は捨てる
      setSlotDrafts((prev) => {
        if (prev[slot].previewUrl) URL.revokeObjectURL(prev[slot].previewUrl!);
        return { ...prev, [slot]: { blob, previewUrl: URL.createObjectURL(blob), removed: false } };
      });
    } catch (error) {
      if (session === slotSessionRef.current) setDialog({ message: `${photoSlots.find((s) => s.key === slot)?.label}の写真を読み込めませんでした。選び直してください。`, detail: photoErrorMessage(error) });
    } finally {
      setSlotBusyCount((n) => n - 1);
    }
  };

  const removeSlot = (slot: PhotoSlot) => {
    setSlotDrafts((prev) => {
      if (prev[slot].previewUrl) URL.revokeObjectURL(prev[slot].previewUrl!);
      return { ...prev, [slot]: { blob: null, previewUrl: null, removed: true } };
    });
  };

  const submitCandidate = async (theme: WishlistTheme, e: FormEvent) => {
    e.preventDefault();
    const shop = candidateDraft.shop.trim();
    if (!shop) return;
    const editing = editingCandidateId ? theme.candidates.find((c) => c.id === editingCandidateId) : undefined;
    setCandidateSaving(true);
    try {
      const newPhotos = emptyPhotos();
      const obsoletePhotoIds: string[] = [];
      for (const { key } of photoSlots) {
        const draft = slotDrafts[key];
        const existingId = editing?.photos[key] ?? null;
        if (draft.blob) {
          const photoId = makeId();
          await putPhoto(photoId, draft.blob);
          newPhotos[key] = photoId;
          if (existingId) obsoletePhotoIds.push(existingId);
        } else if (draft.removed) {
          if (existingId) obsoletePhotoIds.push(existingId);
        } else {
          newPhotos[key] = existingId;
        }
      }
      const price = candidateDraft.price.trim() === "" ? null : Number(candidateDraft.price);
      const fields = { shop, price: Number.isFinite(price as number) ? price : null, memo: candidateDraft.memo, photos: newPhotos };
      updateTheme(theme.id, (t) => ({
        ...t,
        candidates: editing
          ? t.candidates.map((c) => (c.id === editing.id ? { ...c, ...fields, updatedAt: now() } : c))
          : [...t.candidates, { id: makeId(), ...fields, priceHistory: [], createdAt: now(), updatedAt: now() }],
      }));
      // 差し替えた写真を持ち物がまだ使っていれば残す
      dropUnreferencedPhotos(obsoletePhotoIds);
      closeCandidateForm();
    } catch (error) {
      setDialog({ message: "写真の保存に失敗しました。もう一度お試しください。", detail: photoErrorMessage(error) });
    } finally {
      setCandidateSaving(false);
    }
  };

  const deleteCandidate = (theme: WishlistTheme, candidate: WishlistCandidate) => setDialog({
    message: `候補「${candidate.shop}」を削除しますか？`,
    detail: "写真も削除されます（持ち物で使っている写真は残ります）。",
    confirmLabel: "削除",
    danger: true,
    onConfirm: () => {
      updateTheme(theme.id, (t) => ({ ...t, candidates: t.candidates.filter((c) => c.id !== candidate.id) }));
      dropUnreferencedPhotos(photoIdList(candidate.photos));
    },
  });

  const addPriceRecord = (theme: WishlistTheme, candidate: WishlistCandidate) => {
    const price = Number(priceRecordDraft.price);
    if (!priceRecordDraft.date || priceRecordDraft.price.trim() === "" || !Number.isFinite(price) || price < 0) return;
    const record = { id: makeId(), date: priceRecordDraft.date, price, createdAt: now() };
    updateTheme(theme.id, (current) => ({
      ...current,
      candidates: current.candidates.map((item) => item.id === candidate.id
        ? { ...item, price, priceHistory: sortPriceHistory([...item.priceHistory, record]), updatedAt: now() }
        : item),
    }));
    setCandidateDraft((current) => ({ ...current, price: String(price) }));
    setPriceRecordOpen(false);
    setPriceRecordDraft(emptyPriceRecordDraft());
  };

  const deletePriceRecord = (theme: WishlistTheme, candidate: WishlistCandidate, recordId: string) => {
    const remaining = sortPriceHistory(candidate.priceHistory.filter((record) => record.id !== recordId));
    const price = remaining[0]?.price ?? null;
    updateTheme(theme.id, (current) => ({
      ...current,
      candidates: current.candidates.map((item) => item.id === candidate.id ? { ...item, price, priceHistory: remaining, updatedAt: now() } : item),
    }));
    setCandidateDraft((current) => ({ ...current, price: price === null ? "" : String(price) }));
  };

  // ----- 買った（v1.0.0：持ち物を1件作る。テーマは「このテーマを終える」がオンのときだけ終える） -----

  const startPurchase = (theme: WishlistTheme) => {
    setPurchaseThemeId(theme.id);
    // 発売予定のテーマ（1個買えば終わる物）は「終える」を最初からオン
    const first = theme.candidates[0];
    setPurchaseDraft({ ...emptyPurchaseDraft(), name: theme.title, candidateId: first?.id ?? "", ...purchasePriceAfterCandidateChange({ price: "", priceAuto: false }, first ?? null), endTheme: Boolean(theme.releaseDate) });
    setEditingThemeId("");
    closeCandidateForm();
  };

  const submitPurchase = (theme: WishlistTheme, e: FormEvent) => {
    e.preventDefault();
    const price = purchaseDraft.price.trim() === "" ? null : Number(purchaseDraft.price);
    const item = ownedFromTheme(theme, {
      candidateId: purchaseDraft.candidateId,
      date: purchaseDraft.date,
      price: Number.isFinite(price as number) ? price : null,
      satisfaction: purchaseDraft.satisfaction ? (Number(purchaseDraft.satisfaction) as Satisfaction) : null,
      note: purchaseDraft.note,
      name: purchaseDraft.name,
    });
    const endTheme = purchaseDraft.endTheme;
    const previousStatus = theme.status;
    apply((d) => ({
      ...d,
      ownedItems: [item, ...d.ownedItems],
      themes: endTheme ? d.themes.map((t) => (t.id === theme.id ? { ...t, status: "買った", updatedAt: now() } : t)) : d.themes,
    }));
    setPurchaseThemeId("");
    // 押し間違いは直後のお知らせから戻せる（作った持ち物を消し、テーマの状態を戻す）
    showToast({
      text: `「${item.name}」を持ち物に入れました`,
      undo: () => apply((d) => ({
        ...d,
        ownedItems: d.ownedItems.filter((o) => o.id !== item.id),
        themes: endTheme ? d.themes.map((t) => (t.id === theme.id ? { ...t, status: previousStatus, updatedAt: now() } : t)) : d.themes,
      })),
    });
  };

  // ----- 持ち物 -----

  const startAddOwned = () => setOwnedForm({
    item: blankOwned({
      category: ownedFilter.category ?? "服",
      kind: ownedFilter.kind ?? "",
      status: ownedFilter.status === "余り" ? "余り" : "持ってる",
    }),
    isNew: true,
  });

  const saveOwned = async ({ item, photo, removePhoto }: OwnedDraftResult) => {
    const isNew = ownedForm?.isNew ?? false;
    const previousPhotoId = item.photoId;
    let photoId = item.photoId;
    if (photo) {
      photoId = makeId();
      await putPhoto(photoId, photo);
    } else if (removePhoto) {
      photoId = null;
    }
    const saved: OwnedItem = { ...item, photoId, updatedAt: now() };
    updateOwned((all) => (isNew ? [saved, ...all] : all.map((o) => (o.id === saved.id ? saved : o))));
    if (previousPhotoId && previousPhotoId !== photoId) dropUnreferencedPhotos([previousPhotoId]);
    setOwnedForm(null);
    if (isNew) showToast({ text: `「${saved.name}」を持ち物に入れました` });
  };

  const deleteOwned = (item: OwnedItem) => setDialog({
    message: `「${item.name}」を削除しますか？`,
    detail: "記録ごと消えます。手放した記録を残したいときは「手放した」を使ってください。",
    confirmLabel: "削除",
    danger: true,
    onConfirm: () => {
      updateOwned((all) => all.filter((o) => o.id !== item.id));
      dropUnreferencedPhotos([item.photoId]);
      setOwnedDetailId("");
      setOwnedForm(null);
    },
  });

  const releaseOwned = (item: OwnedItem, date: string, reason: OwnedItem["releaseReason"]) => {
    updateOwnedItem(item.id, (o) => ({ ...o, status: "手放した", releasedDate: date, releaseReason: reason }));
    setReleaseId("");
    setOwnedDetailId("");
    showToast({
      text: `「${item.name}」を手放しにしました`,
      undo: () => updateOwnedItem(item.id, (o) => ({ ...o, status: item.status, releasedDate: item.releasedDate, releaseReason: item.releaseReason })),
    });
  };

  const backToOwned = (item: OwnedItem) => {
    updateOwnedItem(item.id, (o) => ({ ...o, status: "持ってる", releasedDate: "", releaseReason: null }));
    setOwnedDetailId("");
  };

  /** 余りを使い切った：確認なしで消し、取り消せるお知らせを出す（記録は残さない） */
  const useUpLeftover = (item: OwnedItem) => {
    const index = dataRef.current.ownedItems.findIndex((o) => o.id === item.id);
    updateOwned((all) => all.filter((o) => o.id !== item.id));
    setOwnedDetailId("");
    showToast({
      text: `「${item.name}」を使い切りました`,
      undo: () => updateOwned((all) => {
        const next = [...all];
        next.splice(Math.max(0, Math.min(index, next.length)), 0, item);
        return next;
      }),
      onDone: () => dropUnreferencedPhotos([item.photoId]),
    });
  };

  // ----- 補充リスト -----

  const buyRefill = (item: RefillItem) => {
    updateRefill(item.id, (r) => ({ ...r, purchases: [today(), ...r.purchases], resurfacedAt: null }));
    // 押し間違いは直後のお知らせから戻せる（押す前の購入履歴と再表示の状態へ戻す）
    showToast({ text: `「${refillName(item)}」を買ったにしました`, undo: () => updateRefill(item.id, (r) => ({ ...r, purchases: item.purchases, resurfacedAt: item.resurfacedAt })) });
  };

  const resurfaceRefill = (item: RefillItem) => updateRefill(item.id, (r) => ({ ...r, resurfacedAt: today() }));

  const undoRefillPurchase = (item: RefillItem) => setDialog({
    message: `「${refillName(item)}」の前回の購入記録（${dateLabel(lastPurchase(item))}）を取り消しますか？`,
    confirmLabel: "購入を取り消す",
    danger: true,
    onConfirm: () => updateRefill(item.id, (r) => ({ ...r, purchases: r.purchases.slice(1) })),
  });

  const startEditRefill = (item: RefillItem) => {
    setEditingRefillId(item.id);
    setRefillDraft({ purpose: item.purpose, productName: item.productName, intervalMonths: String(item.intervalMonths) });
  };

  const submitRefillEdit = (e: FormEvent) => {
    e.preventDefault();
    const purpose = refillDraft.purpose.trim();
    if (!purpose) return;
    const before = refillItems.find((r) => r.id === editingRefillId);
    const productName = refillDraft.productName.trim();
    const interval = Math.min(24, Math.max(1, Math.round(Number(refillDraft.intervalMonths)) || DEFAULT_INTERVAL_MONTHS));
    updateRefill(editingRefillId, (r) => ({ ...r, purpose, productName, intervalMonths: interval }));
    setEditingRefillId("");
    // 商品名を変えたときだけ、前の商品が残っているかを1回だけ聞く
    if (before && shouldAskLeftover(before.productName, productName)) {
      const previous = before.productName.trim();
      setDialog({
        message: `前の「${previous}」はまだ残っていますか？`,
        detail: "残っていれば、持ち物の「余り」に入れておけます。",
        confirmLabel: "あり",
        cancelLabel: "なし",
        onConfirm: () => setLeftoverAsk({ refillId: before.id, productName: previous }),
      });
    }
  };

  const addLeftover = (kind: string) => {
    if (!leftoverAsk) return;
    const item = leftoverFrom({ id: leftoverAsk.refillId }, leftoverAsk.productName, kind, now(), makeId());
    updateOwned((all) => [item, ...all]);
    setLeftoverAsk(null);
    showToast({ text: `「${item.name}」を余りに入れました`, undo: () => updateOwned((all) => all.filter((o) => o.id !== item.id)) });
  };

  const deleteRefill = (item: RefillItem) => setDialog({
    message: `「${refillName(item)}」を補充リストから削除しますか？`,
    detail: hasLeftover(ownedItems, item.id) ? "購入履歴も消えます。この補充の余りは持ち物に残ります。" : "購入履歴も消えます。",
    confirmLabel: "削除",
    danger: true,
    onConfirm: () => {
      apply((d) => ({ ...d, refillItems: d.refillItems.filter((r) => r.id !== item.id), ownedItems: detachRefill(d.ownedItems, item.id, now()) }));
      setEditingRefillId("");
    },
  });

  // ----- 入出力 -----

  const exportJson = () => downloadText(`wishlist-backup-${today()}.json`, JSON.stringify({ version: DATA_VERSION, themes, refillItems, ownedItems, exportedAt: now() }, null, 2), "application/json");
  const exportWithPhotos = async () => {
    setPhotoBackupBusy(true);
    setImportMessage("");
    try {
      const backup = await buildPhotoBackup(dataRef.current, now(), today());
      downloadBlob(backup.fileName, backup.blob);
      if (backup.missingPhotos.photoCount > 0) {
        const detail = missingPhotosText(backup.missingPhotos);
        setImportMessage(`写真つきバックアップを保存しました（写真 ${backup.photoCount} 枚・入らなかった写真 ${backup.missingPhotos.photoCount} 枚）`);
        setDialog({
          message: "写真つきバックアップを保存しました",
          detail: `読み出せた写真だけをZIPへ入れました。${detail}。候補や持ち物を開き、写真を撮り直してください。`,
        });
      } else {
        setImportMessage(`写真つきバックアップを保存しました（写真 ${backup.photoCount} 枚）`);
      }
    } catch (error) {
      setDialog({ message: "写真つきバックアップを保存できませんでした", detail: photoErrorMessage(error) });
    } finally {
      setPhotoBackupBusy(false);
    }
  };
  const choosePhotoBackup = async (file?: File) => {
    if (!file) return;
    setImportMessage("写真つきバックアップを確認しています…");
    try {
      const backup = await readPhotoBackup(file);
      const candidateCount = backup.data.themes.reduce((sum, theme) => sum + theme.candidates.length, 0);
      const missingDetail = missingPhotosText(backup.missingPhotos);
      setImportMessage("");
      setDialog({
        message: "写真つきバックアップから戻しますか？",
        detail: `いまのテーマ・候補・持ち物・補充・写真を、ZIPの内容（テーマ ${backup.data.themes.length}件・候補 ${candidateCount}件・持ち物 ${backup.data.ownedItems.length}件・補充 ${backup.data.refillItems.length}件・写真 ${backup.photoCount}枚）へ入れ替えます。${missingDetail ? `${missingDetail}はZIPに含まれていないため、復元後に「読込失敗」と表示されます。` : ""}この操作は取り消せません。`,
        confirmLabel: "復元",
        danger: true,
        onConfirm: () => {
          setImportMessage("写真つきバックアップから戻しています…");
          replacePhotos(backup.photos)
            .then(() => {
              setSaveBlocked(false);
              apply(() => backup.data);
              setImportPreview(null);
              setImportPhotos(null);
              setImportMessage(backup.missingPhotos.photoCount > 0
                ? `写真つきバックアップから戻しました（写真 ${backup.photoCount} 枚・入っていなかった写真 ${backup.missingPhotos.photoCount} 枚）`
                : `写真つきバックアップから戻しました（写真 ${backup.photoCount} 枚）`);
            })
            .catch((error) => setDialog({ message: "写真を復元できませんでした", detail: photoErrorMessage(error) }));
        },
      });
    } catch (error) {
      setImportMessage("");
      setDialog({ message: "写真つきバックアップを読めませんでした", detail: photoErrorMessage(error) });
    }
  };
  /** 写真つきバックアップから、新しい分だけ足す（今のデータと写真は消さない。v1.0.0） */
  const choosePhotoBackupForAdd = async (file?: File) => {
    if (!file) return;
    setImportPreview(null);
    setImportPhotos(null);
    setImportMessage("写真つきバックアップを確認しています…");
    try {
      const result = await readPhotoBackupForAdd(file, dataRef.current);
      setImportMessage("");
      setImportPreview(result.preview);
      setImportPhotos(result.photos);
    } catch (error) {
      setImportMessage("");
      setDialog({ message: "写真つきバックアップを読めませんでした", detail: photoErrorMessage(error) });
    }
  };
  const exportMarkdown = () => downloadText(`wishlist-export-${today()}.md`, createMarkdown(dataRef.current), "text/markdown");
  const readImportFile = async (file?: File) => {
    setImportMessage("");
    setImportPreview(null);
    setImportPhotos(null);
    if (file) setImportPreview(buildImportPreview(await file.text(), dataRef.current));
  };
  const applyImport = async () => {
    if (!importPreview?.valid) return;
    const preview = importPreview;
    const photos = importPhotos;
    if (photos && photos.size > 0) {
      setImportMessage("写真を保存しています…");
      try {
        await addPhotos(photos);
      } catch (error) {
        setImportMessage("");
        setDialog({ message: "写真を保存できませんでした。何も追加していません。", detail: photoErrorMessage(error) });
        return;
      }
    }
    setSaveBlocked(false);
    apply((current) => applyImportPreview(current, preview, now()));
    const candidateCount = preview.candidateAdds.reduce((n, g) => n + g.candidates.length, 0) + preview.newThemes.reduce((n, t) => n + t.candidates.length, 0);
    setImportMessage(`追加しました：テーマ ${preview.newThemes.length} 件、候補 ${candidateCount} 件、持ち物 ${preview.newOwned.length} 件、補充 ${preview.newRefills.length} 件${photos ? `、写真 ${photos.size} 枚` : ""}（すでにあるので飛ばした分：テーマ ${preview.duplicateThemeCount}・候補 ${preview.duplicateCandidateCount}・持ち物 ${preview.duplicateOwnedCount}・補充 ${preview.duplicateRefillCount}）`);
    setImportPreview(null);
    setImportPhotos(null);
  };

  const startWithEmptyData = () => setDialog({
    message: "空の状態から新しく始めますか？",
    detail: initialLoad.recovery?.backupSucceeded
      ? `読めなかった元データは「${initialLoad.recovery.backupKey}」へ退避してあります。`
      : "元データを別の場所へ退避できていません。新しく始めると、現在の保存キーは空のデータで置き換わります。",
    confirmLabel: "新しく始める",
    danger: true,
    onConfirm: () => {
      setImportPreview(null);
      setImportPhotos(null);
      setImportMessage("");
      apply(() => ({ themes: [], refillItems: [], ownedItems: [] }));
      setSaveBlocked(false);
    },
  });

  // ----- 表示用データ -----

  const matchesKeyword = (theme: WishlistTheme, keyword: string) => {
    if (!keyword.trim()) return true;
    const text = [theme.title, theme.kind, theme.reason, theme.memo, ...theme.candidates.flatMap((c) => [c.shop, c.memo])].join(" ").toLowerCase();
    return text.includes(keyword.toLowerCase());
  };
  const themeKinds = [...new Set(themes.filter((t) => t.status === "未購入" && t.kind).map((t) => t.kind))]
    .sort((a, b) => kindOrder(null, a) - kindOrder(null, b) || a.localeCompare(b, "ja"));
  const kindFilter = searchKind && themeKinds.includes(searchKind) ? searchKind : null;
  const searchThemes = themes.filter((t) => matchesKeyword(t, searchKeyword) && (kindFilter === null || t.kind === kindFilter));
  const activeSearchThemes = searchThemes.filter((t) => t.status === "未購入");
  const scheduledThemes = activeSearchThemes.filter((t) => t.releaseDate).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
  const candidateThemes = activeSearchThemes.filter((t) => !t.releaseDate && t.candidates.length > 0);
  const themeOnlyThemes = activeSearchThemes.filter((t) => !t.releaseDate && t.candidates.length === 0);
  const finishedThemes = searchThemes.filter((t) => t.status !== "未購入").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const visibleRefills = refillItems.filter(isRefillVisible);
  const waitingRefills = refillItems.filter((item) => !isRefillVisible(item)).sort((a, b) => nextShowDate(a).localeCompare(nextShowDate(b)));

  const editingTheme = editingThemeId ? themes.find((t) => t.id === editingThemeId) : undefined;
  const candidateFormTheme = candidateFormThemeId ? themes.find((t) => t.id === candidateFormThemeId) : undefined;
  const purchaseTheme = purchaseThemeId ? themes.find((t) => t.id === purchaseThemeId) : undefined;
  const editingRefill = editingRefillId ? refillItems.find((r) => r.id === editingRefillId) : undefined;
  const ownedDetail = ownedDetailId ? ownedItems.find((o) => o.id === ownedDetailId) : undefined;
  const releaseItem = releaseId ? ownedItems.find((o) => o.id === releaseId) : undefined;
  const themeDirty = Boolean(editingTheme && JSON.stringify(themeDraft) !== JSON.stringify({ title: editingTheme.title, category: editingTheme.category, kind: editingTheme.kind, releaseDate: editingTheme.releaseDate, reason: editingTheme.reason, memo: editingTheme.memo }));
  const editingCandidate = candidateFormTheme?.candidates.find((c) => c.id === editingCandidateId);
  const candidateInitial = editingCandidate ? { shop: editingCandidate.shop, price: editingCandidate.price === null ? "" : String(editingCandidate.price), memo: editingCandidate.memo } : emptyCandidateDraft;
  const candidateDirty = Boolean(candidateFormTheme && (JSON.stringify(candidateDraft) !== JSON.stringify(candidateInitial)
    || slotBusyCount > 0 || photoSlots.some(({ key }) => slotDrafts[key].blob !== null || slotDrafts[key].removed)
    || (priceRecordOpen && (priceRecordDraft.price !== "" || priceRecordDraft.date !== today()))));
  const purchaseInitialPrice = purchaseTheme?.candidates[0]?.price;
  const purchaseDirty = Boolean(purchaseTheme && (purchaseDraft.name !== purchaseTheme.title
    || purchaseDraft.candidateId !== (purchaseTheme.candidates[0]?.id ?? "")
    || purchaseDraft.date !== today() || purchaseDraft.price !== (purchaseInitialPrice == null ? "" : String(purchaseInitialPrice))
    || purchaseDraft.satisfaction !== "" || purchaseDraft.note !== "" || purchaseDraft.endTheme !== Boolean(purchaseTheme.releaseDate)));
  const refillDirty = Boolean(editingRefill && (refillDraft.purpose !== editingRefill.purpose || refillDraft.productName !== editingRefill.productName || refillDraft.intervalMonths !== String(editingRefill.intervalMonths)));

  // ----- 初回だけ見せる説明 -----

  const dismissHint = (key: string) => setDismissedHints((prev) => (prev.includes(key) ? prev : [...prev, key]));
  const refillHintText = `「買った」を押すと一度消えて、${DEFAULT_INTERVAL_MONTHS}ヶ月後（品目ごとに変更可）にまた表示されます。`;

  // ----- モーダル内フォーム -----

  const renderThemeEditForm = (theme: WishlistTheme) => (
    <form className="modal-form" onSubmit={submitThemeEdit}>
      <label>テーマ名<input maxLength={TEXT_MAX.name} value={themeDraft.title} onChange={(e) => setThemeDraft({ ...themeDraft, title: e.target.value })} required /></label>
      <div className="grid-2">
        <label>カテゴリ<select value={themeDraft.category} onChange={(e) => {
          const category = e.target.value as Category;
          // 前のカテゴリの一覧にある種類は、カテゴリを変えたら外す（自由に打った種類は残す）
          const kind = KINDS[themeDraft.category].includes(themeDraft.kind) && !KINDS[category].includes(themeDraft.kind) ? "" : themeDraft.kind;
          setThemeDraft({ ...themeDraft, category, kind });
        }}>{categories.map((v) => <option key={v}>{v}</option>)}</select></label>
        <label>発売日（任意）<input type="date" value={themeDraft.releaseDate} onChange={(e) => setThemeDraft({ ...themeDraft, releaseDate: e.target.value })} /></label>
      </div>
      <KindPicker key={themeDraft.category} category={themeDraft.category} value={themeDraft.kind} onChange={(kind) => setThemeDraft({ ...themeDraft, kind })} />
      <label>ほしい理由<textarea value={themeDraft.reason} onChange={(e) => setThemeDraft({ ...themeDraft, reason: e.target.value })} placeholder="なぜほしいのか。あとで冷静に見返す用" /></label>
      <label>メモ<textarea maxLength={TEXT_MAX.memo} value={themeDraft.memo} onChange={(e) => setThemeDraft({ ...themeDraft, memo: e.target.value })} /></label>
      <div className="action-row sub-actions">
        {theme.status === "未購入"
          ? <button type="button" className="text-btn danger" onClick={() => stopTheme(theme)}>見送り</button>
          : <button type="button" className="text-btn" onClick={() => restoreTheme(theme)}><Icon name="rotate-ccw" size={18} />ほしいものに戻す</button>}
      </div>
      <div className="action-row form-actions split">
        <button type="button" className="btn danger-soft" onClick={() => deleteTheme(theme)}>削除</button>
        <button className="btn primary" type="submit">保存</button>
      </div>
    </form>
  );

  const renderCandidateForm = (theme: WishlistTheme) => {
    const editing = editingCandidateId ? theme.candidates.find((c) => c.id === editingCandidateId) : undefined;
    return (
      <form className="modal-form" onSubmit={(e) => submitCandidate(theme, e)}>
        <p className="meta form-context">{theme.title}</p>
        <div>
          <span className="field-title">写真（任意）</span>
          <div className="slot-row">
            {photoSlots.map(({ key, label }) => {
              const draft = slotDrafts[key];
              const existingId = editing && !draft.removed ? editing.photos[key] : null;
              const hasPhoto = Boolean(draft.previewUrl || existingId);
              return (
                <div className="slot" key={key}>
                  <span className="slot-label">{label}</span>
                  <label className="slot-box">
                    <input type="file" accept="image/*" aria-label={`${label}の写真を選ぶ`} onChange={(e) => { selectSlotFile(key, e.target.files?.[0]); e.currentTarget.value = ""; }} />
                    {draft.previewUrl
                      ? <img src={draft.previewUrl} alt="" className="slot-img" />
                      : existingId
                        ? <PhotoThumb photoId={existingId} className="slot-img" />
                        : <span className="slot-hint"><Icon name="camera" />追加</span>}
                  </label>
                  {hasPhoto && <button type="button" className="slot-remove" onClick={() => removeSlot(key)} aria-label={`${label}の写真を外す`}><Icon name="x" size={14} /></button>}
                </div>
              );
            })}
          </div>
        </div>
        <label>店名・サイト名（必須）<input maxLength={TEXT_MAX.name} value={candidateDraft.shop} onChange={(e) => setCandidateDraft({ ...candidateDraft, shop: e.target.value })} required placeholder="例：ユニクロ 〇〇店" /></label>
        <div className="grid-2">
          <label>価格（任意）<YenInput value={candidateDraft.price} onChange={(v) => setCandidateDraft({ ...candidateDraft, price: v })} /></label>
          <label>メモ（任意）<input maxLength={TEXT_MAX.memo} value={candidateDraft.memo} onChange={(e) => setCandidateDraft({ ...candidateDraft, memo: e.target.value })} /></label>
        </div>
        {editing && (
          <section className="price-history-block">
            <div className="price-history-head">
              <span className="field-title">価格の履歴</span>
              {!priceRecordOpen && <button type="button" className="btn small" onClick={() => setPriceRecordOpen(true)}>価格を追加</button>}
            </div>
            {priceRecordOpen && (
              <div className="price-record-form">
                <div className="grid-2 date-amount">
                  <label>日付<input type="date" value={priceRecordDraft.date} onChange={(e) => setPriceRecordDraft({ ...priceRecordDraft, date: e.target.value })} /></label>
                  <label>金額<YenInput value={priceRecordDraft.price} onChange={(v) => setPriceRecordDraft({ ...priceRecordDraft, price: v })} /></label>
                </div>
                <button type="button" className="btn primary small" disabled={!priceRecordDraft.date || priceRecordDraft.price.trim() === ""} onClick={() => addPriceRecord(theme, editing)}>追加</button>
                <button type="button" className="text-btn" onClick={() => { setPriceRecordOpen(false); setPriceRecordDraft(emptyPriceRecordDraft()); }}>キャンセル</button>
              </div>
            )}
            {sortPriceHistory(editing.priceHistory).length > 0 ? (
              <ul className="price-history-list">
                {sortPriceHistory(editing.priceHistory).map((record) => (
                  <li key={record.id}>
                    <span className="nowrap">{dateLabel(record.date)}</span><b className="nowrap">{fmtPrice(record.price)}</b>
                    <button type="button" className="icon-btn price-delete" aria-label={`${dateLabel(record.date)}の値段記録を削除`} onClick={() => deletePriceRecord(theme, editing, record.id)}><Icon name="x" size={16} /></button>
                  </li>
                ))}
              </ul>
            ) : <p className="meta">記録はまだありません。今の金額だけの候補もそのまま使えます。</p>}
          </section>
        )}
        <div className={`action-row form-actions${editing ? " split" : ""}`}>
          {editing && <button type="button" className="btn danger-soft" onClick={() => deleteCandidate(theme, editing)}>削除</button>}
          <button className="btn primary" type="submit" disabled={candidateSaving || slotBusyCount > 0}>{candidateSaving ? "保存中…" : slotBusyCount > 0 ? "写真を処理中…" : editing ? "候補を保存" : "候補を追加"}</button>
        </div>
      </form>
    );
  };

  const renderPurchaseForm = (theme: WishlistTheme) => (
    <form className="modal-form" onSubmit={(e) => submitPurchase(theme, e)}>
      <p className="meta form-context">{theme.title}</p>
      <label>持ち物の名前<input maxLength={TEXT_MAX.name} value={purchaseDraft.name} onChange={(e) => setPurchaseDraft({ ...purchaseDraft, name: e.target.value })} placeholder={theme.title} /></label>
      {theme.candidates.length > 0 && (
        <label>買った候補<select value={purchaseDraft.candidateId} onChange={(e) => {
          const candidateId = e.target.value;
          const candidate = theme.candidates.find((c) => c.id === candidateId) ?? null;
          setPurchaseDraft((prev) => ({ ...prev, candidateId, ...purchasePriceAfterCandidateChange(prev, candidate) }));
        }}>
          <option value="">テーマそのもの（候補以外）</option>
          {theme.candidates.map((c) => <option key={c.id} value={c.id}>{c.shop}{c.price !== null ? `（${fmtPrice(c.price)}）` : ""}</option>)}
        </select></label>
      )}
      <div className="grid-2 date-amount">
        <label>購入日<input type="date" value={purchaseDraft.date} onChange={(e) => setPurchaseDraft({ ...purchaseDraft, date: e.target.value })} /></label>
        <label>価格（任意）<YenInput value={purchaseDraft.price} onChange={(v) => setPurchaseDraft({ ...purchaseDraft, price: v, priceAuto: false })} />{purchaseDraft.priceAuto && <span className="meta">候補の値段を入れています。変えられます</span>}</label>
      </div>
      <label>満足度（任意・あとからでも）<select value={purchaseDraft.satisfaction} onChange={(e) => setPurchaseDraft({ ...purchaseDraft, satisfaction: e.target.value })}>
        <option value="">未記入</option>
        {sats.map((v) => <option key={v} value={v}>{v}：{satLabels[v]}</option>)}
      </select></label>
      <label>一言（任意）<input maxLength={TEXT_MAX.memo} value={purchaseDraft.note} onChange={(e) => setPurchaseDraft({ ...purchaseDraft, note: e.target.value })} placeholder="よかった点・後悔など" /></label>
      <label className="switch-row">
        <span className="switch-text">
          <span>テーマを完了</span>
          <span className="meta">{purchaseDraft.endTheme ? "ほしいものから「完了」へ移します" : "テーマはほしいものに残ります"}</span>
        </span>
        <input type="checkbox" role="switch" className="switch" checked={purchaseDraft.endTheme} onChange={(e) => setPurchaseDraft({ ...purchaseDraft, endTheme: e.target.checked })} />
      </label>
      <div className="action-row form-actions">
        <button className="btn primary" type="submit"><Icon name="circle-check" size={18} />持ち物に追加</button>
      </div>
    </form>
  );

  const renderRefillEditForm = (item: RefillItem) => (
    <form className="modal-form" onSubmit={submitRefillEdit}>
      <label>用途<input maxLength={TEXT_MAX.memo} value={refillDraft.purpose} onChange={(e) => setRefillDraft({ ...refillDraft, purpose: e.target.value })} required placeholder="例：シャンプー" /></label>
      <label>商品名（任意）<input maxLength={TEXT_MAX.name} value={refillDraft.productName} onChange={(e) => setRefillDraft({ ...refillDraft, productName: e.target.value })} placeholder="いま使っている商品" /></label>
      <label>再表示までの月数<UnitInput unit="ヶ月" value={refillDraft.intervalMonths} onChange={(v) => setRefillDraft({ ...refillDraft, intervalMonths: v })} /></label>
      <div className="action-row form-actions split">
        <button type="button" className="btn danger-soft" onClick={() => deleteRefill(item)}>削除</button>
        <button className="btn primary" type="submit">保存</button>
      </div>
    </form>
  );

  // ----- カード・行の表示 -----

  const renderCandidateRow = (theme: WishlistTheme, candidate: WishlistCandidate) => {
    const slotsWithPhoto = photoSlots.filter((s) => candidate.photos[s.key]);
    const priceChange = latestPriceChange(candidate.priceHistory);
    const priceChangeText = priceChange
      ? `前回より ${priceChange.amount > 0 ? "+" : "−"}${fmtPrice(Math.abs(priceChange.amount))}（${Number(priceChange.date.slice(5, 7))}月${Number(priceChange.date.slice(8, 10))}日）`
      : "";
    return (
      <div className="candidate" key={candidate.id}>
        <div className="candidate-main">
          {/* 写真が1枚も無い候補は、写真の欄ごと出さない（v0.3.1。灰色の「写真なし」の枠が場所を取っていた）。
              読込失敗（IDはあるが取り出せない）は従来どおり PhotoThumb が出す */}
          {slotsWithPhoto.length > 0 && (
            <div className="thumb-strip">
              {slotsWithPhoto.map((s) => (
                <div className="thumb-wrap" key={s.key}>
                  <PhotoThumb photoId={candidate.photos[s.key]} className="thumb" onClick={() => setOverlayPhoto({ photoId: candidate.photos[s.key]!, label: s.label, category: theme.category, kind: theme.status === "未購入" ? theme.kind : "" })} />
                  <span className="thumb-label">{s.label}</span>
                </div>
              ))}
            </div>
          )}
          <div className="candidate-body">
            <b>{candidate.shop}</b>
            <p className="meta candidate-price-meta">
              {candidate.price !== null && <span className="nowrap">{fmtPrice(candidate.price)}</span>}
              {priceChangeText && <span className="price-change nowrap">{priceChangeText}</span>}
              <span className="nowrap">登録 {dateShort(candidate.createdAt)}</span>
            </p>
            {candidate.memo && <p className="memo">{candidate.memo}</p>}
          </div>
        </div>
        <OverflowMenu
          label={`候補「${candidate.shop}」の操作`}
          items={[
            { label: "候補を編集", icon: "pencil", onSelect: () => openCandidateForm(theme.id, candidate) },
            { label: "候補を削除", icon: "trash", danger: true, onSelect: () => deleteCandidate(theme, candidate) },
          ]}
        />
      </div>
    );
  };

  const renderThemeCard = (theme: WishlistTheme) => (
    <article className="card theme-card" key={theme.id}>
      <div className="card-head">
        <div className="card-head-main">
          <h3>{theme.status !== "未購入" && <span className="status-pill">{themeStatusLabel(theme.status)}</span>}{theme.title}</h3>
          <p className="meta">{[[theme.category, theme.kind].filter(Boolean).join("・"), releaseDateLabel(theme.releaseDate), `登録 ${dateShort(theme.createdAt)}`].filter(Boolean).map((part, i) => <span key={i}>{i > 0 && " · "}<span className="nowrap">{part}</span></span>)}</p>
        </div>
        <IconButton icon="pencil" label={`「${theme.title}」を編集`} onClick={() => startEditTheme(theme)} />
      </div>
      {theme.reason && <p className="reason">{theme.reason}</p>}
      {theme.memo && <p className="memo">{theme.memo}</p>}
      {theme.candidates.length > 0 && <div className="candidate-list">{theme.candidates.map((c) => renderCandidateRow(theme, c))}</div>}
      {theme.status === "未購入" && theme.kind && (
        <KindStrip category={theme.category} kind={theme.kind} items={sameKindOwned(ownedItems, theme.category, theme.kind)} onOpen={openOwnedDetail} onShowAll={(category, kind) => openOwned({ category, kind })} />
      )}
      {theme.status !== "未購入" ? (
        <div className="action-row">
          <button className="btn small" type="button" onClick={() => restoreTheme(theme)}><Icon name="rotate-ccw" size={18} />ほしいものに戻す</button>
        </div>
      ) : (
        <div className="action-row">
          <button className="btn small" type="button" onClick={() => openCandidateForm(theme.id)}><Icon name="plus" size={18} />候補を追加</button>
          <button className="btn small" type="button" onClick={() => startPurchase(theme)}><Icon name="circle-check" size={18} />購入</button>
        </div>
      )}
    </article>
  );

  const renderSearchView = () => (
    <div className="screen-body">
      <form className="quick-add" onSubmit={submitQuickTheme}>
        <input maxLength={TEXT_MAX.name} value={quickTheme} onChange={(e) => setQuickTheme(e.target.value)} placeholder="ほしいもの" aria-label="テーマ名" />
        <button className="send-btn" type="submit" disabled={!quickTheme.trim()} aria-label="ほしいものを追加"><Icon name="plus" /></button>
      </form>
      <label className="search-box"><Icon name="search" size={18} /><input type="search" enterKeyHint="search" value={searchKeyword} onChange={(e) => setSearchKeyword(e.target.value)} placeholder="検索" aria-label="ほしいものを検索" /></label>
      {themeKinds.length > 0 && <ChipRow label="種類で絞り込む" items={themeKinds} value={kindFilter} onChange={setSearchKind} />}
      {activeSearchThemes.length === 0 && <p className="empty">{kindFilter || searchKeyword.trim() ? "当てはまるほしいものはありません。" : "ほしいものはまだありません。"}</p>}
      {([
        ["発売予定", scheduledThemes],
        ["候補あり", candidateThemes],
        ["候補なし", themeOnlyThemes],
      ] as const).filter(([, items]) => items.length > 0).map(([groupName, items]) => (
        <section className="list-section" key={groupName}>
          <h2 className="section-title">{groupName}<span className="count">{items.length}</span></h2>
          <div className="card-list">{items.map(renderThemeCard)}</div>
        </section>
      ))}
      {finishedThemes.length > 0 && (
        <section className="list-section">
          <button className="section-toggle" type="button" aria-expanded={finishedOpen} onClick={() => setFinishedOpen(!finishedOpen)}>
            <span className={finishedOpen ? "fold-caret open" : "fold-caret"}><Icon name="chevron-right" size={18} /></span>
            <span>完了</span><span className="count">{finishedThemes.length}</span>
          </button>
          {finishedOpen && <div className="card-list">{finishedThemes.map(renderThemeCard)}</div>}
        </section>
      )}
    </div>
  );

  const renderRefillRow = (item: RefillItem) => (
    <div className="refill-row" key={item.id}>
      <div className="row-main">
        <b className="row-title">{refillName(item)}</b>
        <p className="row-sub">
          <span className="nowrap">{lastPurchase(item) ? `前回 ${dateShort(lastPurchase(item))}` : "未購入"}</span> · <span className="nowrap">{item.intervalMonths}ヶ月ごと</span>{refillIntervalLabel(item) && <> · <span className="nowrap">{refillIntervalLabel(item)}</span></>}
          {hasLeftover(ownedItems, item.id) && <> · <button type="button" className="leftover-link" onClick={() => openOwned({ status: "余り" })}>余りあり</button></>}
        </p>
      </div>
      <button className="btn small primary" type="button" onClick={() => buyRefill(item)}><Icon name="circle-check" size={18} />購入</button>
      <IconButton icon="pencil" label={`「${refillName(item)}」を編集`} onClick={() => startEditRefill(item)} />
    </div>
  );

  const renderRefillView = () => (
    <div className="screen-body">
      <form className="quick-add" onSubmit={submitQuickRefill}>
        <input maxLength={TEXT_MAX.name} value={quickRefill} onChange={(e) => setQuickRefill(e.target.value)} placeholder="用途：商品名 で追加" aria-label="用途と商品名" />
        <button className="send-btn" type="submit" disabled={!quickRefill.trim()} aria-label="補充を追加"><Icon name="plus" /></button>
      </form>
      {!dismissedHints.includes("refill") && (
        <div className="hint">
          <p>{refillHintText}</p>
          <IconButton icon="x" label="この説明を閉じる" onClick={() => dismissHint("refill")} />
        </div>
      )}
      {visibleRefills.length > 0
        ? <div className="card list-rows">{visibleRefills.map(renderRefillRow)}</div>
        : <p className="empty">いま表示中の補充はありません。{refillItems.length === 0 && dismissedHints.includes("refill") && <><br />{refillHintText}</>}</p>}
      <section className="list-section">
        <button className="section-toggle" type="button" aria-expanded={waitingOpen} onClick={() => setWaitingOpen(!waitingOpen)}>
          <span className={waitingOpen ? "fold-caret open" : "fold-caret"}><Icon name="chevron-right" size={18} /></span>
          <span>待機中</span><span className="count">{waitingRefills.length}</span>
        </button>
        {waitingOpen && (waitingRefills.length > 0 ? (
          <div className="card list-rows">
            {waitingRefills.map((item) => (
              <div className="refill-row waiting" key={item.id}>
                <div className="row-main">
                  <b className="row-title">{refillName(item)}</b>
                  <p className="row-sub">
                    <span className="nowrap">前回 {dateShort(lastPurchase(item))}</span> · <span className="nowrap">次に出る日 {dateShort(nextShowDate(item))}</span>{refillIntervalLabel(item) && <> · <span className="nowrap">{refillIntervalLabel(item)}</span></>}
                    {hasLeftover(ownedItems, item.id) && <> · <button type="button" className="leftover-link" onClick={() => openOwned({ status: "余り" })}>余りあり</button></>}
                  </p>
                </div>
                <OverflowMenu
                  label={`「${refillName(item)}」の操作`}
                  items={[
                    { label: "編集", icon: "pencil", onSelect: () => startEditRefill(item) },
                    { label: "今すぐ表示", icon: "rotate-ccw", onSelect: () => resurfaceRefill(item) },
                    { label: "購入を取り消す", icon: "x", danger: true, onSelect: () => undoRefillPurchase(item) },
                  ]}
                />
              </div>
            ))}
          </div>
        ) : <p className="empty">待機中の品目はありません。</p>)}
      </section>
    </div>
  );

  const importCandidateCount = importPreview ? importPreview.candidateAdds.reduce((n, g) => n + g.candidates.length, 0) + importPreview.newThemes.reduce((n, t) => n + t.candidates.length, 0) : 0;

  const renderImportPreview = (recovery: boolean) => importPreview && (
    <div className={recovery ? "recovery-preview" : "card pad import-preview"}>
      {!recovery && <h3>追加する内容</h3>}
      {importPreview.valid ? (
        <>
          <div className="stat-grid">
            <span>新しいテーマ {importPreview.newThemes.length}</span>
            <span>新しい候補 {importCandidateCount}</span>
            <span>新しい持ち物 {importPreview.newOwned.length}</span>
            <span>新しい補充 {importPreview.newRefills.length}</span>
            {importPhotos && <span>入る写真 {importPhotos.size}枚</span>}
            <span>すでにある分 テーマ{importPreview.duplicateThemeCount}・候補{importPreview.duplicateCandidateCount}・持ち物{importPreview.duplicateOwnedCount}・補充{importPreview.duplicateRefillCount}</span>
          </div>
          {importPreview.warnings.map((x) => <p className="warning-text" key={x}>{x}</p>)}
          <button className="btn primary" type="button" onClick={applyImport}>{recovery ? "復元" : "追加"}</button>
        </>
      ) : importPreview.errors.map((x) => <p className="danger-text" key={x}>{x}</p>)}
    </div>
  );

  const renderSettingsView = () => (
    <div className="screen-body">
      <section className="list-section">
        <h2 className="section-title">データ</h2>
        <div className="card list-rows">
          <button className="row-btn" type="button" onClick={exportJson}>
            <Icon name="download" />
            <span className="row-main"><span className="row-title">バックアップを保存</span><span className="row-sub">写真は入りません。以前のバックアップも読み込めます</span></span>
          </button>
          <button className="row-btn" type="button" onClick={exportWithPhotos} disabled={photoBackupBusy}>
            <Icon name="download" />
            <span className="row-main"><span className="row-title">{photoBackupBusy ? "写真をまとめています…" : "写真つきバックアップを保存"}</span><span className="row-sub">データと候補・持ち物の写真を1つのファイルに保存します</span></span>
          </button>
          <label className="row-btn">
            <Icon name="upload" />
            <span className="row-main"><span className="row-title">写真つきバックアップから戻す</span><span className="row-sub">確認のあと、いまのデータと写真を入れ替えます</span></span>
            <input type="file" accept="application/zip,.zip" onChange={(e) => { const file = e.target.files?.[0]; e.currentTarget.value = ""; choosePhotoBackup(file); }} />
          </label>
          <label className="row-btn">
            <Icon name="upload" />
            <span className="row-main"><span className="row-title">写真つきバックアップから追加</span><span className="row-sub">いまのデータと写真は消さず、新しい分だけ写真ごと足します</span></span>
            <input type="file" accept="application/zip,.zip" onChange={(e) => { const file = e.target.files?.[0]; e.currentTarget.value = ""; choosePhotoBackupForAdd(file); }} />
          </label>
          <label className="row-btn">
            <Icon name="upload" />
            <span className="row-main"><span className="row-title">バックアップから追加</span><span className="row-sub">いまのデータは消さず、新しい分だけ足します</span></span>
            <input type="file" accept="application/json,.json" onChange={(e) => { const file = e.target.files?.[0]; e.currentTarget.value = ""; readImportFile(file); }} />
          </label>
          <button className="row-btn" type="button" onClick={exportMarkdown}>
            <Icon name="text" />
            <span className="row-main"><span className="row-title">全記録をテキストで書き出す</span><span className="row-sub">読み返す・AIに渡す用。写真は含まれません</span></span>
          </button>
        </div>
        {renderImportPreview(false)}
        {importMessage && <p className="status-line" role="status">{importMessage}</p>}
      </section>
      <section className="list-section">
        <h2 className="section-title">そのほか</h2>
        <details className="card details">
          <summary>このアプリについて<Icon name="chevron-down" /></summary>
          <div className="details-body info">
            <p>{APP_NAME}は、手持ちの服・家具などと、新しく欲しい物を照らし合わせるための、買い物のときに開くリストです。</p>
            <ul>
              <li>ほしいもの：候補を店ごとに、値段と写真つきで並べます。</li>
              <li>持ち物：写真・種類・色で手持ちを見られます。家具・家電は大きさも記録できます。</li>
              <li>補充：日用品などのくり返しの買い物を、決めた間隔でまた出します。</li>
              <li>集計：年ごとに買ったもの、種類ごとの手持ち、満足度、手放した物を見られます。</li>
            </ul>
            <ul>
              <li>アクセス数を数えるため、Cloudflare Web Analytics を使っています。Cookieは使わず、入力したデータは送りません。</li>
              <li>データと写真はこのブラウザの中に保存されます。PCとスマホで自動同期はされません。</li>
              <li>ブラウザのサイトデータを削除すると、データも写真も消えます。「写真つきバックアップを保存」で定期的に控えを取ってください。</li>
              <li>機種変更で写真も移したいときは、写真つきバックアップから戻してください。</li>
              <li>バックアップや書き出したファイルには個人的な内容が含まれるため、人に見える場所に置かないでください。</li>
              <li>以前の版（買いものリスト）で保存したバックアップも読み込めます。</li>
              <li>アプリの版：{APP_VERSION}</li>
            </ul>
          </div>
        </details>
      </section>
    </div>
  );

  const nav: { id: ActiveView; label: string; icon: IconName }[] = [
    { id: "search", label: "ほしいもの", icon: "shopping-bag" },
    { id: "owned", label: "持ち物", icon: "package" },
    { id: "refill", label: "補充", icon: "rotate-ccw" },
    { id: "summary", label: "集計", icon: "chart" },
  ];
  const startView = useRef(activeView).current;
  const reselect = useNavigation(activeView, activeView === startView ? null : () => setActiveView(startView), activeView === "settings" ? backView : activeView);
  const closeDialog = () => setDialog(null);

  const renderRecoveryView = () => (
    <div className="screen-body recovery-screen">
      <section className="card pad recovery-card" role="alert">
        <h2>保存データを読めませんでした</h2>
        <p>空のデータで上書きしないよう、いまは自動保存を止めています。バックアップから戻すか、このまま新しく始めるかを選んでください。</p>
        {initialLoad.recovery?.backupSucceeded
          ? <p className="recovery-detail">読めなかった元データは端末内の別キー「{initialLoad.recovery.backupKey}」へ退避しました。</p>
          : <p className="danger-text">元データを別の場所へ退避できませんでした。端末の空き容量不足や、ブラウザの保存制限が考えられます。</p>}
        <label className="btn primary recovery-file">
          バックアップを選ぶ
          <input type="file" accept="application/json,.json" onChange={(e) => { const file = e.target.files?.[0]; e.currentTarget.value = ""; readImportFile(file); }} />
        </label>
        <label className="btn recovery-file">
          写真つきバックアップを選ぶ
          <input type="file" accept="application/zip,.zip" onChange={(e) => { const file = e.target.files?.[0]; e.currentTarget.value = ""; choosePhotoBackup(file); }} />
        </label>
        {importMessage && <p className="status-line" role="status">{importMessage}</p>}
        {renderImportPreview(true)}
        <button className="btn" type="button" onClick={startWithEmptyData}>新しく始める</button>
      </section>
    </div>
  );

  const ownedMenuItems = (item: OwnedItem) => [
    ...(item.status === "持ってる" ? [{ label: "手放し", icon: "package" as IconName, onSelect: () => setReleaseId(item.id) }] : []),
    ...(item.status === "余り" ? [{ label: "使い切り", icon: "circle-check" as IconName, onSelect: () => useUpLeftover(item) }] : []),
    ...(item.status === "手放した" ? [{ label: "所持に戻す", icon: "rotate-ccw" as IconName, onSelect: () => backToOwned(item) }] : []),
    { label: "削除", icon: "trash" as IconName, danger: true, onSelect: () => deleteOwned(item) },
  ];
  const overlayStrip = overlayPhoto?.category && overlayPhoto.kind ? { category: overlayPhoto.category, kind: overlayPhoto.kind } : null;

  return (
    <div className="app-shell">
      <header className="app-bar">
        {activeView === "settings" && !saveBlocked && <button type="button" className="icon-btn" aria-label="戻る" onClick={() => setActiveView(backView)}><Icon name="chevron-left" size={20} /></button>}
        <h1 className="app-bar-title">{saveBlocked ? "データの復旧" : activeView === "settings" ? "設定" : nav.find((n) => n.id === activeView)?.label}</h1>
        {activeView !== "settings" && !saveBlocked && <button type="button" className="icon-btn app-bar-end" aria-label="設定" onClick={() => { setBackView(activeView); setActiveView("settings"); }}><Icon name="settings" size={20} /></button>}
      </header>
      <main>
        <div className="screen" key={activeView}>
          {saveBlocked ? renderRecoveryView() : (
            <>
              {storageError && <div className="save-error" role="alert">{storageError}</div>}
              {activeView === "search" && renderSearchView()}
              {activeView === "owned" && <OwnedView items={ownedItems} filter={ownedFilter} setFilter={setOwnedFilter} onOpen={openOwnedDetail} onAdd={startAddOwned} />}
              {activeView === "refill" && renderRefillView()}
              {activeView === "summary" && <SummaryView items={ownedItems} themes={themes} onOpenKind={(category, kind) => openOwned({ category, kind })} onOpenItem={openOwnedDetail} />}
              {activeView === "settings" && renderSettingsView()}
            </>
          )}
        </div>
      </main>
      {editingTheme && <Modal title="テーマを編集" dirty={themeDirty} onDirtyClose={() => confirmDiscard(() => setEditingThemeId(""))} onClose={() => setEditingThemeId("")}>{renderThemeEditForm(editingTheme)}</Modal>}
      {candidateFormTheme && <Modal title={editingCandidateId ? "候補を編集" : "候補を追加"} dirty={candidateDirty} onDirtyClose={() => confirmDiscard(closeCandidateForm)} onClose={closeCandidateForm}>{renderCandidateForm(candidateFormTheme)}</Modal>}
      {purchaseTheme && <Modal title="購入" dirty={purchaseDirty} onDirtyClose={() => confirmDiscard(() => setPurchaseThemeId(""))} onClose={() => setPurchaseThemeId("")}>{renderPurchaseForm(purchaseTheme)}</Modal>}
      {editingRefill && <Modal title="補充を編集" dirty={refillDirty} onDirtyClose={() => confirmDiscard(() => setEditingRefillId(""))} onClose={() => setEditingRefillId("")}>{renderRefillEditForm(editingRefill)}</Modal>}
      {ownedDetail && !ownedForm && !releaseItem && (
        <Modal
          title="持ち物"
          onClose={() => setOwnedDetailId("")}
          actions={<>
            <IconButton icon="pencil" label={`「${ownedDetail.name}」を編集`} onClick={() => setOwnedForm({ item: ownedDetail, isNew: false })} />
            <OverflowMenu label={`「${ownedDetail.name}」の操作`} items={ownedMenuItems(ownedDetail)} />
          </>}
        >
          <OwnedDetail
            item={ownedDetail}
            themeTitle={ownedDetail.themeId ? themes.find((t) => t.id === ownedDetail.themeId)?.title ?? null : null}
            refillName={ownedDetail.refillId ? (() => { const r = refillItems.find((x) => x.id === ownedDetail.refillId); return r ? refillName(r) : null; })() : null}
            onAddSatisfaction={() => setOwnedForm({ item: ownedDetail, isNew: false, focusBuy: true })}
          />
        </Modal>
      )}
      {ownedForm && (
        <Modal title={ownedForm.isNew ? "持ち物を追加" : "持ち物を編集"} dirty={ownedDirty} onDirtyClose={() => confirmDiscard(() => { setOwnedForm(null); setOwnedDirty(false); })} onClose={() => { setOwnedForm(null); setOwnedDirty(false); }}>
          <OwnedForm
            key={ownedForm.item.id}
            initial={ownedForm.item}
            focusBuy={ownedForm.focusBuy}
            allItems={ownedItems}
            refillItems={refillItems}
            onSave={saveOwned}
            onDirtyChange={setOwnedDirty}
            onDelete={ownedForm.isNew ? undefined : () => deleteOwned(ownedForm.item)}
          />
        </Modal>
      )}
      {releaseItem && (
        <Modal title="手放し" onClose={() => setReleaseId("")}>
          <p className="meta form-context">{releaseItem.name}</p>
          <ReleaseForm onSubmit={(date, reason) => releaseOwned(releaseItem, date, reason)} onCancel={() => setReleaseId("")} />
        </Modal>
      )}
      {leftoverAsk && (
        <Modal title="余りの種類" onClose={() => setLeftoverAsk(null)}>
          <LeftoverKindForm productName={leftoverAsk.productName} onPick={addLeftover} />
        </Modal>
      )}
      {overlayPhoto && (
        <div className={overlayStrip ? "photo-overlay with-strip" : "photo-overlay"} onClick={() => setOverlayPhoto(null)}>
          <PhotoThumb photoId={overlayPhoto.photoId} className="photo-full" />
          <span className="overlay-label">{overlayPhoto.label}</span>
          {overlayStrip && (
            <div className="overlay-strip">
              <KindStrip dark category={overlayStrip.category} kind={overlayStrip.kind} items={sameKindOwned(ownedItems, overlayStrip.category, overlayStrip.kind)} onOpen={openOwnedDetail} onShowAll={(category, kind) => openOwned({ category, kind })} />
            </div>
          )}
          <button className="overlay-close" type="button" aria-label="閉じる"><Icon name="x" size={22} /></button>
        </div>
      )}
      {dialog && (
        <div className="dialog-backdrop" onClick={closeDialog}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-label={dialog.message} onClick={(e) => e.stopPropagation()}>
            <p className="dialog-message">{dialog.message}</p>
            {dialog.detail && <p className="dialog-detail">{dialog.detail}</p>}
            <div className="action-row dialog-actions">
              {dialog.onConfirm ? (
                <>
                  <button className="btn" type="button" data-dismiss onClick={closeDialog}>{dialog.cancelLabel ?? "キャンセル"}</button>
                  <button className={dialog.danger ? "btn danger" : "btn primary"} type="button" onClick={() => { const run = dialog.onConfirm!; closeDialog(); run(); }}>{dialog.confirmLabel}</button>
                </>
              ) : <button className="btn primary" type="button" data-dismiss onClick={closeDialog}>閉じる</button>}
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <span className="toast-text">{toast.text}</span>
          {toast.undo && <button type="button" className="toast-btn" onClick={undoToast}>取り消す</button>}
          <button type="button" className="toast-btn close" aria-label="閉じる" onClick={() => showToast(null)}><Icon name="x" size={16} /></button>
        </div>
      )}
      {!saveBlocked && activeView !== "settings" && <nav className="bottom-tabs" aria-label="画面切り替え">
        {nav.map(({ id, label, icon }) => (
          <button key={id} type="button" className={activeView === id ? "tab active" : "tab"} aria-current={activeView === id ? "page" : undefined} onClick={() => {
            if (dialog) return;
            if (id === activeView && !document.querySelector('[role="dialog"],.photo-overlay')) { reselect(); return; }
            const showList = () => {
              setActiveView(id);
              setEditingThemeId("");
              closeCandidateForm();
              setPurchaseThemeId("");
              setEditingRefillId("");
              setOwnedDetailId("");
              setOwnedForm(null);
              setOwnedDirty(false);
              setOverlayPhoto(null);
              setReleaseId("");
              setLeftoverAsk(null);
            };
            if (document.querySelector("[data-edited]")) confirmDiscard(showList);
            else showList();
          }}>
            <span className="tab-icon"><Icon name={icon} size={22} /></span>
            <span>{label}</span>
          </button>
        ))}
      </nav>}
    </div>
  );
}

export default App;
