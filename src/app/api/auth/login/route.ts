import { api, readJson } from "@/core/http";
import { assertWithinLimit, clearHits, clientIp, recordHit } from "@/core/rate-limit";
import { AppError } from "@/core/errors";
import { loginSchema } from "@/schemas/user";
import { login } from "@/services/auth.service";

export const dynamic = "force-dynamic";

const WINDOW_MS = 15 * 60 * 1000;

export const POST = api(
  async (request) => {
    const input = await readJson(request, loginSchema);
    // Frena la adivinación de contraseñas: por correo + origen y por correo.
    const byOrigin = `login:${input.email}:${clientIp(request)}`;
    const byEmail = `login:${input.email}`;
    assertWithinLimit(byOrigin, 8);
    assertWithinLimit(byEmail, 40);

    try {
      const session = await login(input);
      clearHits(byOrigin);
      return session;
    } catch (error) {
      if (error instanceof AppError && error.status === 401) {
        recordHit(byOrigin, WINDOW_MS);
        recordHit(byEmail, WINDOW_MS);
      }
      throw error;
    }
  },
  { public: true },
);
