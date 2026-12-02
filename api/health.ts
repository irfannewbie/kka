import type { IncomingMessage, ServerResponse } from 'node:http';

export default async function handler(
  _request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  try {
    const { default: loginHandler } = await import('./students/login');
    let loginBody = '';
    const simulatedResponse = {
      statusCode: 200,
      setHeader(_name: string, _value: string) {},
      end(payload: string) {
        loginBody = payload;
      },
    };
    loginHandler(
      { method: 'GET', headers: {}, socket: {} },
      simulatedResponse
    );
    response.statusCode = 200;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.end(
      JSON.stringify({
        success: true,
        loginStatus: simulatedResponse.statusCode,
        loginBody,
      })
    );
  } catch (error) {
    const diagnostic =
      error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown error';
    console.error('Student login probe failed:', error);
    response.statusCode = 500;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.end(JSON.stringify({ success: false, diagnostic: diagnostic.slice(0, 300) }));
  }
}
