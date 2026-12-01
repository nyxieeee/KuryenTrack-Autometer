import { useRef, useState } from 'react';
import { Feedback } from './Interface';
import { Panel } from './Visuals';

export function AccountActions({ signOut, deleteAccount }: {
  signOut: () => void;
  deleteAccount: () => boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);

  return <Panel title="Account actions">
    <div className="toolbar">
      <button type="button" onClick={signOut}>Sign out</button>
      <button type="button" className="danger-button" onClick={() => {
        setFailed(false);
        dialog.current?.showModal();
      }}>Delete account</button>
    </div>
    <dialog ref={dialog} className="meter-dialog motion-modal" aria-labelledby="delete-title" aria-describedby="delete-description">
      <h2 id="delete-title">Delete your local account?</h2>
      <div className="stack">
        <p id="delete-description">This clears your photo, display name, and personal preferences in this browser and signs you out. Household limits and meter assignments are kept.</p>
        {failed && <Feedback tone="error">Browser storage is unavailable. Your account could not be cleared.</Feedback>}
        <div className="toolbar">
          <button type="button" autoFocus onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className="danger-button danger-confirm" onClick={() => {
            if (deleteAccount()) dialog.current?.close();
            else setFailed(true);
          }}>Delete my local account</button>
        </div>
      </div>
    </dialog>
  </Panel>;
}
