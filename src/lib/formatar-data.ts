/** "2026-09-20" → "20/09/2026". Só mexe no texto, sem new Date: converter
 * para Date e voltar pode trocar o dia por causa do fuso. Texto fora do
 * formato volta como veio. */
export function formatarData(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
