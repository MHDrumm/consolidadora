"""Upload opcional de XMLs completos para pasta configurada do Google Drive.

Nenhuma autenticacao ou escrita externa e feita sem
GOOGLE_DRIVE_UPLOAD_HABILITADO=1. Testes usam cliente simulado, sem rede.
"""

import hashlib
import logging
import os
import re
from contextlib import contextmanager
from pathlib import Path

# Destino padrão pedido para os XMLs; sobrescrevível por variável de ambiente.
# O ID por si só não autoriza acesso nem inicia uploads.
PASTA_DRIVE_PADRAO = "1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF"
# A verificação de arquivos antigos sem appProperties baixa SOMENTE um
# candidato de mesmo nome/chave, para compará-lo byte a byte por SHA-256.
MAX_XML_COMPARACAO_BYTES = 20 * 1024 * 1024


def integracao_drive_habilitada():
    """Só autoriza uso de credenciais e uploads com opt-in explícito."""
    return os.environ.get("GOOGLE_DRIVE_UPLOAD_HABILITADO", "").strip().lower() in (
        "1", "true", "sim",
    )

# OAuth do proprietário da pasta. Este escopo permite acesso amplo ao Drive:
# só solicitar consentimento explícito e usar conta/pasta de laboratório.
SCOPES = ["https://www.googleapis.com/auth/drive"]
logger = logging.getLogger(__name__)


def _validar_pasta_drive(pasta_id):
    if not re.fullmatch(r"[A-Za-z0-9_-]{10,128}", pasta_id or ""):
        raise ValueError("GOOGLE_DRIVE_FOLDER_ID ausente ou inválido")


def _escapar_consulta(valor):
    return valor.replace("\\", "\\\\").replace("'", "\\'")


def _hash_arquivo(caminho):
    digest = hashlib.sha256()
    with caminho.open("rb") as arq:
        for bloco in iter(lambda: arq.read(1024 * 1024), b""):
            digest.update(bloco)
    return digest.hexdigest()


def _comparar_remoto_sem_metadados(servico, remoto, caminho, digest, chave):
    """Confere bytes do Drive apenas no fallback de XML antigo/manualmente enviado.

    Não altera metadados do Drive e não considera nomes/tamanhos iguais prova
    suficiente. Arquivos com appProperties contraditórios NÃO usam fallback.
    """
    props = remoto.get("appProperties") or {}
    if props.get("chave_nfe") not in (None, chave):
        return False
    if props.get("sha256") not in (None, digest):
        return False
    if props.get("chave_nfe") == chave and props.get("sha256") == digest:
        return True
    # Fallback só para coincidência do nome OU chave já conhecida; nunca
    # assume equivalência por nome isoladamente.
    if remoto.get("name") != caminho.name and props.get("chave_nfe") != chave:
        return False

    tamanho_local = caminho.stat().st_size
    try:
        tamanho_remoto = int(remoto.get("size", -1))
    except (TypeError, ValueError):
        return False
    if (tamanho_remoto != tamanho_local or tamanho_remoto < 0
            or tamanho_remoto > MAX_XML_COMPARACAO_BYTES):
        return False
    if not remoto.get("id"):
        return False

    # Download restrito ao único candidato para confirmar SHA-256. A falha
    # de rede sobe para o orquestrador, que não prossegue para o Sheets.
    xml_remoto = servico.files().get_media(
        fileId=remoto["id"], supportsAllDrives=True,
    ).execute(num_retries=0)
    if not isinstance(xml_remoto, bytes) or len(xml_remoto) != tamanho_local:
        return False
    return hashlib.sha256(xml_remoto).hexdigest() == digest


