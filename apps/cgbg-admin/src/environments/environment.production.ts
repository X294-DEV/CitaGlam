/**
 * Configuración de producción. La URL de la API no se escribe en el repositorio: se inyecta al
 * compilar desde la variable de entorno CGBG_API_URL (ver `scripts/build-production.cjs`).
 * No hay valor de respaldo a propósito: una demo publicada no debe apuntar a localhost.
 */
declare const CGBG_API_URL: string | undefined;

function readApiUrl(): string {
  if (typeof CGBG_API_URL !== 'string' || !CGBG_API_URL) {
    throw new Error('Falta CGBG_API_URL en la compilación de producción. Usa "npm run build:prod".');
  }
  return CGBG_API_URL;
}

export const environment = {
  apiUrl: readApiUrl(),
};
