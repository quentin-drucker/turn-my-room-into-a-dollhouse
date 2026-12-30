// Keeps the visitor's last scan in this browser, so a reload does not lose it. Nothing is sent anywhere.
const open = () => new Promise((resolve, reject) => {
  const r = indexedDB.open('dollhouse', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
async function run(mode, work) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction('files', mode), r = work(t.objectStore('files'));
      t.oncomplete = () => resolve(r.result);
      t.onabort = t.onerror = () => reject(t.error);
    });
  } finally { db.close(); }
}
export const keepScan = files => run('readwrite', s => s.put(files, 'scan')).then(() => true, () => false);
export const storedScan = () => run('readonly', s => s.get('scan')).catch(() => null);
export const forgetScan = () => run('readwrite', s => s.delete('scan')).catch(() => {});
