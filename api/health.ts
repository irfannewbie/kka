export default {
  async fetch(): Promise<Response> {
    try {
      const { default: studentLogin } = await import('./students/login');
      const loginResponse = await studentLogin.fetch(
        new Request('https://localhost/api/students/login', { method: 'GET' })
      );
      return Response.json({
        success: true,
        loginHandlerStatus: loginResponse.status,
      });
    } catch (error) {
      const diagnostic =
        error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown error';
      console.error('Student login health check failed:', error);
      return Response.json(
        { success: false, diagnostic: diagnostic.slice(0, 300) },
        { status: 500 }
      );
    }
  },
};
