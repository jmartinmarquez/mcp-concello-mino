// app/api/[transport]/route.ts
//
// Servidor MCP del Concello de Miño sobre mcp-handler.
// (NO uses @vercel/mcp-adapter: su "latest" en npm, la 0.3.2, es un paquete
//  vacío sin código; se renombró a mcp-handler.)
//
// La tool consulta la sindicación oficial de la Plataforma de Contratación
// del Sector Público (PLACSP), sindicación 643 = licitaciones de perfiles de
// contratante (excluye contratos menores). El feed son ficheros ATOM con
// datos en formato CODICE 2.07, de máximo 500 entries, encadenados con
// <link rel="next">. NO admite búsqueda por parámetro: hay que descargar y
// filtrar por órgano de contratación en el propio código.
//
// Requiere: npm install fast-xml-parser

import { createMcpHandler } from 'mcp-handler';
import { z } from 'zod';
import { XMLParser } from 'fast-xml-parser';

// URL base de la sindicación 643 (fichero ATOM "cabecera", el más reciente).
const FEED_BASE =
  'https://contrataciondelsectorpublico.gob.es/sindicacion/sindicacion_643/licitacionesPerfilesContratanteCompleto3.atom';

// Cuántos ficheros encadenados (rel=next) recorrer como máximo por consulta.
// Cada uno son ~500 licitaciones. Súbelo si Miño no aparece, pero ojo con el
// tiempo de ejecución de la función serverless (ver maxDuration abajo).
const MAX_PAGINAS = 4;

// Presupuesto de tiempo total, para no agotar el límite de la función.
const PRESUPUESTO_MS = 25_000;

// quitar tildes + minúsculas, para que "Miño", "MINO", "mino" casen igual.
const normaliza = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true, // convierte <cac:PartyName><cbc:Name> en PartyName.Name
});

// Busca recursivamente la primera aparición de una clave y devuelve su texto.
// Robusto frente a la profundidad variable del árbol CODICE.
function buscaProfundo(nodo: any, clave: string): string | undefined {
  if (nodo == null || typeof nodo !== 'object') return undefined;
  for (const k of Object.keys(nodo)) {
    if (k === clave) {
      const v = nodo[k];
      if (v == null) continue;
      if (typeof v === 'object') {
        // p.ej. <TotalAmount currencyID="EUR">123</TotalAmount> -> {'#text':123,...}
        if ('#text' in v) return String(v['#text']);
        continue;
      }
      return String(v);
    }
    const anidado = buscaProfundo(nodo[k], clave);
    if (anidado !== undefined) return anidado;
  }
  return undefined;
}

function textoDe(v: any): string {
  if (v == null) return '';
  if (typeof v === 'object') return String(v['#text'] ?? '');
  return String(v);
}

// De un <entry> saca un registro legible con lo esencial.
function extraeLicitacion(entry: any) {
  const titulo = textoDe(entry.title);
  const resumen = textoDe(entry.summary);

  // El <link> puede venir como objeto o como array; cogemos el deeplink humano.
  let url = '';
  const links = entry.link ? (Array.isArray(entry.link) ? entry.link : [entry.link]) : [];
  const alt = links.find((l: any) => l['@_rel'] === 'alternate') ?? links[0];
  if (alt) url = alt['@_href'] ?? '';

  // Campos CODICE (best-effort: si no están, quedan vacíos, no rompe nada).
  const cfs = entry.ContractFolderStatus ?? entry;
  const objeto = buscaProfundo(cfs.ProcurementProject ?? cfs, 'Name') ?? '';
  const organo =
    buscaProfundo(cfs.LocatedContractingParty ?? cfs, 'Name') ??
    buscaProfundo(cfs, 'PartyName') ??
    '';
  const importe = buscaProfundo(cfs, 'TotalAmount') ?? buscaProfundo(cfs, 'TaxExclusiveAmount') ?? '';
  const estado = buscaProfundo(cfs, 'ContractFolderStatusCode') ?? '';
  const finPlazo = buscaProfundo(cfs, 'EndDate') ?? '';

  return {
    titulo,
    objeto: objeto || titulo,
    organo,
    importe,
    estado,
    finPlazo,
    actualizado: textoDe(entry.updated),
    url,
    // texto sobre el que filtramos por municipio
    _busqueda: normaliza([titulo, resumen, organo, objeto].join(' ')),
  };
}

