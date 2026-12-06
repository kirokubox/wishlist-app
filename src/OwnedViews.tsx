import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { COLORS, KINDS, KIND_EXAMPLES, RELEASE_REASONS, categories, dateLabel, dateShort, fmtPrice, ownedStatusLabel, parseDecimalInput, satLabels, sats, showsModel, showsSize, today } from "./helpers";
import { Icon } from "./Icon";
import { UnitInput, YenInput } from "./ui";
import { groupByKind, matchesOwned, sizeText, tileLabel, usedTags } from "./ownedLogic";
import { compressImage, photoErrorMessage } from "./photoStore";
import { PhotoThumb } from "./PhotoThumb";
import type { Category, ItemColor, OwnedItem, OwnedStatus, RefillItem, ReleaseReason, Satisfaction } from "./types";
import { TEXT_MAX } from "./textLimits";

// ---------- 持ち物（v1.0.0）：タブ・詳細・入力・照らし合わせの帯 ----------

export type OwnedFilter = {
  status: OwnedStatus;
  category: Category | null;
  kind: string | null;
  color: ItemColor | null;
  keyword: string;
  satisfaction: Satisfaction | null;
};
export const defaultOwnedFilter = (): OwnedFilter => ({ status: "持ってる", category: null, kind: null, color: null, keyword: "", satisfaction: null });

/** 押して選ぶチップの列（はみ出す分は横にスクロール） */
export function ChipRow<T extends string>({ label, items, value, onChange, allLabel = "すべて", render }: {
  label: string;
  items: readonly T[];
  value: T | null;
  onChange: (v: T | null) => void;
  allLabel?: string | null;
  render?: (v: T) => ReactNode;
}) {
  return (
    <div className="filter-chips" role="group" aria-label={label}>
      {allLabel !== null && <button type="button" className={value === null ? "on" : ""} aria-pressed={value === null} onClick={() => onChange(null)}>{allLabel}</button>}
      {items.map((v) => (
        <button key={v} type="button" className={value === v ? "on" : ""} aria-pressed={value === v} onClick={() => onChange(value === v && allLabel === null ? null : v)}>
          {render ? render(v) : v}
        </button>
      ))}
    </div>
  );
}

const colorDot = (color: ItemColor) => {
  const hex = COLORS.find((c) => c.name === color)?.hex;
  return hex ? <i className="color-dot" style={{ background: hex }} aria-hidden="true" /> : null;
};
const colorChip = (color: ItemColor) => <>{colorDot(color)}{color}</>;

/** 写真の格子の1マス（写真が無い物は名前だけの四角） */
function OwnedTile({ item, onOpen }: { item: OwnedItem; onOpen: (item: OwnedItem) => void }) {
  return (
    <button type="button" className="owned-tile" onClick={() => onOpen(item)} aria-label={item.name}>
      {item.photoId
        ? <PhotoThumb photoId={item.photoId} className="owned-tile-img" />
        : <span className="owned-tile-name">{tileLabel(item.name)}</span>}
      {item.photoId && <span className="owned-tile-caption">{tileLabel(item.name)}</span>}
    </button>
  );
}

/** 照らし合わせの帯：同じ種類の手持ち（横スクロール） */
export function KindStrip({ category, kind, items, onOpen, onShowAll, dark = false }: {
  category: Category;
  kind: string;
  items: OwnedItem[];
  onOpen: (item: OwnedItem) => void;
  onShowAll: (category: Category, kind: string) => void;
  dark?: boolean;
}) {
  return (
    <section className={dark ? "kind-strip dark" : "kind-strip"} aria-label={`手持ちの${kind}`} onClick={(e) => e.stopPropagation()}>
      <div className="kind-strip-head">
        <span className="kind-strip-title">手持ちの{kind}<span className="count">{items.length}</span></span>
        {items.length > 0 && <button type="button" className="text-btn" onClick={() => onShowAll(category, kind)}>すべて<Icon name="chevron-right" size={16} /></button>}
      </div>
      {items.length === 0
        ? <p className="meta">まだありません</p>
        : (
          <div className="kind-strip-row">
            {items.map((item) => (
              <button key={item.id} type="button" className="kind-strip-item" onClick={() => onOpen(item)} aria-label={item.name}>
                {item.photoId ? <PhotoThumb photoId={item.photoId} className="kind-strip-img" /> : <span className="kind-strip-name">{tileLabel(item.name, 10)}</span>}
              </button>
            ))}
          </div>
        )}
    </section>
  );
}

