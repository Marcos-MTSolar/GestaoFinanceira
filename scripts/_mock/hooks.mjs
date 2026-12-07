const base = new URL('./', import.meta.url);
export async function resolve(specifier, context, next) {
  if (specifier === 'firebase/firestore') return { url: new URL('firestore.mjs', base).href, shortCircuit: true };
  if (/lib\/firebase(\.ts)?$/.test(specifier)) return { url: new URL('firebase.mjs', base).href, shortCircuit: true };
  return next(specifier, context);
}
