import { Feedback, Select } from './Interface';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { households } from './data';
import { claimLifetime, isHousehold, provisionMeter } from './meterRegistry';
import type { MeterRecord } from './meterRegistry';
import { DataTable, Panel } from './Visuals';

function generateCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), value => value.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function MeterManagement({ records, admin, save }: {
  records: MeterRecord[];
  admin: boolean;
  save: (records: MeterRecord[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<MeterRecord | null>(null);
  const [issued, setIssued] = useState<MeterRecord | null>(null);

  function open(record: MeterRecord | null) {
    setEditing(record);
    setError('');
    setIssued(null);
    dialog.current?.showModal();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (editing) {
      const household = data.get('household');
      if (!isHousehold(household)) return;
      save(records.map(record => record.serial === editing.serial ? { ...record, household } : record));
      setStatus(editing.serial + ' assigned to Unit ' + household + '.');
      dialog.current?.close();
      return;
    }
    const code = generateCode();
    const result = provisionMeter(records, String(data.get('serial')), Date.now(), code);
    if ('error' in result) {
      setError(result.error ?? '');
      return;
    }
    save(result.records);
    setIssued(result.record);
    setStatus(result.record.serial + ' provisioned.');
  }

  return (
    <Panel title="Meter registry" action={admin ?
      <button onClick={() => open(null)}>Provision meter</button> : <Link to="/onboarding">Claim meter</Link>}>
      <p className="muted">New meters appear here when provisioned or claimed. They have no sample readings by default.</p>
      <DataTable headers={admin ? ['Serial', 'Assignment', 'State', 'Action'] : ['Serial', 'Assignment', 'State']}
        rows={records.map(record => {
          const expired = Date.now() >= record.expiresAt;
          const row = [record.serial, record.household ? 'Unit ' + record.household : 'Unassigned',
            record.household ? 'Awaiting readings' : expired ? 'Code expired' : 'Ready to claim'];
          return admin ? [...row, record.household ? <button onClick={() => open(record)}>Transfer</button> :
            <button onClick={() => {
              open(null);
              setIssued(record);
            }}>View code</button>] : row;
        })} />
      {status && <Feedback tone="success">{status}</Feedback>}
      {admin && <dialog className="meter-dialog motion-modal" ref={dialog} aria-labelledby="meter-dialog-title">
        <h2 id="meter-dialog-title">{issued ? 'Meter claim code' : editing ? 'Transfer ' + editing.serial : 'Provision a meter'}</h2>
        {issued ? <div className="stack">
          <p>Serial <strong>{issued.serial}</strong></p>
          <p>Claim code <code className="claim-code">{issued.code}</code></p>
          <p className="muted">One-time code · Expires 24 hours after issue.</p>
          <button onClick={() => {
            const now = Date.now();
            const next = { ...issued, code: generateCode(), issuedAt: now, expiresAt: now + claimLifetime };
            save(records.map(record => record.serial === next.serial ? next : record));
            setIssued(next);
            setStatus(next.serial + ' claim code renewed.');
          }}>Renew claim code</button>
          <button onClick={() => dialog.current?.close()}>Done</button>
        </div> : <form className="stack" key={editing?.serial ?? 'new'} onSubmit={submit}>
          {editing ? <Select label="Destination household" name="household" required defaultValue="">
            <option value="" disabled>Select household</option>
            {households.filter(home => home.id !== editing.household).map(home => <option key={home.id} value={home.id}>{home.label}</option>)}
          </Select> : <label>Meter serial<input name="serial" required maxLength={32} placeholder="AM-SPARE-01" autoFocus /></label>}
          {error && <Feedback tone="error">{error}</Feedback>}
          <div className="toolbar"><button type="submit" className="primary">{editing ? 'Confirm transfer' : 'Generate claim code'}</button>
            <button type="button" onClick={() => dialog.current?.close()}>Cancel</button></div>
        </form>}
      </dialog>}
    </Panel>
  );
}
