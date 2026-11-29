import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import Swal from 'sweetalert2';
import { ProtectedFileService } from './protected-file.service';
import { NotificationService } from './notification.service';

const API = 'http://localhost:3001';
const PNG = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });
const PDF = new Blob(['%PDF-1.4'], { type: 'application/pdf' });

describe('ProtectedFileService: ver comprobantes sin ventanas emergentes', () => {
  let service: ProtectedFileService;
  let http: HttpTestingController;
  let notify: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  let fire: ReturnType<typeof vi.spyOn>;
  let close: ReturnType<typeof vi.spyOn>;
  let windowOpen: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    notify = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotificationService, useValue: notify },
      ],
    });
    service = TestBed.inject(ProtectedFileService);
    http = TestBed.inject(HttpTestingController);
    fire = vi.spyOn(Swal, 'fire').mockResolvedValue({ isConfirmed: false } as never);
    close = vi.spyOn(Swal, 'close').mockImplementation(() => undefined);
    vi.spyOn(Swal, 'showLoading').mockImplementation(() => undefined);
    windowOpen = vi.spyOn(window, 'open');
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prueba');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  type DialogOptions = { html?: HTMLElement; title: string };
  const dialogs = (): DialogOptions[] => (fire.mock.calls as unknown as Array<[DialogOptions]>).map((call) => call[0]);

  /** El diálogo con `html` (el primero es el de "Cargando…"). */
  function viewerOptions(): { html: HTMLElement; title: string } {
    const options = dialogs().find((dialog) => dialog.html);
    expect(options).toBeTruthy();
    return options as { html: HTMLElement; title: string };
  }

  it('una imagen se muestra en un diálogo con <img>, sin abrir ventanas', () => {
    service.openAppointmentReceipt('cita 1');
    const req = http.expectOne(`${API}/receipts/cita%201/file`);
    expect(req.request.responseType).toBe('blob');
    req.flush(PNG);

    const options = viewerOptions();
    expect(options.html.tagName).toBe('IMG');
    expect((options.html as HTMLImageElement).src).toBe('blob:prueba');
    expect(windowOpen).not.toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('un PDF se muestra en un <iframe>', () => {
    service.openAppointmentReceipt('cita-2');
    http.expectOne(`${API}/receipts/cita-2/file`).flush(PDF);

    expect(viewerOptions().html.tagName).toBe('IFRAME');
    expect(windowOpen).not.toHaveBeenCalled();
  });

  it('un archivo antiguo (octet-stream) se descarga y no se muestra', () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    service.openAppointmentReceipt('cita-3');
    http.expectOne(`${API}/receipts/cita-3/file`).flush(new Blob(['x'], { type: 'application/octet-stream' }));

    expect(close).toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(1);
    expect(notify.success).toHaveBeenCalledTimes(1);
    expect(dialogs().some((dialog) => dialog.html)).toBe(false);
    expect(windowOpen).not.toHaveBeenCalled();
  });

  it('un tipo no compatible (HTML) se rechaza sin mostrarlo', () => {
    service.openAppointmentReceipt('cita-4');
    http.expectOne(`${API}/receipts/cita-4/file`).flush(new Blob(['<script>alert(1)</script>'], { type: 'text/html' }));

    expect(close).toHaveBeenCalled();
    expect(notify.error).toHaveBeenCalledWith('Archivo no compatible', expect.any(String));
    expect(dialogs().some((dialog) => dialog.html)).toBe(false);
  });

  it('un 404 cierra el diálogo de carga y muestra su mensaje', () => {
    service.openAppointmentReceipt('cita-5');
    http.expectOne(`${API}/receipts/cita-5/file`).flush(new Blob(['no']), { status: 404, statusText: 'Not Found' });

    expect(close).toHaveBeenCalled();
    expect(notify.error).toHaveBeenCalledWith('No se pudo abrir el comprobante', 'El comprobante no existe o ya no está disponible.');
  });

  it('un 401 cierra el diálogo y no duplica el aviso (ya lo da el interceptor)', () => {
    service.openAppointmentReceipt('cita-6');
    http.expectOne(`${API}/receipts/cita-6/file`).flush(new Blob(['no']), { status: 401, statusText: 'Unauthorized' });

    expect(close).toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('proofFilePath sigue rechazando "." y ".." y codifica el nombre', () => {
    expect(service.proofFilePath('..')).toBeNull();
    expect(service.proofFilePath('carpeta/archivo con espacio.png')).toBe('/admin/global/proof-files/archivo%20con%20espacio.png');
  });
});
