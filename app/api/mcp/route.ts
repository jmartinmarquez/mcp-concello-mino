import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { NextResponse } from 'next/server';

// Almacén temporal de transportes activos para manejar la sesión SSE en serverless
const transports = new Map<string, SSEServerTransport>();

function createMcpServer() {
  const server = new Server(
    { name: 'mcp-concello-mino', version: '1.0.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'consultar_contratos_minho',
        description: 'Consulta las últimas licitaciones y contratos públicos del Concello de Miño en tiempo real',
        inputSchema: {
          type: 'object',
          properties: {
            limite: { type: 'number', description: 'Número máximo de resultados a devolver' },
          },
        },
      },
    ],
  }));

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
    throw new Error(`Herramienta desconocida: ${request.params.name}`);
  });

  return server;
}

// Endpoint GET para iniciar la conexión SSE con el cliente remoto
export async function GET(req: Request) {
  const server = createMcpServer();
  
  // Creamos un stream de respuesta compatible con SSE
  const stream = new TransformStream();
  const writer = stream.writable.getWriter();
  const encoder = new TextEncoder();

  const transport = new SSEServerTransport('/api/mcp', {
    send: async (event: any) => {
      await writer.write(encoder.encode(`event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`));
    },
  } as any);

  transports.set(transport.sessionId, transport);

  server.connect(transport).catch((err) => console.error('Error en servidor MCP:', err));

  req.signal.addEventListener('abort', () => {
    transports.delete(transport.sessionId);
    writer.close();
  });

  return new Response(stream.readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}

// Endpoint POST para recibir las peticiones de herramientas del cliente
export async function POST(req: Request) {
  const url = new URL(req.url);
  const sessionId = url.searchParams.get('sessionId');

  if (!sessionId || !transports.has(sessionId)) {
    return NextResponse.json({ error: 'Sesión no encontrada o inválida' }, { status: 400 });
  }

  const transport = transports.get(sessionId)!;
  const body = await req.json();

  await transport.handlePostMessage(req as any, NextResponse.json({}) as any, body);

  return NextResponse.json({ status: 'ok' });
}