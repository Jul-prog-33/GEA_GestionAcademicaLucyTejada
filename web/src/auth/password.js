export const passwordHint = 'Usa al menos 8 caracteres, una may\u00fascula, un n\u00famero y un s\u00edmbolo.';

export function validPassword(value) {
  return typeof value === 'string' && value.length >= 8 && new TextEncoder().encode(value).length <= 72 &&
    /[A-Z]/.test(value) && /[0-9]/.test(value) && /[^A-Za-z0-9]/.test(value);
}
