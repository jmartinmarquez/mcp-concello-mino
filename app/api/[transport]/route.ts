// app/api/[transport]/route.ts
//
// Servidor MCP del Concello de Miño reescrito sobre mcp-handler.
// (NO uses @vercel/mcp-adapter: su versión "latest" en npm, la 0.3.2, es un
//  paquete vacío sin código; se renombró a mcp-handler.)
// El adaptador se encarga del sobre JSON-RPC, del ciclo de vida
// (initialize / notifications/initialized / ...) y del transporte
// Streamable HTTP. Tú solo defines tools.
//
// Ubicación: mueve este archivo a app/api/[transport]/route.ts y borra
// el antiguo app/api/mcp/route.ts. Con basePath '/api', el endpoint
// final sigue siendo https://mcp-concello-mino.vercel.app/api/mcp,
// así no tienes que tocar la config de Claude Desktop.

import { createMcpHandler } from 'mcp-handler';
import { z } from 'zod';

const handler = createMcpHandler(
  (server) => {
    server.tool(
      'consultar_contratos_minho',
      'Consulta las últimas licitaciones y contratos públicos del Concello de Miño en tiempo real',
      {
        // El adaptador valida y castea los argumentos con este esquema Zod.
        limite: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(5)
          .describe('Número máximo de resultados a devolver'),
      },
      async ({ limite }) => {
        const url =
          'https://contrataciondelestado.es/sindicacion/sindicacion64?q=Miño';

        const response = await fetch(url, {
          headers: { Accept: 'application/atom+xml, application/xml, text/xml' },
        });

        if (!response.ok) {
          // Error "de negocio": se lo contamos al modelo con isError,
          // NO lanzamos ni devolvemos un error de protocolo.
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `No se pudo consultar la pasarela de contratación pública (HTTP ${response.status} ${response.statusText}).`,
              },
            ],
          };
        }

        const cuerpo = await response.text();

        // TODO: la respuesta es un feed ATOM/XML, no JSON. Aquí devolvemos
        // el crudo recortado para que al menos sean datos REALES (tu versión
        // anterior devolvía un mensaje de éxito inventado sin mirar nada).
        // Para producción, parséalo con p.ej. fast-xml-parser y extrae de
        // cada <entry>: título, órgano de contratación, importe y fecha;
        // aplica luego el 'limite' sobre las entradas ya parseadas.
        const extracto = cuerpo.slice(0, 4000);

        return {
          content: [
            {
              type: 'text',
              text:
                `Datos en tiempo real de contratación pública para "Miño" ` +
                `(límite solicitado: ${limite}). Extracto de la respuesta:\n\n${extracto}`,
            },
          ],
        };
      }
    );
  },
  {
    // Opciones del servidor (nombre, versión, capabilities...). Vacío = por defecto.
  },
  {
    // El segmento [transport] cuelga de /api, así que el endpoint es /api/mcp.
    basePath: '/api',
  }
);

export { handler as GET, handler as POST, handler as DELETE };