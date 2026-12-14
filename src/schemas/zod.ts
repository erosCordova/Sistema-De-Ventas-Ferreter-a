/**
 * Zod para los esquemas que también usa el navegador. Sin `jitless`, zod prueba
 * si puede generar código con Function(), algo que la política de la página prohíbe.
 */
import { z } from "zod";

z.config({ jitless: true });

export { z };
