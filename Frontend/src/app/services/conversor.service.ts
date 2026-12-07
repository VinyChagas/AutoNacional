import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, catchError, throwError } from 'rxjs';
import { environment } from '../../environments/environment';

export interface ConversorPastaResultado {
  pasta: string;
  total_xml: number;
  pdfs_gerados: number;
  falhas: number;
  arquivos_pdf: string[];
  erros: Array<{ xml: string; erro: string }>;
}

interface ApiSuccess<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}

@Injectable({ providedIn: 'root' })
export class ConversorService {
  private baseUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  /**
   * Converte todos os XMLs sob a pasta (caminho absoluto no Mac do Backend).
   * Cada PDF é gravado ao lado do XML correspondente.
   */
  converterPasta(pasta: string): Observable<ConversorPastaResultado> {
    return this.http
      .post<ApiSuccess<ConversorPastaResultado>>(`${this.baseUrl}/conversor/pasta`, {
        pasta,
      })
      .pipe(
        map((r) => {
          if (!r?.data) throw new Error(r?.error || r?.message || 'Resposta vazia');
          return r.data;
        }),
        catchError((err) =>
          throwError(
            () =>
              new Error(
                err?.error?.detail ||
                  err?.error?.error ||
                  err?.error?.message ||
                  err?.message ||
                  'Erro ao converter pasta'
              )
          )
        )
      );
  }

  /** Converte um XML e devolve o PDF como Blob. */
  converterArquivo(file: File): Observable<Blob> {
    const form = new FormData();
    form.append('arquivo', file, file.name);
    return this.http
      .post(`${this.baseUrl}/conversor/arquivo`, form, {
        responseType: 'blob',
      })
      .pipe(
        catchError((err) =>
          throwError(
            () =>
              new Error(
                err?.error?.error ||
                  err?.message ||
                  'Erro ao converter arquivo'
              )
          )
        )
      );
  }
}
