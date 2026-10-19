// A binary download (PDF, image) whose body arrived as base64 text, as API Gateway sends it when the request
// did not ask for a binary type, is turned back into its bytes.
const BASE64_SIGNATURES = ['JVBER', 'iVBOR', '/9j/'];

export async function repairBase64Blob(blob: Blob): Promise<Blob> {
  const head = await blob.slice(0, 8).text();
  if (!BASE64_SIGNATURES.some((signature) => head.startsWith(signature))) return blob;
  const text = (await blob.text()).replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return blob;
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const type = head.startsWith('JVBER') ? 'application/pdf' : head.startsWith('iVBOR') ? 'image/png' : 'image/jpeg';
  return new Blob([bytes], { type });
}
