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
const put = value => run('readwrite', s => s.put(value, 'scan'));
/** Some private windows refuse files but take their plain bytes. */
export const keepScan = files => put(files)
  .catch(async () => put(await Promise.all(files.map(async f => ({ name: f.name, bytes: await f.arrayBuffer() })))))
  .then(() => true, () => false);
export const storedScan = () => run('readonly', s => s.get('scan'))
  .then(list => list?.map(f => f instanceof Blob ? f : new File([f.bytes], f.name)) ?? null, () => null);
export const hasScan = () => run('readonly', s => s.count('scan')).then(n => n > 0, () => false);
export const forgetScan = () => run('readwrite', s => s.delete('scan')).catch(() => {});
