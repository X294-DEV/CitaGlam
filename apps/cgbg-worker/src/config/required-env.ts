/** Obtiene una variable obligatoria sin usar valores de respaldo. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new Error(`Falta la variable de entorno obligatoria ${name}.`);
  }
  return value;
}
