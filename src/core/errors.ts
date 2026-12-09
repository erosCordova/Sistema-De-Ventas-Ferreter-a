export class AppError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = "error", details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, message, "solicitud_invalida", details);

export const unauthorized = (message = "Sesión no válida o expirada") =>
  new AppError(401, message, "no_autenticado");

export const forbidden = (message = "No tienes permisos para esta operación") =>
  new AppError(403, message, "sin_permisos");

export const notFound = (message = "Recurso no encontrado") =>
  new AppError(404, message, "no_encontrado");

export const conflict = (message: string, details?: unknown) =>
  new AppError(409, message, "conflicto", details);
