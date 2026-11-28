import { HttpInterceptorFn, HttpRequest, HttpHandlerFn, HttpEvent, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, throwError, switchMap } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';

export const authInterceptor: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn): Observable<HttpEvent<unknown>> => {
  // Bypassear peticiones de autenticación para evitar bucles infinitos (DI Cycle)
  // Especialmente crítico durante el bootstrap de la aplicación
  if (req.url.includes('/auth/')) {
    return next(req);
  }

  const authService = inject(AuthService);
  const router = inject(Router);
  const notificationService = inject(NotificationService);

  // Si la app aún no es estable, evitamos lógica compleja que podría disparar el inyector
  // Esto es un segundo nivel de seguridad para el arranque inicial
  if (!authService.isAppStable()) {
    return next(req);
  }

  const token = authService.getToken();
  let request = req;

  if (token) {
    request = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`
      }
    });
  }

  const withToken = (accessToken: string) =>
    req.clone({ setHeaders: { Authorization: `Bearer ${accessToken}` } });

  return next(request).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status !== 401 || !token) {
        return throwError(() => error);
      }

      // Otra petición ya renovó el token mientras esta estaba en vuelo: basta reintentar con el nuevo.
      const currentToken = authService.getToken();
      if (currentToken && currentToken !== token) {
        return next(withToken(currentToken));
      }

      console.warn('[AuthInterceptor] 401 Unauthorized detected. Attempting silent refresh.');

      // `refresh()` comparte la renovación en curso: N peticiones con 401 a la vez hacen UNA llamada.
      const refreshed$ = authService.refresh().pipe(
        catchError((refreshErr) => {
          // Todas las peticiones que esperaban reciben este error, pero la salida se atiende una sola vez.
          if (authService.claimSessionExpiry()) {
            console.error('[AuthInterceptor] Refresh failed. Final logout.');
            authService.logout();
            notificationService.error('Sesión Expirada', 'Tu sesión ha expirado. Por favor, inicia sesión nuevamente.');
            router.navigate(['/auth/login']);
          }
          return throwError(() => refreshErr);
        })
      );

      // El reintento va fuera del catchError de la renovación: un error de la petición reintentada
      // (por ejemplo un 500) no debe interpretarse como sesión expirada. Se reintenta una sola vez.
      return refreshed$.pipe(
        switchMap((res) => {
          console.log('[AuthInterceptor] Refresh successful, retrying original request.');
          return next(withToken(res.access_token));
        })
      );
    })
  );
};
