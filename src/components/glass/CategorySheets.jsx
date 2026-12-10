import { useEffect, useMemo, useState } from 'react';
import Icon, { CATEGORY_COLORS, CategoryDot, categoryStyle } from './Icon.jsx';
import { Progress, Segmented, dayLabel } from './ui.jsx';
import { useSheet } from './useSheet.js';
import { haptic } from '../../utils/haptics.js';
import { currentMonthKey, monthLabel, monthProgress, movementActions, shiftMonth, useMonthMovements } from '../../hooks/useMovements.js';
import { formatAmount, formatMoney, parseLocaleNumber } from '../../utils/finance.js';

// ---------------------------------------------------------------------------
// Piezas comunes
// ---------------------------------------------------------------------------

function useEscape(dismiss) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && dismiss();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dismiss]);
}

function SheetHead({ title, onClose, right }) {
  return (
    <header className="sheet-head">
      <button type="button" className="icon-btn glass" aria-label="Cerrar" onClick={onClose}>
        <Icon name="close" size={18} stroke={2.6} />
      </button>
      <h1 className="sheet-title">{title}</h1>
      {right ?? <span />}
    </header>
  );
}

function MonthNav({ monthKey, onChange }) {
  const isCurrent = monthKey === currentMonthKey();
  return (
    <div className="glass month-nav" role="group" aria-label="Mes">
      <button type="button" className="icon-btn" aria-label="Mes anterior" onClick={() => onChange(shiftMonth(monthKey, -1))}>
        <Icon name="chevronLeft" size={16} stroke={2.6} />
      </button>
      <span>{monthLabel(monthKey, true)}</span>
      <button
        type="button"
        className="icon-btn"
        aria-label="Mes siguiente"
        disabled={isCurrent}
        style={{ opacity: isCurrent ? 0.35 : 1 }}
        onClick={() => onChange(shiftMonth(monthKey, 1))}
      >
        <Icon name="chevronRight" size={16} stroke={2.6} />
      </button>
    </div>
  );
}

const toArs = (m, usdArs) => (m.currency === 'USD' ? m.amount * usdArs : m.amount);
const NONE = 'none';
const NO_CATEGORY = { id: NONE, name: 'Sin categoría', emoji: '•', color: '#8E8E93' };

// ---------------------------------------------------------------------------
// Desglose de gastos o ingresos del mes, por categoría
// ---------------------------------------------------------------------------

