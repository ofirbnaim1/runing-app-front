type ClientCrypto = {
  randomUUID?: () => string;
  getRandomValues?: (values: Uint8Array) => Uint8Array;
};

function getBrowserCrypto(): ClientCrypto | undefined {
  return (globalThis as typeof globalThis & { crypto?: ClientCrypto }).crypto;
}

function formatUuidBytes(bytes: Uint8Array) {
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0'));
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}

export function createClientId(cryptoSource: ClientCrypto | null | undefined = getBrowserCrypto()) {
  if (typeof cryptoSource?.randomUUID === 'function') {
    try {
      return cryptoSource.randomUUID();
    } catch {
      // Continue to the compatible random-values fallback.
    }
  }

  if (typeof cryptoSource?.getRandomValues === 'function') {
    try {
      const bytes = cryptoSource.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      return formatUuidBytes(bytes);
    } catch {
      // Continue to the last-resort non-cryptographic identifier.
    }
  }

  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
}
