const SYSTEM_CODE_KEY = 'aptpos_standalone_system_code_v2';
const NUMERIC_12_PATTERN = /^\d{12}$/;

function generate12DigitSystemCode(): string {
  let code = '';
  while (code.length < 12) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      // Unbiased modulo 10 (reject 250..255)
      if (byte < 250) {
        code += String(byte % 10);
        if (code.length === 12) break;
      }
    }
  }
  return code;
}

export function createFallbackSystemCode(): string {
  return generate12DigitSystemCode();
}

export function readPersistentSystemCode(): string {
  try {
    const saved = localStorage.getItem(SYSTEM_CODE_KEY)?.trim() || '';
    if (NUMERIC_12_PATTERN.test(saved)) {
      return saved;
    }
    const generated = generate12DigitSystemCode();
    localStorage.setItem(SYSTEM_CODE_KEY, generated);
    return generated;
  } catch {
    return generate12DigitSystemCode();
  }
}

export function getLocalLanAddresses(): string[] {
  return ['127.0.0.1'];
}
