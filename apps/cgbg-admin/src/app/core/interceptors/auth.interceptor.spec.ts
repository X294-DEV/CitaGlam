import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';

const API = 'http://localhost:3001';
const USER = { id: 'u1', email: 'a@b.mx', firstName: 'Ana', role: 'ADMIN', tenantId: 't1' };

describe('authInterceptor: una sola renovación de token', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let auth: AuthService;
  let notifyError: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('cgbg_token', 'viejo');
    localStorage.setItem('cgbg_refresh_token', 'refresh-1');
    localStorage.setItem('cgbg_user', JSON.stringify(USER));

    notifyError = vi.fn().mockResolvedValue({});
    navigate = vi.fn().mockResolvedValue(true);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: NotificationService, useValue: { error: notifyError } },
        { provide: Router, useValue: { navigate } },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    auth.isAppStable.set(true);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('3 peticiones simultáneas con 401 generan una sola llamada a /auth/refresh y todas se reintentan con el token nuevo', () => {
    const results: string[] = [];
    for (const name of ['a', 'b', 'c']) {
      http.get<{ ok: string }>(`${API}/${name}`).subscribe((r) => results.push(r.ok));
    }

    for (const name of ['a', 'b', 'c']) {
      const req = httpMock.expectOne(`${API}/${name}`);
      expect(req.request.headers.get('Authorization')).toBe('Bearer viejo');
      req.flush({}, { status: 401, statusText: 'Unauthorized' });
    }

    // Una sola renovación, aunque hubo tres peticiones con 401.
    const refresh = httpMock.expectOne(`${API}/auth/refresh`);
    expect(refresh.request.body).toEqual({ userId: 'u1', refreshToken: 'refresh-1' });
    refresh.flush({ access_token: 'nuevo', refresh_token: 'refresh-2', user: USER });

    for (const name of ['a', 'b', 'c']) {
      const retry = httpMock.expectOne(`${API}/${name}`);
      expect(retry.request.headers.get('Authorization')).toBe('Bearer nuevo');
      retry.flush({ ok: name });
    }

    expect(results.sort()).toEqual(['a', 'b', 'c']);
    expect(localStorage.getItem('cgbg_token')).toBe('nuevo');
    expect(localStorage.getItem('cgbg_refresh_token')).toBe('refresh-2');
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('un refresh inválido cierra la sesión una sola vez, sin bucles', () => {
    const errors: number[] = [];
    const logout = vi.spyOn(auth, 'logout');
    for (const name of ['a', 'b', 'c']) {
      http.get(`${API}/${name}`).subscribe({ error: (e) => errors.push(e.status) });
    }

    for (const name of ['a', 'b', 'c']) {
      httpMock.expectOne(`${API}/${name}`).flush({}, { status: 401, statusText: 'Unauthorized' });
    }

    httpMock.expectOne(`${API}/auth/refresh`).flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(errors).toHaveLength(3);
    expect(logout).toHaveBeenCalledTimes(1);
    expect(notifyError).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/auth/login']);
    // No hay una segunda llamada a /auth/refresh ni reintentos de las peticiones originales (httpMock.verify en afterEach).
  });

  it('un error de la petición reintentada (500) no se toma por sesión expirada', () => {
    const logout = vi.spyOn(auth, 'logout');
    let status = 0;
    http.get(`${API}/a`).subscribe({ error: (e) => (status = e.status) });

    httpMock.expectOne(`${API}/a`).flush({}, { status: 401, statusText: 'Unauthorized' });
    httpMock.expectOne(`${API}/auth/refresh`).flush({ access_token: 'nuevo', refresh_token: 'refresh-2', user: USER });
    httpMock.expectOne(`${API}/a`).flush({}, { status: 500, statusText: 'Server Error' });

    expect(status).toBe(500);
    expect(logout).not.toHaveBeenCalled();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('si otra petición ya renovó el token, la rezagada reintenta con el nuevo sin llamar a /auth/refresh', () => {
    let ok = '';
    http.get<{ ok: string }>(`${API}/a`).subscribe((r) => (ok = r.ok));
    const first = httpMock.expectOne(`${API}/a`);

    // Mientras esta petición estaba en vuelo, otra renovó el token.
    localStorage.setItem('cgbg_token', 'ya-renovado');
    first.flush({}, { status: 401, statusText: 'Unauthorized' });

    const retry = httpMock.expectOne(`${API}/a`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer ya-renovado');
    retry.flush({ ok: 'listo' });

    expect(ok).toBe('listo');
    httpMock.expectNone(`${API}/auth/refresh`);
  });

  it('una expiración posterior puede volver a renovar (la renovación en curso se libera al terminar)', () => {
    http.get(`${API}/a`).subscribe();
    httpMock.expectOne(`${API}/a`).flush({}, { status: 401, statusText: 'Unauthorized' });
    httpMock.expectOne(`${API}/auth/refresh`).flush({ access_token: 'nuevo', refresh_token: 'refresh-2', user: USER });
    httpMock.expectOne(`${API}/a`).flush({});

    http.get(`${API}/b`).subscribe();
    httpMock.expectOne(`${API}/b`).flush({}, { status: 401, statusText: 'Unauthorized' });
    const second = httpMock.expectOne(`${API}/auth/refresh`);
    expect(second.request.body.refreshToken).toBe('refresh-2');
    second.flush({ access_token: 'mas-nuevo', refresh_token: 'refresh-3', user: USER });
    httpMock.expectOne(`${API}/b`).flush({});
  });
});
