import { Injectable, signal } from '@angular/core';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class EnvironmentService {
  // Centralized configuration for Docker Readiness
  // La URL sale de src/environments (local: 3001; producción: variable CGBG_API_URL)
  private readonly _apiUrl = signal(environment.apiUrl);
  readonly pwaDebug = signal(true);

  get apiUrl() {
    return this._apiUrl();
  }

  // Helper for generating full resource URLs (e.g. for uploaded evidence)
  formatUrl(path: string): string {
    if (path.startsWith('http')) return path;
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${this.apiUrl}${cleanPath}`;
  }
}
