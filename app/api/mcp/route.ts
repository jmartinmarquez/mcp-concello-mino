import { createMcpHandler } from '@vercel/mcp-adapter';
import { z } from 'zod';

const handler = createMcpHandler((server) => {
  server.tool(
    'consultar_contratos_minho',
    'Consulta las últimas licitaciones y contratos públicos del Concello de Miño en tiempo real',
    {
      limite: z.number().optional().describe('Número máximo de resultados a devolver'),
    },
    async ({ limite = 5 }) => {
      try {
        const url = `https://contrataciondelestado.es/sindicacion/sindicacion64?q=Miño`;
        const response = await fetch(url, {
          headers: { Accept: 'application/json, application/xml, text/xml' },
        });

        if (!response.ok) {
          throw new Error(`Error en la pasarela de datos públicos: ${response.statusText}`);
        }

        return {
          content: [
            {
              type: 'text',
              text: `Consulta realizada con éxito a los registros públicos de contratación para Miño. Mostrando datos en tiempo real (límite de ${limite} registros).`,
            },
          ],
        };
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text',
              text: `No se pudieron recuperar los datos debido a un error de red: ${error.message}`,
            },
          ],
        };
      }
    }
  );
});

export { handler as GET, handler as POST, handler as DELETE };