async function descargaFeed(url: string, signal: AbortSignal): Promise<any> {
  const r = await fetch(url, {
    headers: { Accept: 'application/atom+xml, application/xml, text/xml' },
    signal,
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${r.statusText} al leer ${url}`);
  const xml = await r.text();
  return parser.parse(xml);
}

const handler = createMcpHandler(
  (server) => {
    server.tool(
      'consultar_contratos_minho',
      'Consulta las últimas licitaciones y contratos públicos del Concello de Miño (u otro órgano) en la Plataforma de Contratación del Sector Público',
      {
        limite: z
          .number()
          .int()
          .min(1)
          .max(25)
          .default(5)
          .describe('Número máximo de licitaciones a devolver'),
        filtro: z
          .string()
          .default('Miño')
          .describe('Texto por el que filtrar el órgano de contratación (por defecto "Miño")'),
      },
      async ({ limite, filtro }) => {
        const objetivo = normaliza(filtro);
        const controlador = new AbortController();
        const t0 = Date.now();
        const encontradas: ReturnType<typeof extraeLicitacion>[] = [];
        let paginasLeidas = 0;
        let siguiente: string | undefined = FEED_BASE;

        try {
          while (siguiente && paginasLeidas < MAX_PAGINAS) {
            if (Date.now() - t0 > PRESUPUESTO_MS) break;

            const feed: any = await descargaFeed(siguiente, controlador.signal);
            paginasLeidas++;

            const entries = feed?.feed?.entry
              ? Array.isArray(feed.feed.entry)
                ? feed.feed.entry
                : [feed.feed.entry]
              : [];

            for (const e of entries) {
              const lic = extraeLicitacion(e);
              if (lic._busqueda.includes(objetivo)) {
                encontradas.push(lic);
                if (encontradas.length >= limite) break;
              }
            }
            if (encontradas.length >= limite) break;

            // Enlace al siguiente fichero encadenado.
            const links = feed?.feed?.link
              ? Array.isArray(feed.feed.link)
                ? feed.feed.link
                : [feed.feed.link]
              : [];
            const next = links.find((l: any) => l['@_rel'] === 'next');
            siguiente = next?.['@_href'];
          }
        } catch (err: any) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Error consultando la Plataforma de Contratación: ${err?.message ?? err}`,
              },
            ],
          };
        }

        if (encontradas.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text:
                  `No se han encontrado licitaciones de "${filtro}" en las ${paginasLeidas * 500} ` +
                  `licitaciones más recientes de PLACSP (revisadas ${paginasLeidas} página(s)). ` +
                  `Los municipios pequeños aparecen con poca frecuencia; puedes reintentar más tarde ` +
                  `o ampliar MAX_PAGINAS.`,
              },
            ],
          };
        }

        const lineas = encontradas
          .map((l, i) => {
            const imp = l.importe ? `${l.importe} €` : 's/d';
            return (
              `${i + 1}. ${l.objeto}\n` +
              `   Órgano: ${l.organo || 's/d'}\n` +
              `   Importe: ${imp} · Estado: ${l.estado || 's/d'} · Fin plazo: ${l.finPlazo || 's/d'}\n` +
              `   Actualizado: ${l.actualizado || 's/d'}\n` +
              `   ${l.url}`
            );
          })
          .join('\n\n');

        return {
          content: [
            {
              type: 'text',
              text:
                `Se han encontrado ${encontradas.length} licitación(es) para "${filtro}" ` +
                `(revisadas ${paginasLeidas} página(s) del feed):\n\n${lineas}`,
            },
          ],
        };
      }
    );
  },
  {},
  { basePath: '/api' } // el segmento [transport] cuelga de /api -> endpoint /api/mcp
);

export { handler as GET, handler as POST, handler as DELETE };