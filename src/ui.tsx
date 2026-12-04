import { useState } from "react";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";
import { formatYenInput, parseIntInput, parseYenInput } from "./helpers";

// ---------- 共通の小さな部品（アイコンだけのボタン・「…」メニュー） ----------

export function IconButton({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button className="icon-btn" type="button" aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}

export type MenuItem = {
  label: string;
  icon: IconName;
  danger?: boolean;
  onSelect: () => void;
};

// 行の右にある「…」メニュー。まれにしか使わない操作（編集・削除・取り消しなど）を入れる
export function OverflowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="menu-wrap">
      <IconButton icon="more" label={label} onClick={() => setOpen((value) => !value)} />
      {open && (
        <>
          <div className="menu-backdrop" onClick={() => setOpen(false)} />
          <div className="menu" role="menu">
            {items.map((item) => (
              <button
                className={item.danger ? "menu-item danger" : "menu-item"}
                key={item.label}
                role="menuitem"
                type="button"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                <Icon name={item.icon} size={18} />
                {item.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// 円の金額の欄（v1.0.1）。数字キーボード・3桁区切り・右に「円」。値は数字だけの文字列で持つ
export function YenInput({ value, onChange, ariaLabel }: { value: string; onChange: (v: string) => void; ariaLabel?: string }) {
  return (
    <span className="yen-input">
      <input type="text" inputMode="numeric" value={formatYenInput(value)} onChange={(e) => onChange(parseYenInput(e.target.value))} aria-label={ariaLabel} />
      <span className="yen-unit">円</span>
    </span>
  );
}

export function UnitInput({ value, onChange, unit, decimal = false }: { value: string; onChange: (v: string) => void; unit: string; decimal?: boolean }) {
  return (
    <span className="yen-input">
      <input type="text" inputMode={decimal ? "decimal" : "numeric"} value={value} onChange={(e) => onChange(decimal ? e.target.value : parseIntInput(e.target.value))} />
      <span className="yen-unit">{unit}</span>
    </span>
  );
}
