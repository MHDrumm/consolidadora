"""Orquestrador de ensaios locais: XML -> Google Drive -> Google Sheets.

Não consulta a SEFAZ, não manifesta Ciência da Operação, não gera/atualiza
saldos e não se executa em segundo plano. A escrita nas duas APIs exige os
dois opt-ins já existentes, configurados explicitamente pelo operador.
"""
import hashlib
import logging
import os
import re
from contextlib import contextmanager
from pathlib import Path

logger = logging.getLogger(__name__)

SUCESSOS = {"SINCRONIZADO", "SEM_NOVIDADES", "PARCIAL"}


@contextmanager
def _bloqueio_execucao(pasta):
    """Evita sobreposição de duas execuções do pipeline na mesma máquina."""
    caminho = pasta / ".sincronizacao_google.lock"
    try:
        fd = os.open(str(caminho), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as exc:
        raise RuntimeError("Pipeline Google já em execução ou bloqueio antigo: " + str(caminho)) from exc
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as arq:
            arq.write(str(os.getpid()))
        yield
    finally:
        caminho.unlink(missing_ok=True)


def _validar_xmls(pasta, eh_completo, extrair_chave):
    """Detecta XML completo duplicado com conteúdos divergentes ANTES do envio."""
    chaves = {}
    completos = 0
    ignorados = 0
    for arquivo in sorted(pasta.rglob("*.xml")):
        if not arquivo.is_file() or arquivo.is_symlink():
            ignorados += 1
            continue
        conteudo = arquivo.read_bytes()
        if not eh_completo(conteudo):
            ignorados += 1
            continue
        chave = extrair_chave(conteudo)
        if not re.fullmatch(r"\d{44}", chave or ""):
            raise ValueError("XML completo sem chave fiscal de 44 dígitos: " + arquivo.name)
        completos += 1
        resumo = hashlib.sha256(conteudo).hexdigest()
        if chave in chaves and chaves[chave] != resumo:
            raise ValueError(
                "XMLs locais divergentes para a mesma chave. Nenhuma escrita iniciada: " + chave
            )
        chaves[chave] = resumo
    return {"xmls_completos": completos, "chaves_unicas": len(chaves), "ignorados": ignorados}


def sincronizar_google(pasta_xml, eh_completo, extrair_chave, processar_arquivo):
    """Sincroniza Drive e Sheets nessa ordem, com execução repetível.

    Em caso de falha após upload no Drive, uma nova execução é segura:
    Drive usa chave+hash; Sheets verifica a chave fiscal antes de escrever.
    As duas APIs não formam uma transação global. O estado pode ficar
    temporariamente só no Drive, mas o próximo ensaio tenta completá-lo.
    """
    from drive_upload import integracao_drive_habilitada, sincronizar_xmls_drive
    from sheets_sync import integracao_sheets_habilitada, sincronizar_xmls_planilha

    bloqueados = []
    if not integracao_drive_habilitada():
        bloqueados.append("GOOGLE_DRIVE_UPLOAD_HABILITADO=1")
    if not integracao_sheets_habilitada():
        bloqueados.append("GOOGLE_SHEETS_SYNC_HABILITADO=1")
    if bloqueados:
        logger.warning("Pipeline Google bloqueado: requer %s", " e ".join(bloqueados))
        return {"status": "BLOQUEADO", "pendencias": bloqueados, "sem_escrita": True}

    if not os.environ.get("GOOGLE_DRIVE_CLIENT_SECRET_JSON", "").strip():
        raise ValueError("Defina GOOGLE_DRIVE_CLIENT_SECRET_JSON no PyCharm")
    if not (
        os.environ.get("GOOGLE_SHEETS_CLIENT_SECRET_JSON", "").strip()
        or os.environ.get("GOOGLE_DRIVE_CLIENT_SECRET_JSON", "").strip()
    ):
        raise ValueError("Defina GOOGLE_SHEETS_CLIENT_SECRET_JSON ou GOOGLE_DRIVE_CLIENT_SECRET_JSON")

    pasta = Path(pasta_xml).resolve()
    if not pasta.is_dir():
        raise FileNotFoundError("Pasta local de XMLs não encontrada: " + str(pasta))

    with _bloqueio_execucao(pasta):
        prev = _validar_xmls(pasta, eh_completo, extrair_chave)
        logger.info("Pré-validação dos XMLs locais: %s", prev)
        if not prev["chaves_unicas"]:
            return {"status": "SEM_XMLS_COMPLETOS", "prevalidacao": prev, "sem_escrita": True}

        # Se Drive falhar, a etapa Sheets não será executada nesta tentativa.
        # Na próxima, a deduplicação garante retomada incremental.
        resumo_drive = sincronizar_xmls_drive(pasta, eh_completo, extrair_chave)
        logger.info("Etapa Drive: %s", resumo_drive)
        if resumo_drive.get("status") != "SINCRONIZACAO_CONCLUIDA":
            return {"status": "BLOQUEADO_DRIVE", "drive": resumo_drive, "sheets": None}
        if resumo_drive.get("conflitos", 0):
            logger.error("Conflito(s) no Drive. Sheets não será atualizado até resolver.")
            return {"status": "CONFLITOS_DRIVE", "drive": resumo_drive, "sheets": None}

        resumo_sheets = sincronizar_xmls_planilha(pasta, processar_arquivo)
        logger.info("Etapa Google Sheets: %s", resumo_sheets)
        if resumo_sheets.get("status") not in ("SINCRONIZADO", "SEM_NOVIDADES"):
            return {
                "status": "PENDENCIA_SHEETS", "drive": resumo_drive, "sheets": resumo_sheets,
            }
        if resumo_sheets.get("conflitos_locais", 0):
            return {
                "status": "CONFLITOS_PLANILHA", "drive": resumo_drive, "sheets": resumo_sheets,
            }

        status = (
            "PARCIAL"
            if resumo_sheets.get("pendentes_limite", 0)
            else "SINCRONIZADO"
            if resumo_drive.get("enviados", 0) or resumo_sheets.get("notas_incluidas", 0)
            else "SEM_NOVIDADES"
        )
        return {"status": status, "drive": resumo_drive, "sheets": resumo_sheets}
