# -*- coding: utf-8 -*-
"""Retoma conversão XML→PDF pulando PDFs já existentes (não vazios). Imprime progresso."""
import os
import sys
import time

from converter_nfse_pdf import build_pdf, parse_nfse

def main():
    if len(sys.argv) < 2:
        raise SystemExit("Uso: retomar_pdfs.py <pasta>")
    raiz = os.path.abspath(sys.argv[1])
    if not os.path.isdir(raiz):
        raise SystemExit(f"Pasta inválida: {raiz}")

    pendentes = []
    ja_ok = 0
    for dirpath, _, files in os.walk(raiz):
        for name in sorted(files):
            if not name.lower().endswith(".xml"):
                continue
            xml_path = os.path.join(dirpath, name)
            pdf_path = os.path.splitext(xml_path)[0] + ".pdf"
            if os.path.isfile(pdf_path) and os.path.getsize(pdf_path) > 0:
                ja_ok += 1
                continue
            pendentes.append((xml_path, pdf_path))

    total_pend = len(pendentes)
    print(
        f"[retomar] pasta={raiz} ja_ok={ja_ok} pendentes={total_pend}",
        flush=True,
    )
    if total_pend == 0:
        print("[retomar] DONE nada a converter", flush=True)
        return

    ok = falha = 0
    t0 = time.time()
    for i, (xml_path, pdf_path) in enumerate(pendentes, 1):
        try:
            d = parse_nfse(xml_path)
            if d is None:
                falha += 1
                print(f"[erro] sem infNFSe: {xml_path}", flush=True)
            else:
                build_pdf(d, pdf_path)
                ok += 1
        except Exception as e:
            falha += 1
            print(f"[erro] {xml_path}: {e!r}", flush=True)

        if i % 25 == 0 or i == total_pend:
            elapsed = time.time() - t0
            rate = ok / elapsed if elapsed > 0 else 0
            rest = total_pend - i
            eta = rest / rate if rate > 0 else 0
            print(
                f"[progresso] {i}/{total_pend} "
                f"ok={ok} falha={falha} "
                f"rate={rate:.2f}/s eta={eta/60:.1f}min",
                flush=True,
            )

    print(
        f"[retomar] DONE ok={ok} falha={falha} "
        f"ja_ok={ja_ok} total_xml={ja_ok + total_pend}",
        flush=True,
    )


if __name__ == "__main__":
    main()
