// Enquadramento das fotos da frota (auditoria do site, P2 item 11): as 8
// fotos são retratos (ex.: 787×1400) exibidas em cards paisagem, e o corte
// no centro (50% 50%) mostrava mais prédio e céu do que carro. Cada valor é a
// altura onde o carro está na foto, medida numa folha com grade de 10%.
//
// Vale para os dois formatos da mesma foto: public/frota/frota-N.jpeg (o
// banco aponta para eles) e src/assets/frota-N-<hash>.webp (bundle). Foto
// enviada pelo admin não está no mapa e continua centralizada.
const FOCO_VERTICAL: Record<string, number> = {
  "frota-1": 68,
  "frota-2": 52,
  "frota-3": 57,
  "frota-4": 50,
  "frota-5": 58,
  "frota-6": 62,
  "frota-7": 60,
  "frota-8": 50,
};

/** Valor para `object-position` da foto. */
export function focoDaFoto(src: string | null | undefined): string {
  const nome = /(?:^|\/)(frota-\d+)(?:[-.][^/]*)?$/.exec(src ?? "")?.[1];
  const y = nome ? FOCO_VERTICAL[nome] : undefined;
  return `50% ${y ?? 50}%`;
}
