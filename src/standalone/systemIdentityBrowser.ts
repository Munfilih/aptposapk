const SYSTEM_CODE_KEY = 'aptpos_standalone_system_code_v1';

export function createFallbackSystemCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `VAN-${hex}`;
}

export function readPersistentSystemCode(): string {
  try {
    const saved = localStorage.getItem(SYSTEM_CODE_KEY);
    if (saved && saved.trim()) return saved.trim();
    const generated = createFallbackSystemCode();
    localStorage.setItem(SYSTEM_CODE_KEY, generated);
    return generated;
  } catch {
    return createFallbackSystemCode();
  }
}

export function getLocalLanAddresses(): string[] {
  return ['127.0.0.1'];
}
