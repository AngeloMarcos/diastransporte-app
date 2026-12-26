// Regra mínima de senha aplicada sempre que uma senha é CRIADA/REDEFINIDA
// (cadastro, "esqueci minha senha", redefinição pelo admin) — nunca no
// login, pra não trancar fora quem já tinha uma senha de antes desta regra
// existir. Client-safe: sem import de servidor.

export const SENHA_MIN = 8;
export const SENHA_REGRA_TEXTO = `Pelo menos ${SENHA_MIN} caracteres, com letras e números.`;

export function senhaForte(senha: string): boolean {
  return senha.length >= SENHA_MIN && /[a-zA-Z]/.test(senha) && /[0-9]/.test(senha);
}

// Sem letras e números que se confundem lidos em voz alta ou no WhatsApp
// (l/I/1, O/0).
const LETRAS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITOS = "23456789";

/** Senha provisória para o admin passar à pessoa: 6 letras + 4 números,
 * sorteados com crypto (não Math.random). Sempre passa em senhaForte(). */
export function gerarSenhaProvisoria(): string {
  const n = new Uint32Array(10);
  crypto.getRandomValues(n);
  const sorteio = Array.from(n);
  const letras = sorteio.slice(0, 6).map((v) => LETRAS[v % LETRAS.length] ?? "a");
  const numeros = sorteio.slice(6).map((v) => DIGITOS[v % DIGITOS.length] ?? "2");
  return letras.join("") + numeros.join("");
}
