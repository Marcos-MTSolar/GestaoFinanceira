// Firestore falso em memória, só para testar o serviço de dados sem rede (Parte 42).
export const __banco = new Map(); // "colecao/id" -> dado
export const __escritas = [];
const ouvintes = [];
export const collection = (_db, nome) => ({ __colecao: nome });
export const doc = (_db, colecao, id) => ({ __colecao: colecao, __id: id });
export const query = (c) => c;
export const where = () => ({});
export const deleteField = () => ({ __deleteField: true });
const chave = (r) => `${r.__colecao}/${r.__id}`;
export const setDoc = async (ref, dado) => { __banco.set(chave(ref), { ...(__banco.get(chave(ref)) || {}), ...dado }); __escritas.push({ op: 'set', chave: chave(ref) }); };
export const updateDoc = async (ref, dado) => { __banco.set(chave(ref), { ...(__banco.get(chave(ref)) || {}), ...dado }); __escritas.push({ op: 'update', chave: chave(ref) }); };
export const deleteDoc = async (ref) => { __banco.delete(chave(ref)); __escritas.push({ op: 'delete', chave: chave(ref) }); };
export const writeBatch = () => {
  const ops = [];
  return {
    set: (r, d) => ops.push(() => setDoc(r, d)), update: (r, d) => ops.push(() => updateDoc(r, d)), delete: (r) => ops.push(() => deleteDoc(r)),
    commit: async () => { for (const o of ops) await o(); },
  };
};
export const getDocs = async (c) => ({ docs: [...__banco.entries()].filter(([k]) => k.startsWith(c.__colecao + '/')).map(([, v]) => ({ data: () => v })) });
export const onSnapshot = (c, ok) => {
  if (c.__id) {
    const k = chave(c);
    queueMicrotask(() => ok({ exists: () => __banco.has(k), data: () => __banco.get(k), id: c.__id }));
    return () => {};
  }
  const docs = [...__banco.entries()].filter(([k]) => k.startsWith(c.__colecao + '/')).map(([, v]) => ({ data: () => v, id: '' }));
  queueMicrotask(() => ok({ docs, forEach: (f) => docs.forEach(f) }));
  ouvintes.push(c);
  return () => {};
};
export const getFirestore = () => ({});
export const initializeFirestore = () => ({});
export const serverTimestamp = () => new Date().toISOString();
export const Timestamp = { now: () => new Date() };
