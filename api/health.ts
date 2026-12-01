import studentLogin from './students/login';

export default {
  async fetch(): Promise<Response> {
    const loginResponse = await studentLogin.fetch(
      new Request('https://localhost/api/students/login', { method: 'GET' })
    );
    return Response.json({
      success: true,
      loginHandlerStatus: loginResponse.status,
    });
  },
};
