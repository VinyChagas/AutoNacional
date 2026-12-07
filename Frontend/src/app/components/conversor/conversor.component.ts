import { Component, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ConversorService,
  ConversorPastaResultado,
} from '../../services/conversor.service';
import { ToastService } from '../../services/toast.service';

type FileSystemDirectoryHandleLike = {
  name: string;
  entries: () => AsyncIterableIterator<[string, unknown]>;
  getFileHandle: (
    name: string,
    opts?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: BufferSource | Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
  getDirectoryHandle: (
    name: string,
    opts?: { create?: boolean }
  ) => Promise<FileSystemDirectoryHandleLike>;
  kind?: string;
};

type FileSystemFileHandleLike = {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
};

@Component({
  selector: 'app-conversor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './conversor.component.html',
  styleUrls: ['./conversor.component.scss'],
})
export class ConversorComponent {
  pasta = '';
  convertendo = false;
  progresso = '';
  resultado: ConversorPastaResultado | null = null;
  errosLocais: Array<{ xml: string; erro: string }> = [];
  modo: 'caminho' | 'seletor' = 'caminho';

  readonly suportaSeletorNativo =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown })
      .showDirectoryPicker === 'function';

  constructor(
    private conversor: ConversorService,
    private toast: ToastService,
    private cdr: ChangeDetectorRef
  ) {}

  converterPorCaminho(): void {
    const pasta = this.pasta.trim();
    if (!pasta) {
      this.toast.error('Informe o caminho absoluto da pasta no Mac');
      return;
    }
    this.convertendo = true;
    this.resultado = null;
    this.errosLocais = [];
    this.progresso = 'Analisando XMLs e gerando PDFs…';
    this.cdr.markForCheck();

    this.conversor.converterPasta(pasta).subscribe({
      next: (r) => {
        this.resultado = r;
        this.convertendo = false;
        this.progresso = '';
        this.toast.success(
          `${r.pdfs_gerados} PDF(s) gerado(s) a partir de ${r.total_xml} XML(s)`
        );
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.convertendo = false;
        this.progresso = '';
        this.toast.error((err as Error)?.message || 'Falha na conversão');
        this.cdr.markForCheck();
      },
    });
  }

  async converterComSeletorNativo(): Promise<void> {
    const w = window as unknown as {
      showDirectoryPicker: (opts?: {
        mode?: string;
      }) => Promise<FileSystemDirectoryHandleLike>;
    };
    if (typeof w.showDirectoryPicker !== 'function') {
      this.toast.error(
        'Seu navegador não permite selecionar pasta com gravação. Use o caminho absoluto.'
      );
      this.modo = 'caminho';
      return;
    }

    let root: FileSystemDirectoryHandleLike;
    try {
      root = await w.showDirectoryPicker({ mode: 'readwrite' });
    } catch {
      return;
    }

    this.convertendo = true;
    this.resultado = null;
    this.errosLocais = [];
    this.progresso = 'Localizando XMLs…';
    this.cdr.markForCheck();

    try {
      const xmls = await this.listarXmls(root, '');
      if (xmls.length === 0) {
        this.toast.error('Nenhum arquivo .xml encontrado na pasta');
        this.convertendo = false;
        this.progresso = '';
        this.cdr.markForCheck();
        return;
      }

      let ok = 0;
      const erros: Array<{ xml: string; erro: string }> = [];
      const pdfs: string[] = [];

      for (let i = 0; i < xmls.length; i++) {
        const item = xmls[i];
        this.progresso = `Convertendo ${i + 1}/${xmls.length}: ${item.relativo}`;
        this.cdr.markForCheck();
        try {
          const file = await item.handle.getFile();
          const blob = await new Promise<Blob>((resolve, reject) => {
            this.conversor.converterArquivo(file).subscribe({
              next: resolve,
              error: reject,
            });
          });
          const pdfName = item.handle.name.replace(/\.xml$/i, '.pdf');
          const pdfHandle = await item.dir.getFileHandle(pdfName, {
            create: true,
          });
          const writable = await pdfHandle.createWritable();
          await writable.write(await blob.arrayBuffer());
          await writable.close();
          ok += 1;
          pdfs.push(
            item.relativo.replace(/\.xml$/i, '.pdf') || pdfName
          );
        } catch (e) {
          erros.push({
            xml: item.relativo || item.handle.name,
            erro: (e as Error)?.message || String(e),
          });
        }
      }

      this.resultado = {
        pasta: root.name,
        total_xml: xmls.length,
        pdfs_gerados: ok,
        falhas: erros.length,
        arquivos_pdf: pdfs,
        erros: erros.slice(0, 50),
      };
      this.errosLocais = erros;
      this.toast.success(
        `${ok} PDF(s) gerado(s) a partir de ${xmls.length} XML(s)`
      );
    } catch (e) {
      this.toast.error((e as Error)?.message || 'Falha ao processar pasta');
    } finally {
      this.convertendo = false;
      this.progresso = '';
      this.cdr.markForCheck();
    }
  }

  private async listarXmls(
    dir: FileSystemDirectoryHandleLike,
    prefixo: string
  ): Promise<
    Array<{
      relativo: string;
      handle: FileSystemFileHandleLike;
      dir: FileSystemDirectoryHandleLike;
    }>
  > {
    const out: Array<{
      relativo: string;
      handle: FileSystemFileHandleLike;
      dir: FileSystemDirectoryHandleLike;
    }> = [];
    for await (const [name, handle] of dir.entries()) {
      const h = handle as { kind: string };
      const relativo = prefixo ? `${prefixo}/${name}` : name;
      if (h.kind === 'file' && name.toLowerCase().endsWith('.xml')) {
        out.push({
          relativo,
          handle: handle as FileSystemFileHandleLike,
          dir,
        });
      } else if (h.kind === 'directory') {
        const sub = await dir.getDirectoryHandle(name);
        const nested = await this.listarXmls(sub, relativo);
        out.push(...nested);
      }
    }
    return out;
  }
}