export function BreakdownSheet({ user, version, kind, initialMonth, categories, usdArs, onClose, onOpenCategory, zIndex = 61 }) {
  const { overlayProps, sheetRef, dismiss } = useSheet(onClose);
  useEscape(dismiss);
  const [monthKey, setMonthKey] = useState(initialMonth ?? currentMonthKey());
  const { movements, loading } = useMonthMovements(user, monthKey, version);
  const prev = useMonthMovements(user, shiftMonth(monthKey, -1), version);

  const rows = useMemo(() => {
    const by = {};
    for (const m of movements) {
      if (m.type !== kind) continue;
      const k = m.category_id ?? NONE;
      (by[k] ??= { total: 0, count: 0 }).total += toArs(m, usdArs);
      by[k].count += 1;
    }
    return Object.entries(by)
      .map(([id, v]) => ({ id, ...v, cat: id === NONE ? NO_CATEGORY : categories.find((c) => c.id === id) ?? NO_CATEGORY }))
      .sort((a, b) => b.total - a.total);
  }, [movements, kind, usdArs, categories]);
  const total = rows.reduce((s, r) => s + r.total, 0);
  const prevTotal = prev.movements.filter((m) => m.type === kind).reduce((s, m) => s + toArs(m, usdArs), 0);
  const diff = total - prevTotal;
  const isExpense = kind === 'expense';
  const { days, left } = monthProgress(monthKey);
  const elapsedDays = monthKey === currentMonthKey() ? days - left + 1 : days;

  return (
    <div className="sheet-overlay" {...overlayProps} style={{ zIndex }}>
      <div className="sheet tall" role="dialog" aria-modal="true" aria-label={isExpense ? 'Gastos del mes' : 'Ingresos del mes'} ref={sheetRef}>
        <div className="sheet-grabber" aria-hidden="true" />
        <SheetHead title={isExpense ? 'Gastos' : 'Ingresos'} onClose={() => dismiss()} />
        <div className="sheet-body">
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
            <MonthNav monthKey={monthKey} onChange={setMonthKey} />
          </div>
          <section className="asset-hero" aria-live="polite">
            <span className="asset-hero-value" style={{ color: isExpense ? 'var(--label)' : 'var(--green)' }}>
              {formatMoney(total, 'ARS')}
            </span>
            <span className="num" style={{ fontSize: 15, color: 'var(--label-2)' }}>
              {isExpense && elapsedDays > 0 && total > 0 ? `~${formatMoney(total / elapsedDays, 'ARS')} por día · ` : ''}
              {prevTotal > 0 ? (
                <span style={{ color: diff > 0 === isExpense ? 'var(--red)' : 'var(--green)' }}>
                  {(diff >= 0 ? '+' : '−') + formatMoney(Math.abs(diff), 'ARS')} vs {monthLabel(shiftMonth(monthKey, -1)).toLowerCase()}
                </span>
              ) : (
                `Sin ${isExpense ? 'gastos' : 'ingresos'} el mes anterior`
              )}
            </span>
          </section>

          {total > 0 && (
            <div className="stack-bar" aria-hidden="true" style={{ margin: '8px 20px 4px', height: 12, borderRadius: 6 }}>
              {rows.map((r) => (
                <span key={r.id} style={{ width: `${(r.total / total) * 100}%`, background: categoryStyle(r.cat).color }} />
              ))}
            </div>
          )}

          <h2 className="sheet-section-title">Por categoría</h2>
          {!loading && rows.length === 0 ? (
            <p className="footnote" style={{ margin: '0 24px' }}>
              No hay {isExpense ? 'gastos' : 'ingresos'} en {monthLabel(monthKey).toLowerCase()}.
            </p>
          ) : (
            <ul className="list">
              {rows.map((r) => (
                <li key={r.id}>
                  <button type="button" className="row" onClick={() => onOpenCategory(r.id, kind, monthKey)} style={{ minHeight: 60 }}>
                    <CategoryDot category={r.cat} size={36} />
                    <span className="row-body">
                      <span className="row-main">
                        <span className="row-title">{r.cat.name}</span>
                        <span className="row-sub num">
                          {r.count} movimiento{r.count === 1 ? '' : 's'} · {Math.round((r.total / total) * 100)}%
                        </span>
                      </span>
                      <span className={`row-value ${isExpense ? '' : 'amount-in'}`}>{formatMoney(r.total, 'ARS')}</span>
                      <Icon name="chevronRight" size={15} stroke={2.6} color="var(--label-3)" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="footnote" style={{ margin: '10px 24px 24px' }}>
            Las transferencias entre tus cuentas no cuentan. Lo que está en dólares se suma al blue.
          </p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detalle de una categoría en un mes
// ---------------------------------------------------------------------------

export function CategoryDetailSheet({
  user,
  version,
  categoryId,
  kind,
  initialMonth,
  categories,
  accounts,
  usdArs,
  onClose,
  onSelectMovement,
  onEdit,
  zIndex = 62,
}) {
  const { overlayProps, sheetRef, dismiss } = useSheet(onClose);
  useEscape(dismiss);
  const [monthKey, setMonthKey] = useState(initialMonth ?? currentMonthKey());
  const { movements, loading } = useMonthMovements(user, monthKey, version);
  const prev = useMonthMovements(user, shiftMonth(monthKey, -1), version);
  const cat = categoryId === NONE ? NO_CATEGORY : categories.find((c) => c.id === categoryId) ?? NO_CATEGORY;
  const type = categoryId === NONE ? kind : cat.kind ?? kind;
  const match = (m) => m.type === type && (m.category_id ?? NONE) === categoryId;

  const list = movements.filter(match);
  const total = list.reduce((s, m) => s + toArs(m, usdArs), 0);
  const prevTotal = prev.movements.filter(match).reduce((s, m) => s + toArs(m, usdArs), 0);
  const budget = type === 'expense' ? cat.monthly_budget : null;
  const isCurrent = monthKey === currentMonthKey();
  const { elapsed } = monthProgress(monthKey);
  const accName = (id) => accounts.find((a) => a.id === id)?.name ?? 'Cuenta borrada';

  const days = [];
  for (const m of list) {
    const last = days[days.length - 1];
    if (last && last.date === m.occurred_on) last.items.push(m);
    else days.push({ date: m.occurred_on, items: [m] });
  }

  return (
    <div className="sheet-overlay" {...overlayProps} style={{ zIndex }}>
      <div className="sheet tall" role="dialog" aria-modal="true" aria-label={cat.name} ref={sheetRef}>
        <div className="sheet-grabber" aria-hidden="true" />
        <SheetHead
          title={cat.name}
          onClose={() => dismiss()}
          right={
            categoryId !== NONE ? (
              <button type="button" className="icon-btn glass" aria-label={`Editar ${cat.name}`} onClick={() => onEdit(cat)}>
                <Icon name="pencil" size={18} stroke={2.2} />
              </button>
            ) : (
              <span />
            )
          }
        />
        <div className="sheet-body">
          <section className="asset-hero">
            <CategoryDot category={cat} size={60} />
            <span className="asset-hero-value" style={{ color: type === 'income' ? 'var(--green)' : 'var(--label)' }}>
              {formatMoney(total, 'ARS')}
            </span>
            <span className="num" style={{ fontSize: 15, color: 'var(--label-2)' }}>
              {list.length} movimiento{list.length === 1 ? '' : 's'}
              {prevTotal > 0 && ` · ${monthLabel(shiftMonth(monthKey, -1))}: ${formatMoney(prevTotal, 'ARS')}`}
            </span>
          </section>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 6 }}>
            <MonthNav monthKey={monthKey} onChange={setMonthKey} />
          </div>

          {budget ? (
            <div className="preview-box" style={{ marginTop: 14 }}>
              <div>
                <span className="k">Presupuesto</span>
                <span className="v">{formatMoney(budget, 'ARS')}</span>
              </div>
              <Progress
                ratio={total / budget}
                color={total > budget ? '#FF3B30' : total >= budget * 0.8 ? '#FF9500' : categoryStyle(cat).color}
                pace={isCurrent ? elapsed : null}
              />
              <div>
                <span className="k">{total > budget ? 'Te pasaste' : 'Te quedan'}</span>
                <span className="v" style={{ color: total > budget ? 'var(--red)' : undefined }}>
                  {formatMoney(Math.abs(budget - total), 'ARS')}
                </span>
              </div>
            </div>
          ) : null}

          <h2 className="sheet-section-title">Movimientos</h2>
          {!loading && list.length === 0 && (
            <p className="footnote" style={{ margin: '0 24px' }}>
              Nada en {monthLabel(monthKey).toLowerCase()}.
            </p>
          )}
          {days.map((day) => (
            <section key={day.date} style={{ marginBottom: 10 }}>
              <h3 className="section-caption" style={{ margin: '0 24px 6px', fontSize: 13 }}>
                {dayLabel(day.date)}
              </h3>
              <ul className="list">
                {day.items.map((m) => {
                  const account = accName(m.type === 'income' ? m.to_account_id : m.from_account_id);
                  return (
                    <li key={m.id}>
                      <button type="button" className="row" onClick={() => onSelectMovement(m)} style={{ minHeight: 54 }}>
                        <span className="row-body">
                          <span className="row-main">
                            <span className="row-title" style={{ fontSize: 16 }}>{m.note || cat.name}</span>
                            <span className="row-sub">
                              {account}
                              {m.source === 'shortcut' && (
                                <span className="badge-shortcut">
                                  <Icon name="bolt" size={10} stroke={2.6} /> Atajo
                                </span>
                              )}
                            </span>
                          </span>
                          <span className={`row-value ${m.type === 'income' ? 'amount-in' : ''}`} style={{ fontWeight: 500 }}>
                            {m.type === 'income' ? '+' : '−'}
                            {formatAmount(m.amount, m.currency)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <div style={{ height: 20 }} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Administrar categorías
// ---------------------------------------------------------------------------

export function CategoriesSheet({ categories, initialKind = 'expense', onClose, onEdit, zIndex = 63 }) {
  const { overlayProps, sheetRef, dismiss } = useSheet(onClose);
  useEscape(dismiss);
  const [kind, setKind] = useState(initialKind);
  const list = categories.filter((c) => c.kind === kind).sort((a, b) => (a.archived - b.archived) || (a.sort_order ?? 0) - (b.sort_order ?? 0));

  return (
    <div className="sheet-overlay" {...overlayProps} style={{ zIndex }}>
      <div className="sheet tall" role="dialog" aria-modal="true" aria-label="Categorías" ref={sheetRef}>
        <div className="sheet-grabber" aria-hidden="true" />
        <SheetHead title="Categorías" onClose={() => dismiss()} />
        <div className="sheet-body">
          <Segmented
            label="Tipo"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'expense', label: 'Gastos' },
              { value: 'income', label: 'Ingresos' },
            ]}
          />
          <ul className="list" style={{ marginTop: 14 }}>
            {list.map((c) => (
              <li key={c.id}>
                <button type="button" className="row" onClick={() => onEdit(c)} style={{ minHeight: 56, opacity: c.archived ? 0.55 : 1 }}>
                  <CategoryDot category={c} size={34} />
                  <span className="row-body">
                    <span className="row-main">
                      <span className="row-title">{c.name}</span>
                      <span className="row-sub">
                        {c.archived
                          ? 'Oculta'
                          : kind === 'expense'
                            ? c.monthly_budget
                              ? `Presupuesto ${formatMoney(c.monthly_budget, 'ARS')}`
                              : 'Sin presupuesto'
                            : 'Ingreso'}
                      </span>
                    </span>
                    <Icon name="chevronRight" size={15} stroke={2.6} color="var(--label-3)" />
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="row" onClick={() => onEdit({ kind })} style={{ minHeight: 50 }}>
                <span className="dot-icon sm" aria-hidden="true" style={{ background: 'var(--tint-fill)' }}>
                  <Icon name="plus" size={16} stroke={2.6} />
                </span>
                <span className="row-body">
                  <span className="row-action">Nueva categoría</span>
                </span>
              </button>
            </li>
          </ul>
          <p className="footnote" style={{ margin: '10px 24px 24px' }}>
            Tocá una categoría para cambiarle el nombre, el emoji, el color o el presupuesto, ocultarla o borrarla.
          </p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Crear / editar / borrar una categoría
// ---------------------------------------------------------------------------

export function CategoryEditSheet({ userId, category, categories, onClose, onSaved, onToast, zIndex = 64 }) {
  const { overlayProps, sheetRef, dismiss } = useSheet(onClose);
  useEscape(dismiss);
  const isNew = !category.id;
  const kind = category.kind ?? 'expense';
  const [name, setName] = useState(category.name ?? '');
  const [emoji, setEmoji] = useState(category.emoji ?? '');
  const [color, setColor] = useState(category.color ?? null);
  const [budget, setBudget] = useState(category.monthly_budget ? String(category.monthly_budget).replace('.', ',') : '');
  const [visible, setVisible] = useState(!category.archived);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(null); // { count } cuando se pide borrar
  const [moveTo, setMoveTo] = useState('');

  const preview = { ...category, name: name || 'Categoría', emoji: emoji || null, color, kind };
  const others = categories.filter((c) => c.kind === kind && c.id !== category.id && !c.archived);
  const duplicate = categories.some((c) => c.kind === kind && c.id !== category.id && c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const valid = name.trim().length > 0 && !duplicate;

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const monthlyBudget = kind === 'expense' ? parseLocaleNumber(budget) : 0;
      if (isNew) {
        await movementActions.addCategory(userId, { name, emoji, color, kind, monthlyBudget, sortOrder: categories.filter((c) => c.kind === kind).length + 1 });
      } else {
        await movementActions.updateCategory(category.id, { name, emoji, color, monthlyBudget });
        if (visible === !!category.archived) {
          if (visible) await movementActions.updateCategoryVisibility(category.id, true);
          else await movementActions.archiveCategory(category.id);
        }
      }
      haptic();
      onSaved(isNew ? `Categoría "${name.trim()}" creada` : 'Categoría guardada');
      dismiss();
    } catch (e) {
      onToast(e.message);
      setBusy(false);
    }
  };

  const askDelete = async () => {
    const count = await movementActions.countCategoryMovements(category.id);
    setDeleting({ count });
  };
  const confirmDelete = async () => {
    setBusy(true);
    try {
      await movementActions.deleteCategory(category.id, moveTo || null);
      haptic();
      onSaved(`Categoría "${category.name}" borrada`);
      dismiss();
    } catch (e) {
      onToast(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="sheet-overlay" {...overlayProps} style={{ zIndex }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={isNew ? 'Nueva categoría' : `Editar ${category.name}`} ref={sheetRef}>
        <div className="sheet-grabber" aria-hidden="true" />
        <SheetHead
          title={isNew ? 'Nueva categoría' : 'Editar categoría'}
          onClose={() => dismiss()}
          right={
            <button type="button" className="icon-btn glass tint" aria-label="Guardar" onClick={save} disabled={!valid || busy} style={{ opacity: valid && !busy ? 1 : 0.45 }}>
              <Icon name="check" size={20} stroke={2.8} />
            </button>
          }
        />
        <div className="sheet-body">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, margin: '14px 0 6px' }}>
            <CategoryDot category={preview} size={64} />
            <span style={{ fontSize: 13, color: 'var(--label-2)' }}>{kind === 'expense' ? 'Categoría de gasto' : 'Categoría de ingreso'}</span>
          </div>

          <ul className="form-list">
            <li>
              <label className="form-row">
                <span>Nombre</span>
                <input value={name} maxLength={30} placeholder="Ej: Mascotas" onChange={(e) => setName(e.target.value)} style={{ color: 'var(--label)' }} autoFocus={isNew} />
              </label>
            </li>
            <li>
              <label className="form-row">
                <span>Emoji</span>
                <input value={emoji} maxLength={4} placeholder="Opcional" onChange={(e) => setEmoji(e.target.value)} style={{ color: 'var(--label)' }} />
              </label>
            </li>
            {kind === 'expense' && (
              <li>
                <label className="form-row">
                  <span>Presupuesto mensual</span>
                  <input inputMode="decimal" value={budget} placeholder="Sin tope" onChange={(e) => setBudget(e.target.value)} style={{ color: 'var(--label)' }} />
                </label>
              </li>
            )}
            {!isNew && (
              <li>
                <label className="form-row">
                  <span>Mostrar en la app</span>
                  <span style={{ flex: 1 }} />
                  <input type="checkbox" switch="" checked={visible} onChange={(e) => setVisible(e.target.checked)} style={{ flex: 'none', width: 'auto' }} />
                </label>
              </li>
            )}
          </ul>
          {duplicate && <div className="sheet-error">Ya tenés una categoría con ese nombre.</div>}

          <h2 className="sheet-section-title">Color</h2>
          <div className="color-swatches" role="radiogroup" aria-label="Color">
            <button type="button" role="radio" aria-checked={!color} className="swatch auto" onClick={() => setColor(null)} aria-label="Color automático">
              Auto
            </button>
            {CATEGORY_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} className="swatch" style={{ background: c }} onClick={() => setColor(c)} aria-label={`Color ${c}`} />
            ))}
          </div>

          {!isNew && !deleting && (
            <ul className="list" style={{ marginTop: 22 }}>
              <li>
                <button type="button" className="row" onClick={askDelete} style={{ minHeight: 48, justifyContent: 'center', paddingLeft: 0 }}>
                  <span className="row-action danger">Borrar categoría</span>
                </button>
              </li>
            </ul>
          )}

          {deleting && (
            <div className="preview-box" style={{ marginTop: 22, gap: 10 }}>
              <span style={{ fontSize: 15 }}>
                {deleting.count > 0
                  ? `"${category.name}" tiene ${deleting.count} movimiento${deleting.count === 1 ? '' : 's'}. ¿Adónde los paso? Los saldos no cambian.`
                  : `"${category.name}" no tiene movimientos.`}
              </span>
              {deleting.count > 0 && (
                <select className="text-input" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} aria-label="Mover movimientos a">
                  <option value="">Dejarlos sin categoría</option>
                  {others.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="capsule-btn plain" style={{ flex: 1 }} onClick={() => setDeleting(null)}>
                  Cancelar
                </button>
                <button type="button" className="capsule-btn" style={{ flex: 1, border: 0, background: 'var(--red)', color: '#fff', font: 'inherit', fontWeight: 600 }} onClick={confirmDelete} disabled={busy}>
                  Borrar
                </button>
              </div>
            </div>
          )}
          <div style={{ height: 24 }} />
        </div>
      </div>
    </div>
  );
}

export { NONE as NO_CATEGORY_ID };
