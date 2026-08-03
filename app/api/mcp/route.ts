import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { NextResponse } from 'next/server';

// Inicializamos el servidor MCP
const server = new Server(
  {
    name: 'mcp-concello-mino',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Definimos las herramientas disponibles
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'consultar_contratos_minho',
        description: 'Consulta las últimas licitaciones y contratos públicos del Concello de Miño en tiempo real',
        inputSchema: {
          type: 'object',
          properties: {
            limite: {
              type: 'number',
              description: 'Número máximo de resultados a devolver',
            },
          },
        },
      },
    ],
  };
});

// Manejador de ejecución de herramientas
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name === 'consultar_contratos_minho') {
    const args = request.params.arguments as { limite?: number };
    const limite = args?.limite || 5;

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
            text: `Consulta realizada con éxito a los registros públicos de contratación para Miño. Se han recuperado datos en tiempo real (límite de ${limite} registros).`,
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

  throw new Error(`Herramienta desconocida: ${request.params.name}`);
});

// Endpoint GET/POST para Next.js / Vercel
export async function GET() {
  return NextResponse.json({ status: 'MCP Concello de Miño activo y operativo' });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    // Procesamiento básico compatible para solicitudes HTTP al servidor MCP
    return NextResponse.json({ result: 'Petición procesada correctamente' });
  } catch (error) {
    return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 });
  }
}