export function OwnedView({ items, filter, setFilter, onOpen, onAdd }: {
  items: OwnedItem[];
  filter: OwnedFilter;
  setFilter: (f: OwnedFilter) => void;
  onOpen: (item: OwnedItem) => void;
  onAdd: () => void;
}) {
  const [satOpen, setSatOpen] = useState(filter.satisfaction !== null);
  const byStatus = (status: OwnedStatus) => items.filter((i) => i.status === status);
  const statuses = (["持ってる", "余り", "手放した"] as OwnedStatus[]).filter((s) => s === "持ってる" || byStatus(s).length > 0);
  const status = statuses.includes(filter.status) ? filter.status : "持ってる";
  const inStatus = byStatus(status).filter((i) => matchesOwned(i, filter.keyword) && (filter.satisfaction === null || i.satisfaction === filter.satisfaction));
  const presentCategories = categories.filter((c) => inStatus.some((i) => i.category === c));
  const category = filter.category && presentCategories.includes(filter.category) ? filter.category : null;
  const inCategory = inStatus.filter((i) => category === null || i.category === category);
  const kinds = category ? groupByKind(inCategory, category).map((g) => g.kind).filter(Boolean) : [];
  const kind = filter.kind && kinds.includes(filter.kind) ? filter.kind : null;
  const inKind = inCategory.filter((i) => kind === null || i.kind === kind);
  const colors = category === "服" ? COLORS.map((c) => c.name).filter((c) => inKind.some((i) => i.color === c)) : [];
  const color = filter.color && colors.includes(filter.color) ? filter.color : null;
  const shown = inKind.filter((i) => color === null || i.color === color);
  const groups = groupByKind(shown, category);
  const set = (patch: Partial<OwnedFilter>) => setFilter({ ...filter, ...patch });

  return (
    <div className="screen-body">
      <label className="search-box"><Icon name="search" size={18} /><input type="search" enterKeyHint="search" value={filter.keyword} onChange={(e) => set({ keyword: e.target.value })} placeholder="名前・種類・色・タグで検索" aria-label="持ち物を検索" /></label>
      <div className="owned-filter-head">
        {statuses.length > 1
          ? (
            <div className="segmented" role="tablist" aria-label="状態">
              {statuses.map((s) => (
                <button key={s} type="button" role="tab" aria-selected={status === s} className={status === s ? "seg on" : "seg"} onClick={() => set({ status: s })}>
                  {ownedStatusLabel(s)}<span className="seg-count">{byStatus(s).length}</span>
                </button>
              ))}
            </div>
          )
          : <span className="meta">{byStatus("持ってる").length}件</span>}
        <button type="button" className={filter.satisfaction !== null ? "text-btn on" : "text-btn"} aria-expanded={satOpen} onClick={() => setSatOpen(!satOpen)}>
          <Icon name="sliders" size={16} />絞り込み{filter.satisfaction !== null && "（1）"}
        </button>
      </div>
      {satOpen && (
        <ChipRow label="満足度で絞り込む" items={sats.map(String)} value={filter.satisfaction === null ? null : String(filter.satisfaction)} onChange={(v) => set({ satisfaction: v === null ? null : (Number(v) as Satisfaction) })} render={(v) => satLabels[Number(v) as Satisfaction]} />
      )}
      {presentCategories.length > 1 && <ChipRow label="カテゴリ" items={presentCategories} value={category} onChange={(v) => set({ category: v, kind: null, color: null })} />}
      {kinds.length > 1 && <ChipRow label="種類" items={kinds} value={kind} onChange={(v) => set({ kind: v, color: null })} />}
      {colors.length > 1 && <ChipRow label="色" items={colors} value={color} onChange={(v) => set({ color: v })} render={colorChip} />}

      {shown.length === 0 ? (
        <p className="empty">
          {items.length === 0
            ? <>手持ちの服・家具・家電などを登録すると、ほしいものと照らし合わせられます。<br />右下の＋から足せます。</>
            : "当てはまる持ち物はありません。"}
        </p>
      ) : status === "手放した" ? (
        <div className="card list-rows">
          {shown.sort((a, b) => b.releasedDate.localeCompare(a.releasedDate)).map((item) => (
            <button type="button" className="owned-row" key={item.id} onClick={() => onOpen(item)}>
              <PhotoThumb photoId={item.photoId} className="thumb small-thumb" />
              <span className="row-main">
                <span className="row-title">{item.name}</span>
                <span className="row-sub">{[item.releasedDate ? dateShort(item.releasedDate) : "", item.releaseReason ?? "", [item.category, item.kind].filter(Boolean).join("・")].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        groups.map((g) => (
          <section className="list-section" key={g.kind || "none"}>
            <h2 className="section-title">{g.kind || "種類なし"}<span className="count">{g.items.length}</span></h2>
            <div className="owned-grid">{g.items.map((item) => <OwnedTile key={item.id} item={item} onOpen={onOpen} />)}</div>
          </section>
        ))
      )}
      <button type="button" className="fab" aria-label="持ち物を足す" onClick={onAdd}><Icon name="plus" size={26} /></button>
    </div>
  );
}

const Fact = ({ label, value, wide = false }: { label: string; value: ReactNode; wide?: boolean }) =>
  value ? <div className={wide ? "fact wide" : "fact"}><dt>{label}</dt><dd>{value}</dd></div> : null;

/** 持ち物の詳細（下からのシートの中身） */
export function OwnedDetail({ item, themeTitle, refillName, onAddSatisfaction }: {
  item: OwnedItem;
  themeTitle: string | null;
  refillName: string | null;
  onAddSatisfaction: () => void;
}) {
  return (
    <div className="owned-detail">
      <h3 className="owned-detail-name">{item.name}</h3>
      {item.photoId && <PhotoThumb photoId={item.photoId} className="owned-detail-img" />}
      <p className="owned-detail-meta">
        {[item.category, item.kind].filter(Boolean).join("・")}
        {item.color && <span className="owned-color">{colorDot(item.color)}{item.color}</span>}
        {item.status !== "持ってる" && <span className="status-pill">{ownedStatusLabel(item.status)}</span>}
      </p>
      {item.tags.length > 0 && <div className="tag-list">{item.tags.map((t) => <span className="tag" key={t}>{t}</span>)}</div>}
      <dl className="facts">
        <Fact label="購入日" value={item.purchasedDate ? dateLabel(item.purchasedDate) : ""} />
        <Fact label="価格" value={fmtPrice(item.price)} />
        <Fact label="店" value={item.shop} />
        <Fact label="満足度" value={item.satisfaction ? `${item.satisfaction}：${satLabels[item.satisfaction]}` : ""} />
        <Fact label="一言" value={item.purchaseNote} wide />
        <Fact label="大きさ" value={sizeText(item.size)} wide />
        <Fact label="型番" value={item.modelNumber} />
        <Fact label="保証期限" value={item.warrantyUntil ? dateLabel(item.warrantyUntil) : ""} />
        <Fact label="手放し" value={item.status === "手放した" ? [item.releasedDate ? dateLabel(item.releasedDate) : "", item.releaseReason ?? ""].filter(Boolean).join("・") || "日付なし" : ""} />
        <Fact label="補充の用途" value={refillName ?? ""} />
        <Fact label="元のほしいもの" value={themeTitle ?? ""} />
        <Fact label="メモ" value={item.memo} wide />
      </dl>
      {!item.satisfaction && item.status !== "余り" && <button className="btn small" type="button" onClick={onAddSatisfaction}><Icon name="pencil" size={18} />満足度を入力</button>}
    </div>
  );
}

/** 手放した理由を1タップで選ぶ */
export function ReleaseForm({ onSubmit, onCancel }: { onSubmit: (date: string, reason: ReleaseReason) => void; onCancel: () => void }) {
  const [date, setDate] = useState(today());
  return (
    <div className="modal-form">
      <label>手放し日<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <span className="field-title">理由</span>
      <div className="reason-grid">
        {RELEASE_REASONS.map((r) => <button key={r} type="button" className="btn" onClick={() => onSubmit(date, r)}>{r}</button>)}
      </div>
      <div className="action-row"><button className="btn" type="button" onClick={onCancel}>キャンセル</button></div>
    </div>
  );
}

/** 種類のチップ（カテゴリに合わせた候補＋一覧に無い種類の自由入力） */
export function KindPicker({ category, value, onChange }: { category: Category; value: string; onChange: (v: string) => void }) {
  const list = KINDS[category];
  const [custom, setCustom] = useState(value !== "" && !list.includes(value));
  return (
    <div>
      <span className="field-title">種類（任意）</span>
      <div className="chip-wrap" role="group" aria-label="種類">
        {list.map((k) => (
          <button key={k} type="button" className={value === k ? "chip on" : "chip"} aria-pressed={value === k} onClick={() => { setCustom(false); onChange(value === k ? "" : k); }}>{k}</button>
        ))}
        <button type="button" className={custom ? "chip on" : "chip"} aria-pressed={custom} onClick={() => { setCustom(!custom); if (custom) onChange(""); }}>ほかの種類</button>
      </div>
      {custom && <input maxLength={TEXT_MAX.short} className="kind-custom" value={value} onChange={(e) => onChange(e.target.value)} placeholder="種類の名前" aria-label="ほかの種類の名前" />}
      {KIND_EXAMPLES[value] && <p className="meta">例：{KIND_EXAMPLES[value]}</p>}
    </div>
  );
}

export type OwnedDraftResult = { item: OwnedItem; photo: Blob | null; removePhoto: boolean };

const numText = (v: number | null) => (v === null ? "" : String(v));
const toNum = (v: string) => {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** 持ち物の入力（新規・編集） */
export function OwnedForm({ initial, allItems, refillItems, onSave, onDelete, onDirtyChange, focusBuy = false }: {
  initial: OwnedItem;
  focusBuy?: boolean;
  allItems: OwnedItem[];
  refillItems: RefillItem[];
  onSave: (r: OwnedDraftResult) => Promise<void> | void;
  onDirtyChange: (dirty: boolean) => void;
  onDelete?: () => void;
}) {
  const [d, setD] = useState<OwnedItem>(initial);
  const [price, setPrice] = useState(numText(initial.price));
  const [size, setSize] = useState({ width: numText(initial.size.width), depth: numText(initial.size.depth), height: numText(initial.size.height) });
  const [tagDraft, setTagDraft] = useState("");
  const [buyOpen, setBuyOpen] = useState(Boolean(focusBuy || initial.purchasedDate || initial.price !== null || initial.shop || initial.satisfaction || initial.purchaseNote));
  const [photo, setPhoto] = useState<{ blob: Blob | null; url: string | null; removed: boolean }>({ blob: null, url: null, removed: false });
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(d) !== JSON.stringify(initial) || price !== numText(initial.price)
    || JSON.stringify(size) !== JSON.stringify({ width: numText(initial.size.width), depth: numText(initial.size.depth), height: numText(initial.size.height) })
    || tagDraft !== "" || photo.blob !== null || photo.removed || busy;
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  const session = useRef(0);
  useEffect(() => () => { session.current += 1; if (photo.url) URL.revokeObjectURL(photo.url); }, [photo.url]);
  const set = (patch: Partial<OwnedItem>) => setD((cur) => ({ ...cur, ...patch }));
  const suggestions = useMemo(() => usedTags(allItems).filter((t) => !d.tags.includes(t)).slice(0, 12), [allItems, d.tags]);
  const addTag = (raw: string) => {
    const tags = raw.split(/[、,\s]+/).map((t) => t.trim()).filter(Boolean);
    if (tags.length) set({ tags: [...new Set([...d.tags, ...tags])] });
    setTagDraft("");
  };
  const selectPhoto = async (file: File | undefined) => {
    if (!file) return;
    const s = session.current;
    setBusy(true);
    try {
      const blob = await compressImage(file);
      if (s !== session.current) return;
      setPhoto({ blob, url: URL.createObjectURL(blob), removed: false });
    } catch (e) {
      setError(`写真を読み込めませんでした。選び直してください（${photoErrorMessage(e)}）`);
    } finally {
      setBusy(false);
    }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!d.name.trim()) return;
    const item: OwnedItem = {
      ...d,
      name: d.name.trim(),
      tags: tagDraft.trim() ? [...new Set([...d.tags, ...tagDraft.split(/[、,\s]+/).map((t) => t.trim()).filter(Boolean)])] : d.tags,
      price: toNum(price),
      size: showsSize(d.category) ? { width: toNum(size.width), depth: toNum(size.depth), height: toNum(size.height) } : d.size,
      refillId: d.status === "余り" ? d.refillId : d.status === "手放した" ? d.refillId : null,
    };
    setSaving(true);
    try {
      await onSave({ item, photo: photo.blob, removePhoto: photo.removed });
    } catch (err) {
      setError(`保存できませんでした（${photoErrorMessage(err)}）`);
    } finally {
      setSaving(false);
    }
  };
  const hasPhoto = Boolean(photo.url || (d.photoId && !photo.removed));
  return (
    <form className="modal-form" onSubmit={submit}>
      <div className="owned-photo-field">
        <label className="slot-box owned-photo-box">
          <input type="file" accept="image/*" aria-label="写真を選ぶ" onChange={(e) => { selectPhoto(e.target.files?.[0]); e.currentTarget.value = ""; }} />
          {photo.url ? <img src={photo.url} alt="" className="slot-img" /> : d.photoId && !photo.removed ? <PhotoThumb photoId={d.photoId} className="slot-img" /> : <span className="slot-hint"><Icon name="camera" />写真</span>}
        </label>
        {hasPhoto && <button type="button" className="text-btn" onClick={() => setPhoto({ blob: null, url: null, removed: true })}><Icon name="x" size={16} />写真を外す</button>}
      </div>
      <label>名前<input maxLength={TEXT_MAX.name} value={d.name} onChange={(e) => set({ name: e.target.value })} required placeholder="例：白のシャツ" /></label>
      <div>
        <span className="field-title">カテゴリ</span>
        <div className="chip-wrap" role="group" aria-label="カテゴリ">
          {categories.map((c) => <button key={c} type="button" className={d.category === c ? "chip on" : "chip"} aria-pressed={d.category === c} onClick={() => set({ category: c, kind: KINDS[c].includes(d.kind) || !KINDS[d.category].includes(d.kind) ? d.kind : "" })}>{c}</button>)}
        </div>
      </div>
      <KindPicker key={d.category} category={d.category} value={d.kind} onChange={(kind) => set({ kind })} />
      <div>
        <span className="field-title">色（任意）</span>
        <div className="chip-wrap" role="group" aria-label="色">
          {COLORS.map((c) => <button key={c.name} type="button" className={d.color === c.name ? "chip on" : "chip"} aria-pressed={d.color === c.name} onClick={() => set({ color: d.color === c.name ? null : c.name })}>{colorChip(c.name)}</button>)}
        </div>
      </div>
      <div>
        <span className="field-title">タグ（素材・丈感・柄・形など）</span>
        {d.tags.length > 0 && (
          <div className="tag-list">
            {d.tags.map((t) => <button type="button" className="tag removable" key={t} aria-label={`タグ「${t}」を外す`} onClick={() => set({ tags: d.tags.filter((x) => x !== t) })}>{t}<Icon name="x" size={12} /></button>)}
          </div>
        )}
        <div className="tag-input">
          <input maxLength={TEXT_MAX.short} value={tagDraft} onChange={(e) => setTagDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(tagDraft); } }} placeholder="例：コットン" aria-label="タグ" />
          <button type="button" className="btn small" disabled={!tagDraft.trim()} onClick={() => addTag(tagDraft)}>追加</button>
        </div>
        {suggestions.length > 0 && <div className="chip-wrap tag-suggest">{suggestions.map((t) => <button key={t} type="button" className="chip small" onClick={() => set({ tags: [...d.tags, t] })}>＋{t}</button>)}</div>}
      </div>
      {initial.status !== "手放した" && (
        <div>
          <span className="field-title">状態</span>
          <div className="chip-wrap" role="group" aria-label="状態">
            {(["持ってる", "余り"] as OwnedStatus[]).map((s) => <button key={s} type="button" className={d.status === s ? "chip on" : "chip"} aria-pressed={d.status === s} onClick={() => set({ status: s })}>{ownedStatusLabel(s)}</button>)}
          </div>
        </div>
      )}
      {d.status === "余り" && (
        <label>どの補充の余りか（任意）
          <select value={d.refillId ?? ""} onChange={(e) => set({ refillId: e.target.value || null })}>
            <option value="">選ばない</option>
            {refillItems.map((r) => <option key={r.id} value={r.id}>{r.purpose}</option>)}
          </select>
        </label>
      )}
      <details className="form-details" open={buyOpen} onToggle={(e) => setBuyOpen(e.currentTarget.open)}>
        <summary>購入情報<Icon name="chevron-down" size={18} /></summary>
        <div className="modal-form">
          <div className="grid-2 date-amount">
            <label>購入日<input type="date" value={d.purchasedDate} onChange={(e) => set({ purchasedDate: e.target.value })} /></label>
            <label>価格<YenInput value={price} onChange={setPrice} /></label>
          </div>
          <label>店<input maxLength={TEXT_MAX.name} value={d.shop} onChange={(e) => set({ shop: e.target.value })} /></label>
          <label>満足度<select value={d.satisfaction ?? ""} onChange={(e) => set({ satisfaction: e.target.value ? (Number(e.target.value) as Satisfaction) : null })}>
            <option value="">未記入</option>
            {sats.map((v) => <option key={v} value={v}>{v}：{satLabels[v]}</option>)}
          </select></label>
          <label>一言<input maxLength={TEXT_MAX.memo} value={d.purchaseNote} onChange={(e) => set({ purchaseNote: e.target.value })} placeholder="よかった点・後悔など" /></label>
        </div>
      </details>
      {showsModel(d.category) && (
        <div className="grid-2">
          <label>型番<input maxLength={TEXT_MAX.name} value={d.modelNumber} onChange={(e) => set({ modelNumber: e.target.value })} /></label>
          <label>保証期限<input type="date" value={d.warrantyUntil} onChange={(e) => set({ warrantyUntil: e.target.value })} /></label>
        </div>
      )}
      {showsSize(d.category) && (
        <div>
          <span className="field-title">大きさ（cm・どれも任意）</span>
          <div className="grid-3">
            <label>幅<UnitInput decimal unit="cm" value={size.width} onChange={(v) => setSize({ ...size, width: parseDecimalInput(v) })} /></label>
            <label>奥行<UnitInput decimal unit="cm" value={size.depth} onChange={(v) => setSize({ ...size, depth: parseDecimalInput(v) })} /></label>
            <label>高さ<UnitInput decimal unit="cm" value={size.height} onChange={(v) => setSize({ ...size, height: parseDecimalInput(v) })} /></label>
          </div>
        </div>
      )}
      <label>メモ<textarea maxLength={TEXT_MAX.memo} value={d.memo} onChange={(e) => set({ memo: e.target.value })} /></label>
      {error && <p className="danger-text">{error}</p>}
      <div className={`action-row form-actions${onDelete ? " split" : ""}`}>
        {onDelete && <button type="button" className="btn danger-soft" onClick={onDelete}>削除</button>}
        <button className="btn primary" type="submit" disabled={saving || busy || !d.name.trim()}>{saving ? "保存中…" : busy ? "写真を処理中…" : "保存"}</button>
      </div>
    </form>
  );
}

/** 余りの種類を選ぶ（日用品の種類のチップ。飛ばしてもよい） */
export function LeftoverKindForm({ productName, onPick }: { productName: string; onPick: (kind: string) => void }) {
  return (
    <div className="modal-form">
      <p>「{productName}」を持ち物の「余り」に入れます。種類を選んでください。</p>
      <div className="chip-wrap">
        {KINDS["日用品"].map((k) => <button key={k} type="button" className="chip" onClick={() => onPick(k)}>{k}</button>)}
      </div>
      <div className="action-row"><button className="btn" type="button" onClick={() => onPick("")}>種類なしで追加</button></div>
    </div>
  );
}

