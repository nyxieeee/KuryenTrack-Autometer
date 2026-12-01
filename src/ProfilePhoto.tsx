import { Feedback } from './Interface';
import { useRef, useState } from 'react';

const photoKey = 'kt-r21:profile-photo';
const maxSize = 10 * 1024 * 1024;

export function loadProfilePhoto() {
  try {
    const stored = localStorage.getItem(photoKey);
    return stored?.startsWith('data:image/jpeg;base64,') ? stored : null;
  } catch {
    return null;
  }
}

export function saveProfilePhoto(photo: string | null) {
  try {
    if (photo === null) localStorage.removeItem(photoKey);
    else localStorage.setItem(photoKey, photo);
    return true;
  } catch {
    return false;
  }
}

export function ProfileAvatar({ name, photo }: { name: string; photo: string | null }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
  return <span className="profile-avatar" aria-hidden="true">
    {photo ? <img src={photo} alt="" /> : initials || 'KT'}
  </span>;
}

async function preparePhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > maxSize) {
    throw new Error('Choose a JPG, PNG, or WebP image up to 10 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!side) throw new Error('Empty image');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.fillStyle = '#f8f6ec';
    context.fillRect(0, 0, 256, 256);
    context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
    return canvas.toDataURL('image/jpeg', .85);
  } catch {
    throw new Error('That image could not be opened. Choose another photo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ProfilePhotoSettings({ name, photo, onPhoto }: {
  name: string; photo: string | null; onPhoto: (value: string | null) => boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState(false);
  return <div className="profile-photo-settings">
    <ProfileAvatar name={name} photo={photo}/>
    <div className="toolbar">
      <input ref={input} type="file" aria-label="Profile picture file" accept="image/jpeg,image/png,image/webp" hidden
        onChange={async event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          setBusy(true);
          setStatus('');
          setError(false);
          try {
            const picture = await preparePhoto(file);
            setStatus(onPhoto(picture) ? 'Profile picture saved.' : 'Picture updated for this session. Browser storage is unavailable.');
          } catch (error) {
            setError(true);
            setStatus(error instanceof Error ? error.message : 'Unable to update picture.');
          } finally {
            setBusy(false);
          }
        }}/>
      <button type="button" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Opening photo…' : photo ? 'Change photo' : 'Upload photo'}</button>
      {photo && <button type="button" disabled={busy} onClick={() => {
        setError(false);
        setStatus(onPhoto(null) ? 'Profile picture removed.' : 'Picture removed for this session. Browser storage is unavailable.');
      }}>Remove photo</button>}
    </div>
    {status && <Feedback tone={error?'error':'info'}>{status}</Feedback>}
  </div>;
}
