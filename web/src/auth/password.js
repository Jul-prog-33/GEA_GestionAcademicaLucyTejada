export const passwordHint = 'Usa al menos 8 caracteres, una mayúscula, un número y un símbolo. El máximo es 72 bytes.';

export function validPassword(value) {
  return typeof value === 'string' && value.length >= 8 && new TextEncoder().encode(value).length <= 72 &&
    /[A-Z]/.test(value) && /[0-9]/.test(value) && /[^A-Za-z0-9]/.test(value);
}
