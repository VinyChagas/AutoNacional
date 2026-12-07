/**
 * Orquestra o conversor DANFSe (Python) embutido em tools/danfse-converter.
 * Gera PDF ao lado de cada XML na pasta informada (mesmo nome).
 */
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { getLogger } from '../infrastructure/logger';

const logger = getLogger('conversor-danfse');

export interface ConversorPastaResultado {
  pasta: string;
  total_xml: number;
  pdfs_gerados: number;
  falhas: number;
  arquivos_pdf: string[];
  erros: Array<{ xml: string; erro: string }>;
}

function resolverDirFerramenta(): string {
  const candidatos = [
    path.resolve(__dirname, '../../tools/danfse-converter'),
    path.resolve(process.cwd(), 'tools/danfse-converter'),
    path.resolve(process.cwd(), 'Backend/tools/danfse-converter'),
  ];
  for (const c of candidatos) {
    if (fs.existsSync(path.join(c, 'converter_nfse_pdf.py'))) return c;
  }
  throw new Error(
    'Ferramenta danfse-converter não encontrada (converter_nfse_pdf.py).'
  );
}

function pythonBin(): string {
  return process.env.AUTONACIONAL_PYTHON || process.env.PYTHON || 'python3';
}

function runPython(
  args: string[],
  opts: { cwd: string; timeoutMs?: number } = { cwd: '' }
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  const bin = pythonBin();
  const timeoutMs = opts.timeoutMs ?? 30 * 60 * 1000;
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: opts.cwd,
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Timeout ao converter DANFSe (${timeoutMs}ms)`));
    }, timeoutMs);
    child.stdout.on('data', (b) => {
      stdout += String(b);
    });
    child.stderr.on('data', (b) => {
      stderr += String(b);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code });
    });
  });
}

/** Converte todos os XMLs sob `pasta` (recursivo). PDFs ao lado de cada XML. */
export async function converterPasta(
  pasta: string
): Promise<ConversorPastaResultado> {
  const abs = path.resolve(pasta);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
    throw new Error(`Pasta inválida ou inacessível: ${pasta}`);
  }
  const toolDir = resolverDirFerramenta();
  const script = path.join(toolDir, 'converter_nfse_pdf.py');
  logger.info({ pasta: abs }, 'Iniciando conversão DANFSe por pasta');

  const { stdout, stderr, code } = await runPython(
    [script, '--json', abs],
    { cwd: toolDir }
  );
  if (code !== 0) {
    throw new Error(
      `Conversor Python falhou (code=${code}): ${stderr || stdout || 'sem saída'}`
    );
  }
  const linha = stdout
    .trim()
    .split('\n')
    .filter(Boolean)
    .pop();
  if (!linha) {
    throw new Error(`Conversor não retornou JSON. stderr=${stderr.slice(0, 500)}`);
  }
  try {
    return JSON.parse(linha) as ConversorPastaResultado;
  } catch {
    throw new Error(`JSON inválido do conversor: ${linha.slice(0, 300)}`);
  }
}

/** Converte um único XML (buffer) e devolve o PDF em Buffer. */
export async function converterXmlBuffer(
  xmlBuffer: Buffer,
  nomeOriginal = 'nota.xml'
): Promise<Buffer> {
  const toolDir = resolverDirFerramenta();
  const script = path.join(toolDir, 'converter_nfse_pdf.py');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'an-danfse-'));
  try {
    const base = path.basename(nomeOriginal).replace(/[^\w.\-() ]+/g, '_') || 'nota.xml';
    const xmlName = base.toLowerCase().endsWith('.xml') ? base : `${base}.xml`;
    const xmlPath = path.join(tmp, xmlName);
    const pdfPath = path.join(tmp, xmlName.replace(/\.xml$/i, '.pdf'));
    fs.writeFileSync(xmlPath, xmlBuffer);
    const { stdout, stderr, code } = await runPython(
      [script, '--one', xmlPath, '--out', pdfPath, '--json'],
      { cwd: toolDir, timeoutMs: 120_000 }
    );
    if (code !== 0 || !fs.existsSync(pdfPath)) {
      throw new Error(
        `Falha ao converter ${nomeOriginal}: ${stderr || stdout || 'PDF não gerado'}`
      );
    }
    return fs.readFileSync(pdfPath);
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}
