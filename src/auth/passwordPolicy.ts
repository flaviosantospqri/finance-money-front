export function passwordPolicyError(password: string): string | null {
  if (password.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.'
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password) || !/[^\p{L}\p{N}\s]/u.test(password)) {
    return 'Inclua letras, números e símbolos na senha.'
  }
  return null
}
