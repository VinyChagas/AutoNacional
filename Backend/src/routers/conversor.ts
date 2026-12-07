/**
 * Rotas do Conversor XML → DANFSe PDF.
 */
import { Router, Request, Response } from 'express';
import multer from 'multer';
import { asyncHandler } from '../middleware/error-handler';
import { jsonError, jsonSuccess } from '../middleware/response';
import {
  converterPasta,
  converterXmlBuffer,
} from '../services/conversor-danfse.service';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
});

const router = Router();

/**
 * POST /api/conversor/pasta
 * Body: { pasta: string } — caminho absoluto no Mac onde o Backend roda.
 * Percorre a pasta, gera PDF ao lado de cada XML e retorna o resumo.
 */
router.post(
  '/pasta',
  asyncHandler(async (req: Request, res: Response) => {
    const pasta =
      typeof req.body?.pasta === 'string' ? req.body.pasta.trim() : '';
    if (!pasta) {
      jsonError(res, 'Informe o caminho da pasta em "pasta"', 400);
      return;
    }
    try {
      const resultado = await converterPasta(pasta);
      jsonSuccess(res, resultado);
    } catch (e) {
      jsonError(res, (e as Error).message, 400);
    }
  })
);

/**
 * POST /api/conversor/arquivo
 * multipart field "arquivo" (.xml) — retorna application/pdf.
 */
router.post(
  '/arquivo',
  upload.single('arquivo'),
  asyncHandler(async (req: Request, res: Response) => {
    const file = req.file;
    if (!file?.buffer?.length) {
      jsonError(res, 'Envie um arquivo .xml no campo "arquivo"', 400);
      return;
    }
    const nome = file.originalname || 'nota.xml';
    if (!nome.toLowerCase().endsWith('.xml')) {
      jsonError(res, 'Arquivo deve ser .xml', 400);
      return;
    }
    try {
      const pdf = await converterXmlBuffer(file.buffer, nome);
      const pdfName = nome.replace(/\.xml$/i, '.pdf');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${pdfName.replace(/"/g, '')}"`
      );
      res.send(pdf);
    } catch (e) {
      jsonError(res, (e as Error).message, 400);
    }
  })
);

router.get('/health', (_req, res) => {
  res.json({ success: true, module: 'conversor' });
});

export default router;
