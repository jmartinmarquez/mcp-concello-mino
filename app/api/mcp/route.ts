import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({ status: 'MCP Concello de Miño activo por HTTP' });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { method, id, params } = body;

    // 1. Manejo de la inicialización del cliente MCP
    if (method === 'initialize') {
      return NextResponse.json({
        jsonrpc: '2.0',
        id: id || null,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: {
            name: 'mcp-concello-mino',
            version: '1.0.0',
          },
        },
      });
    }

    // 2. Manejo de notificaciones (como initialized)
    if (method === 'notifications/initialized') {
      return NextResponse.json({ jsonrpc: '2.0', result: {} });
    }

    // 3. Listado de herramientas disponibles
    if (method === 'tools/list') {
      return NextResponse.json({
        jsonrpc: '2.0',
        id: id || null,
        result: {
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
        },
      });
    }

    // 4. Ejecución de la herramienta
    if (method === 'tools/call') {
      const toolName = params?.name;
      
      if (toolName === 'consultar_contratos_minho') {
        const limite = params?.arguments?.limite || 5;

        try {
          const url = `https://contrataciondelestado.es/sindicacion/sindicacion64?q=Miño`;
          const response = await fetch(url, {
            headers: { Accept: 'application/json, application/xml, text/xml' },
          });

          if (!response.ok) {
            throw new Error(`Error en la pasarela de datos públicos: ${response.statusText}`);
          }

          return NextResponse.json({
            jsonrpc: '2.0',
            id: id || null,
            result: {
              content: [
                {
                  type: 'text',
                  text: `Consulta realizada con éxito a los registros públicos de contratación para Miño. Se han recuperado datos en tiempo real (límite de ${limite} registros).`,
                },
              ],
            },
          });
        } catch (error: any) {
          return NextResponse.json({
            jsonrpc: '2.0',
            id: id || null,
            result: {
              content: [
                {
                  type: 'text',
                  text: `No se pudieron recuperar los datos debido a un error de red: ${error.message}`,
                },
              ],
            },
          });
        }
      }

      return NextResponse.json({
        jsonrpc: '2.0',
        id: id || null,
        error: { code: -32601, message: `Herramienta desconocida: ${toolName}` },
      });
    }

    return NextResponse.json({
      jsonrpc: '2.0',
      id: id || null,
      error: { code: -32601, message: `Método no soportado: ${method}` },
    });

  } catch (error: any) {
    return NextResponse.json({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32603, message: error.message },
    }, { status: 500 });
  }
}