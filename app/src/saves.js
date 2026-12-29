// A copy of everything the games saved, as one piece of text.
const MARK = 'nb-app-saves'; // While this is there, the phone has not cleared the storage.

export function snapshot(storage) {
  const all = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== MARK) all[key] = storage.getItem(key);
  }
  return JSON.stringify(all);
}

/** Put the copy back, but only into storage that was cleared. Newer saves always win. */
export function restore(storage, copy) {
  if (storage.getItem(MARK)) return false;
  let all = {};
  try {
    all = JSON.parse(copy ?? '{}') ?? {};
  } catch {
    // A damaged copy: start fresh rather than not at all.
  }
  for (const [key, value] of Object.entries(all)) if (storage.getItem(key) === null) storage.setItem(key, value);
  storage.setItem(MARK, '1');
  return Object.keys(all).length > 0;
}
