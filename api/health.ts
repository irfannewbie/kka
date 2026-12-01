import { findStudentForLogin } from '../server/studentLogin';

export default {
  fetch(): Response {
    if (typeof findStudentForLogin !== 'function') {
      return Response.json({ success: false }, { status: 500 });
    }
    return Response.json({ success: true });
  },
};