@contextmanager
def _bloqueio_local(pasta):
    """Impede duas sincronizações simultâneas no mesmo diretório local."""
    caminho = pasta / ".drive_upload.lock"
    try:
        fd = os.open(caminho, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as exc:
        raise RuntimeError(
            "Upload já em execução, ou bloqueio antigo presente em: " + str(caminho)
        ) from exc
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as arq:
            arq.write(str(os.getpid()))
        yield
    finally:
        caminho.unlink(missing_ok=True)


def _localizar_no_drive(servico, pasta_id, chave, nome):
    """Consulta antes de enviar, inclusive após execução interrompida."""
    consulta = (
        f"'{pasta_id}' in parents and trashed = false and ("
        f"appProperties has {{ key='chave_nfe' and value='{chave}' }} "
        f"or name = '{_escapar_consulta(nome)}')"
    )
    arquivos = []
    pagina = None
    while True:
        resposta = servico.files().list(
            q=consulta,
            fields="nextPageToken,files(id,name,size,appProperties)",
            pageSize=100,
            pageToken=pagina,
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        ).execute(num_retries=2)
        arquivos.extend(resposta.get("files", []))
        pagina = resposta.get("nextPageToken")
        if not pagina:
            return arquivos


def _sincronizar_com_servico(servico, pasta_xml, pasta_id, eh_completo,
                            extrair_chave, media_factory):
    """Núcleo testável: envia somente NF-e completa, nunca apaga originais."""
    _validar_pasta_drive(pasta_id)
    pasta = Path(pasta_xml).resolve()
    if not pasta.is_dir():
        raise FileNotFoundError("Pasta local de XMLs não encontrada: " + str(pasta))

    resultado = {
        "status": "SINCRONIZACAO_CONCLUIDA",
        "enviados": 0,
        "ja_existentes": 0,
        "conflitos": 0,
        "ignorados": 0,
    }
    chaves_vistas = set()
    with _bloqueio_local(pasta):
        for caminho in sorted(pasta.rglob("*.xml")):
            if not caminho.is_file() or caminho.is_symlink():
                resultado["ignorados"] += 1
                continue
            xml_bytes = caminho.read_bytes()
            if not eh_completo(xml_bytes):
                resultado["ignorados"] += 1
                continue
            chave = extrair_chave(xml_bytes)
            if not re.fullmatch(r"\d{44}", chave or ""):
                logger.warning("XML sem chave válida ignorado: %s", caminho.name)
                resultado["ignorados"] += 1
                continue
            if chave in chaves_vistas:
                resultado["ignorados"] += 1
                continue
            chaves_vistas.add(chave)
            digest = _hash_arquivo(caminho)

            # Primeiro usa os metadados criados pelo importador. Arquivos
            # enviados manualmente podem não conter appProperties: nesse
            # caso, compara os bytes remotos por SHA-256 para evitar falso
            # conflito por nome idêntico. Nunca altera/exclui o remoto.
            encontrados = _localizar_no_drive(servico, pasta_id, chave, caminho.name)
            if encontrados:
                if len(encontrados) == 1:
                    remoto = encontrados[0]
                    props = remoto.get("appProperties") or {}
                    por_metadados = (
                        props.get("chave_nfe") == chave
                        and props.get("sha256") == digest
                    )
                    if por_metadados or _comparar_remoto_sem_metadados(
                        servico, remoto, caminho, digest, chave,
                    ):
                        resultado["ja_existentes"] += 1
                        if not por_metadados:
                            logger.info(
                                "XML já existente no Drive: conteúdo SHA-256 idêntico "
                                "(arquivo manual, sem metadados completos): %s", caminho.name,
                            )
                        continue
                # Nome igual com conteúdo divergente, metadados conflitantes
                # ou dois candidatos: preserva ambos para revisão manual.
                resultado["conflitos"] += 1
                logger.warning(
                    "Conflito no Drive: nome/chave já encontrado mas conteúdo "
                    "não confirmado idêntico; XML preservado: %s", caminho.name,
                )
                continue

            media = media_factory(str(caminho), mimetype="application/xml", resumable=True)
            metadados = {
                "name": caminho.name,
                "parents": [pasta_id],
                "mimeType": "application/xml",
                "appProperties": {"chave_nfe": chave, "sha256": digest},
            }
            # Não repetir automaticamente um POST ambíguo (risco de duplicata).
            criado = servico.files().create(
                body=metadados,
                media_body=media,
                fields="id,name,appProperties",
                supportsAllDrives=True,
            ).execute(num_retries=0)
            if not criado.get("id"):
                raise RuntimeError("Drive não confirmou o ID do XML: " + caminho.name)
            resultado["enviados"] += 1
            logger.info("XML enviado ao Drive: %s (id %s)", caminho.name, criado["id"])
    return resultado


def _criar_servico_oauth(caminho_cliente, caminho_token):
    """Autenticação OAuth instalada (browser local) sem salvar segredos no git."""
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    from google_auth_oauthlib.flow import InstalledAppFlow
    from googleapiclient.discovery import build

    if not Path(caminho_cliente).is_file():
        raise FileNotFoundError("Arquivo OAuth do Google não encontrado")
    token = Path(caminho_token)
    credenciais = None
    if token.is_file():
        credenciais = Credentials.from_authorized_user_file(str(token), SCOPES)
    if not credenciais or not credenciais.valid:
        if credenciais and credenciais.expired and credenciais.refresh_token:
            credenciais.refresh(Request())
        else:
            fluxo = InstalledAppFlow.from_client_secrets_file(str(caminho_cliente), SCOPES)
            credenciais = fluxo.run_local_server(port=0)
        token.parent.mkdir(parents=True, exist_ok=True)
        temporario = token.with_name(token.name + ".tmp")
        with temporario.open("w", encoding="utf-8") as arq:
            arq.write(credenciais.to_json())
        os.chmod(temporario, 0o600)
        os.replace(temporario, token)
    return build("drive", "v3", credentials=credenciais, cache_discovery=False)


def sincronizar_xmls_drive(pasta_xml, eh_completo, extrair_chave):
    """Ponto de entrada: exige ativação explícita para operações externas."""
    if not integracao_drive_habilitada():
        logger.info("Google Drive bloqueado. Configure GOOGLE_DRIVE_UPLOAD_HABILITADO=1 para enviar.")
        return {"status": "BLOQUEADO", "enviados": 0}

    pasta_id = os.environ.get("GOOGLE_DRIVE_FOLDER_ID") or PASTA_DRIVE_PADRAO
    _validar_pasta_drive(pasta_id)
    cliente = os.environ.get("GOOGLE_DRIVE_CLIENT_SECRET_JSON", "")
    if not cliente:
        raise ValueError("GOOGLE_DRIVE_CLIENT_SECRET_JSON não configurado")
    token = os.environ.get(
        "GOOGLE_DRIVE_TOKEN_JSON",
        str(Path(pasta_xml).resolve().parent / "google_drive_token.json"),
    )
    from googleapiclient.http import MediaFileUpload
    servico = _criar_servico_oauth(cliente, token)
    return _sincronizar_com_servico(
        servico, pasta_xml, pasta_id, eh_completo, extrair_chave, MediaFileUpload,
    )
