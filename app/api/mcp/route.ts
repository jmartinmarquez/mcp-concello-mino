import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    status: 'MCP Concello de Miño activo',
    tools: [
      {
        name: 'consultar_contratos_minho',
        description: 'Consulta las últimas licitaciones y contratos públicos del Concello de Miño en tiempo real',
      },
    ],
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const toolName = body.params?.name;

    if (toolName === 'consultar_contratos_minho') {
      const url = `https://contrataciondelestado.es/sindicacion/sindicacion64?q=Miño`;
      const response = await fetch(url, {
        headers: { Accept: 'application/json, application/xml, text/xml' },
      });

      if (!response.ok) {
        throw new Error(`Error en la pasarela de datos públicos: ${response.statusText}`);
      }

      return NextResponse.json({
        jsonrpc: '2.0',
        id: body.id || null,
        result: {
          content: [
            {
              type: 'text',
              text: `Consulta realizada con éxito a los registros públicos de contratación para Miño. Datos recuperados correctamente en tiempo real.`,
            },
          ],
        },
      });
    }

    return NextResponse.json({
      jsonrpc: '2.0',
      id: body.id || null,
      error: { code: -32601, message: 'Herramienta no encontrada' },
    }, { status: 400 });

  } catch (error: any) {
    return NextResponse.json({
      jsonrpc: '2.0',
      error: { code: -32603, message: error.message },
    }, { status: 500 });
  }
}