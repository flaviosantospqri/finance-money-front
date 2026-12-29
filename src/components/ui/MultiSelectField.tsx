import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export type MultiSelectOption = { id: string; label: string; detail?: string };

type MultiSelectFieldProps = {
  label: string;
  placeholder: string;
  options: MultiSelectOption[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
  emptyText: string;
  allSelected?: boolean;
  allLabel?: string;
  selectionLabel?: string;
  disabled?: boolean;
  helperText?: string;
};

export function MultiSelectField({
  label, placeholder, options, selectedIds, onToggle, onClear, emptyText,
  allSelected = false, allLabel = 'Todas', selectionLabel,
  disabled = false, helperText,
}: MultiSelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const selected = options.filter(option => selectedIds.includes(option.id));
  const filtered = options.filter(option => `${option.label} ${option.detail ?? ''}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));

  useEffect(() => {
    function dismiss(event: MouseEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) { if (event.key === 'Escape') setOpen(false); }
    document.addEventListener('mousedown', dismiss);
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('mousedown', dismiss); document.removeEventListener('keydown', onKeyDown); };
  }, []);

  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);

  return <div className={`multi-select-field ${open ? 'multi-select-open' : ''} ${disabled ? 'multi-select-disabled' : ''}`} ref={root}>
    <div className="multi-select-heading"><label>{label}{!allSelected && selectionLabel && <span>{selectionLabel}</span>}</label>{(allSelected || selected.length > 0) && <button type="button" onClick={() => { onClear(); setSearch(''); }}>Limpar</button>}</div>
    <div className="multi-select-control" aria-disabled={disabled} onClick={() => { if (!disabled) setOpen(true); }}>
      <div className="multi-select-chips">
        {allSelected && <span className="multi-select-chip multi-select-all-chip">{allLabel}</span>}
        {!allSelected && selected.map(option => <span className="multi-select-chip" key={option.id}>{option.label}<button type="button" aria-label={`Remover ${option.label}`} onClick={event => { event.stopPropagation(); onToggle(option.id); }}><Icon name="close" size={12} /></button></span>)}
        <input aria-label={`Buscar ${label.toLocaleLowerCase('pt-BR')}`} type="search" placeholder={allSelected || selected.length ? 'Adicionar...' : placeholder} value={search} disabled={disabled} onChange={event => { setSearch(event.target.value); setOpen(true); }} onFocus={() => { if (!disabled) setOpen(true); }} />
      </div>
      <button className="multi-select-chevron" type="button" disabled={disabled} aria-label={`${open ? 'Fechar' : 'Abrir'} opções de ${label.toLocaleLowerCase('pt-BR')}`} aria-expanded={open} onClick={event => { event.stopPropagation(); if (!disabled) setOpen(current => !current); }}><Icon name="chevron" size={15} /></button>
    </div>
    {helperText && <small className="multi-select-helper">{helperText}</small>}
    {open && <div className="multi-select-menu" role="listbox" aria-label={label} aria-multiselectable="true">
      <div className="multi-select-menu-top"><span>{allSelected ? allLabel : `${selected.length} selecionado${selected.length === 1 ? '' : 's'}`}</span><button type="button" onClick={() => { onClear(); setSearch(''); }}>Limpar seleção</button></div>
      <div className="multi-select-options">{filtered.map(option => {
        const checked = allSelected || selectedIds.includes(option.id);
        return <button key={option.id} type="button" role="option" aria-selected={checked} className={`multi-select-option ${checked ? 'multi-select-option-selected' : ''}`} onClick={() => onToggle(option.id)}><span className="multi-select-check">{checked && <Icon name="check" size={12} />}</span><span className="multi-select-option-copy"><strong>{option.label}</strong>{option.detail && <small>{option.detail}</small>}</span></button>;
      })}{!filtered.length && <p className="multi-select-empty">{emptyText}</p>}</div>
    </div>}
  </div>;
}
