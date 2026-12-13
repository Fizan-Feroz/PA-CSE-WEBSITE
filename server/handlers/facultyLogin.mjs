import { signFacultySessionToken, verifyFacultyPassword } from '../lib/auth.mjs';
import { jsonResponse, errorResponse, parseJsonBody } from './http.mjs';

export function createFacultyLoginHandler({ findUser } = {}) {
  return async function handleFacultyLogin(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }

    try {
      const body = await parseJsonBody(request, 16 * 1024);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!email || !password) {
        return errorResponse(400, 'Email and password are required.');
      }

      const user = await findUser({ email });
      if (!user || (user.role !== 'faculty' && user.role !== 'hod')) {
        return errorResponse(401, 'Invalid email or password.');
      }

      if (!verifyFacultyPassword(user, password)) {
        return errorResponse(401, 'Invalid email or password.');
      }

      const token = signFacultySessionToken({
        email: user.email.trim().toLowerCase(),
        name: user.name || user.email,
        role: user.role
      });

      return jsonResponse({
        token,
        user: {
          email: user.email.trim().toLowerCase(),
          name: user.name || user.email,
          role: user.role
        }
      });
    } catch (err) {
      const status = Number.isInteger(err?.status) ? err.status : 500;
      return errorResponse(status, err?.message || 'Login failed.');
    }
  };
}
