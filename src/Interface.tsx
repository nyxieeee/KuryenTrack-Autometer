import { Children, Component, createContext, isValidElement, useContext, useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import * as Menu from '@radix-ui/react-select';
import { CaretDown, CaretUp, Check, CheckCircle, Info, WarningCircle, X } from '@phosphor-icons/react';
import { Link } from 'react-router-dom';

type Option = ReactElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>;
export function Select({ label, value, defaultValue, name, required, children, onValueChange }: {
  label: string;
  value?: string | number;
  defaultValue?: string | number;
  name?: string;
  required?: boolean;
  children: ReactNode;
  onValueChange?: (value: string) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const [reduced, setReduced] = useState(false);
  const options = Children.toArray(children).filter((child): child is Option => isValidElement(child));
  const placeholder = options.find(option => option.props.value === '')?.props.children ?? 'Select an option';
  return <label className="select-field" htmlFor={id}>
    <span>{label}</span>
    <Menu.Root name={name} required={required} value={value === undefined ? undefined : String(value)}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)} onValueChange={onValueChange}
      onOpenChange={open => {
        if (!open) return;
        setLayer(trigger.current?.closest('dialog') ?? null);
        setReduced(Boolean(trigger.current?.closest('.reduced')));
      }}>
      <Menu.Trigger ref={trigger} id={id} className="select-trigger">
        <Menu.Value placeholder={placeholder}/><Menu.Icon asChild><CaretDown size={15}/></Menu.Icon>
      </Menu.Trigger>
      <Menu.Portal container={layer ?? undefined}>
        <Menu.Content position="item-aligned"
          className={`select-menu ${reduced ? 'reduced' : ''}`}>
          <Menu.ScrollUpButton className="select-scroll"><CaretUp size={14}/></Menu.ScrollUpButton>
          <Menu.Viewport className="select-options">
            {options.map(option => {
              const value = String(option.props.value ?? option.props.children ?? '');
              return value ? <Menu.Item value={value} disabled={option.props.disabled} key={value} className="select-option">
                <Menu.ItemText>{option.props.children}</Menu.ItemText>
                <Menu.ItemIndicator className="select-check"><Check size={16}/></Menu.ItemIndicator>
              </Menu.Item> : null;
            })}
          </Menu.Viewport>
          <Menu.ScrollDownButton className="select-scroll"><CaretDown size={14}/></Menu.ScrollDownButton>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  </label>;
}

type FeedbackTone = 'info' | 'success' | 'error';
export function Feedback({ children, tone = 'info', onDismiss }: {
  children: ReactNode; tone?: FeedbackTone; onDismiss?: () => void;
}) {
  const Icon = tone === 'error' ? WarningCircle : tone === 'success' ? CheckCircle : Info;
  return <div className={`kt-feedback kt-feedback-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
    <Icon size={18} aria-hidden="true"/><span>{children}</span>
    {onDismiss && <button type="button" className="icon-button" onClick={onDismiss} aria-label="Dismiss message"><X size={16}/></button>}
  </div>;
}

const ToastContext = createContext<(message: string, tone?: FeedbackTone) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function FeedbackLayer({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ message: string; tone: FeedbackTone; id: number; layer?: HTMLElement; closing?: boolean } | null>(null);
  const next = useRef(0);
  function notify(message: string, tone: FeedbackTone = 'info', layer?: HTMLElement) {
    setNotice({ message, tone, layer, id: ++next.current });
  }
  function invalid(event: FormEvent) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement || input instanceof HTMLSelectElement || input instanceof HTMLTextAreaElement)) return;
    event.preventDefault();
    if (input.form && Array.from(input.form.elements).find(element =>
      element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement
        ? element.willValidate && !element.validity.valid : false) !== input) return;
    const trigger = input instanceof HTMLSelectElement && input.getAttribute('aria-hidden') === 'true'
      ? input.parentElement?.querySelector<HTMLElement>('[role=combobox]') : null;
    (trigger ?? input).focus();
    notify(input.validationMessage || 'Check the highlighted field.', 'error', input.closest('dialog') ?? undefined);
  }
  function dismiss() {
    setNotice(current => {
      if (!current || current.closing) return current;
      const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        Boolean(document.querySelector('.shell.reduced, .account-page.reduced'));
      return reduced ? null : { ...current, closing: true };
    });
  }
  useEffect(()=>{
    if (!notice) return;
    const id=notice.id;
    const timer=window.setTimeout(()=>{
      if(notice.closing)setNotice(current=>current?.id===id?null:current);
      else dismiss();
    }, notice.closing?300:6500);
    return ()=>window.clearTimeout(timer);
  }, [notice]);

  return <ToastContext.Provider value={notify}>
    <div onInvalidCapture={invalid}>{children}</div>
    {notice && createPortal(<div key={notice.id} className="toast-slot" data-closing={notice.closing || undefined}
      onAnimationEnd={event=>{
        if(event.target===event.currentTarget&&notice.closing)setNotice(current=>current?.id===notice.id?null:current);
      }}>
      <Feedback tone={notice.tone} onDismiss={dismiss}>{notice.message}</Feedback>
    </div>, notice.layer ?? document.body)}
  </ToastContext.Provider>;
}

export function ProblemPage({ kind }: { kind: '404' | '403' | 'error' }) {
  const titles = { '404': 'Page not found', '403': 'Pilot site access required', error: 'Something went wrong' };
  const descriptions = {
    '404': 'This page may have moved, or the address may be incorrect.',
    '403': 'Open the Pilot site workspace to view household and device administration.',
    error: 'KuryenTrack could not display this page. Reload to try again.',
  };
  useEffect(()=>{document.title = titles[kind] + ' · KuryenTrack';}, [kind]);
  return <main className="account-page problem-page">
    <section className="panel signin">
      <Link className="brand" to="/"><img src="/kuryentrack.svg" alt="" width="44" height="44"/><strong>KuryenTrack</strong></Link>
      <span className="problem-code">{kind === 'error' ? 'App error' : kind}</span>
      <h1>{titles[kind]}</h1><p className="muted">{descriptions[kind]}</p>
      <div className="toolbar">
        {kind === 'error' ? <button className="primary" onClick={()=>window.location.reload()}>Reload app</button>
          : <Link to={kind==='403'?'/app/settings':'/app/overview'} className="primary problem-action">{kind==='403'?'Open Settings':'Back to overview'}</Link>}
        {kind !== '404' && <a href="/app/overview">Go to overview</a>}
      </div>
    </section>
  </main>;
}

export class AppErrorBoundary extends Component<{children:ReactNode}, {failed:boolean}> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <ProblemPage kind="error"/> : this.props.children; }
}
