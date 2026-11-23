#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
FLUXO INTEGRADO DE NF-e

Este script junta os dois fluxos:
1) Consulta a SEFAZ por NSU e baixa os documentos disponíveis.
2) Para resumos (resNFe), envia Ciência da Operação e tenta obter o XML completo.
3) Identifica os XMLs completos ainda não planilhados pela CHAVE DE ACESSO.
4) Gera um Excel somente com as NFs novas.
5) Registra as chaves já planilhadas em JSON, evitando duplicidade em execuções futuras.
6) Renomeia os XMLs completos para:
       AAAA-MM-DD_RAZAO SOCIAL_NUMERO DA NF.xml
7) Quando autorizado, envia os XMLs completos à pasta configurada do Google Drive.
8) Quando autorizado, atualiza incrementalmente NFs, Pagamentos e Produtos no Sheets.
   --sincronizar-drive e --sincronizar-planilha funcionam sem consultar a SEFAZ.
9) --sincronizar-google executa Drive e Sheets na mesma rotina, sem consulta SEFAZ.
10) --atualizar-nfe executa manualmente o fluxo fiscal completo (SEFAZ,
    manifestação, Excel e, quando habilitadas, integrações Google), com
    opt-in explícito e recuperação dos históricos locais.

Melhoria importante:
- O controle de "já planilhado" é separado do controle de "já manifestado".
- A chave de acesso é o identificador principal da NF.
- A chave só entra no log de planilhadas depois que o Excel é salvo com sucesso.
- O nome do relatório usa a(s) data(s) de emissão das NFs novas.
- XMLs completos antigos que ainda não estiverem no log também serão processados.

Dependências:
    pip install pynfe lxml signxml cryptography requests openpyxl

Senha do certificado:
    Por segurança, a senha NÃO fica gravada neste arquivo.
    Defina a variável de ambiente SENHA_CERTIFICADO antes de executar.
"""

import os
import sys
import re
import glob
import gzip
import base64
import json
import time
import csv
import logging
from datetime import datetime, date
from pathlib import Path

from lxml import etree
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID


try:
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment
    from openpyxl.utils import get_column_letter
    OPENPYXL_DISPONIVEL = True
except ImportError:
    OPENPYXL_DISPONIVEL = False


# ============================================================================
# CONFIGURAÇÕES
# ============================================================================

CERTIFICADO_PFX = os.environ.get("CERTIFICADO_PFX", "")
SENHA_CERTIFICADO = os.environ.get("SENHA_CERTIFICADO", "")

CNPJ = os.environ.get("CNPJ_DESTINATARIO", "")
UF = os.environ.get("UF_DESTINATARIO", "rs")
# A execução fiscal nasce sempre bloqueada. --atualizar-nfe permite
# excepcionalmente produção SEFAZ SOMENTE com dois opt-ins explícitos.
HOMOLOGACAO = True

PASTA_PROJETO = os.environ.get("PASTA_PROJETO_NFE", str(Path(__file__).resolve().parent / "dados_locais"))

# Todos os XMLs baixados pela SEFAZ ficam aqui.
PASTA_DOWNLOAD = os.path.join(PASTA_PROJETO, "xmls_nfe")

# Relatórios Excel ficam aqui.
PASTA_SAIDA = os.environ.get("PASTA_SAIDA_NFE", os.path.join(PASTA_PROJETO, "relatorios"))

# Controle do NSU da SEFAZ.
ARQUIVO_NSU = os.path.join(PASTA_PROJETO, "ultimo_nsu.json")
# Guardião local da periodicidade: cStat 137/656 e término do lote NSU.
ARQUIVO_GUARDA_NSU = os.path.join(PASTA_PROJETO, "controle_intervalo_nsu.json")

# Controle das manifestações já enviadas.
ARQUIVO_MANIFESTADAS = os.path.join(PASTA_PROJETO, "chaves_manifestadas.json")

# NOVO: controle das NFs que já entraram em algum Excel.
ARQUIVO_PLANILHADAS = os.path.join(PASTA_PROJETO, "chaves_planilhadas.json")

# Log geral da execução.
ARQUIVO_LOG = os.path.join(PASTA_PROJETO, "fluxo_nfe_integrado.log")

# Ciência da Operação.
OPERACAO_MANIFESTACAO = 2

TENTATIVAS_APOS_MANIFESTACAO = 3
ESPERA_ENTRE_TENTATIVAS = 8

# Bloqueio padrão: NENHUMA chamada fiscal é possível em um modo genérico.
# Apenas --atualizar-nfe faz liberação temporária após opt-ins e preflight.
INTEGRACAO_SEFAZ_HABILITADA = False

NAMESPACE_NFE = "http://www.portalfiscal.inf.br/nfe"
NS = {"ns": NAMESPACE_NFE}


# ============================================================================
# LOG
# ============================================================================

Path(PASTA_PROJETO).mkdir(parents=True, exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler(ARQUIVO_LOG, encoding="utf-8"),
    ],
)
logger = logging.getLogger(__name__)


# ============================================================================
# HELPERS
# ============================================================================

def exigir_integracao_sefaz_habilitada():
    if not INTEGRACAO_SEFAZ_HABILITADA:
        raise RuntimeError("Integração externa SEFAZ bloqueada: projeto exclusivamente em TESTE.")


def criar_pasta(pasta: str):
    Path(pasta).mkdir(parents=True, exist_ok=True)


def salvar_xml(conteudo: bytes, nome_arquivo: str, pasta: str) -> str:
    caminho = os.path.join(pasta, nome_arquivo)
    with open(caminho, "wb") as f:
        f.write(conteudo)
    logger.info(f"  -> XML salvo: {caminho}")
    return caminho


def texto(elemento, caminho):
    if elemento is None:
        return None
    achado = elemento.find(caminho, namespaces=NS)
    return achado.text if achado is not None else None


def numero(valor):
    if valor is None or valor == "":
        return None
    try:
        return float(valor)
    except (ValueError, TypeError):
        return None


def data_da_string(valor_iso):
    if not valor_iso:
        return None
    try:
        return datetime.fromisoformat(valor_iso).date()
    except ValueError:
        try:
            return datetime.strptime(valor_iso[:10], "%Y-%m-%d").date()
        except ValueError:
            return None


def limpar_nome_arquivo(valor: str) -> str:
    """
    Remove caracteres problemáticos para nomes de arquivo, mas preserva
    letras acentuadas e espaços.
    """
    valor = str(valor or "").strip()

    # Caracteres proibidos/problemáticos em nomes de arquivo.
    valor = re.sub(r'[<>:"/\\|?*\x00-\x1F]', "-", valor)

    # Evita nomes com espaços repetidos.
    valor = re.sub(r"\s+", " ", valor)

    # Evita ponto/espaço no final, especialmente útil se o diretório
    # também for usado em Windows futuramente.
    valor = valor.rstrip(" .")

    return valor or "SEM_NOME"


def obter_inf_nfe(root):
    tag_raiz = etree.QName(root).localname

    if tag_raiz == "nfeProc":
        return root.find("ns:NFe/ns:infNFe", NS)

    if tag_raiz == "NFe":
        return root.find("ns:infNFe", NS)

    return None


def extrair_chave_acesso(xml_bytes: bytes) -> str:
    """Extrai a chave de acesso de NF-e de resNFe, procNFe ou NFe."""
    try:
        root = etree.fromstring(xml_bytes)

        # 1) Chave explícita em resNFe / documentos distribuídos.
        for elem in root.iter():
            if etree.QName(elem).localname == "chNFe" and elem.text:
                chave = re.sub(r"\D", "", elem.text)
                if len(chave) == 44:
                    return chave

        # 2) Id="NFe44..."
        for elem in root.iter():
            if etree.QName(elem).localname == "infNFe":
                id_attr = elem.get("Id", "")
                if id_attr.startswith("NFe"):
                    chave = re.sub(r"\D", "", id_attr[3:])
                    if len(chave) == 44:
                        return chave
    except Exception:
        pass

    return None


def tipo_documento_xml(xml_bytes: bytes) -> str:
    """Retorna o tipo real do documento pelo elemento raiz."""
    try:
        root = etree.fromstring(xml_bytes)
        return etree.QName(root).localname
    except Exception:
        return ""


def eh_resumo_nfe(xml_bytes: bytes) -> bool:
    """Identifica resNFe pelo conteúdo, não pelo nome do arquivo."""
    return tipo_documento_xml(xml_bytes) == "resNFe"


def eh_nfe_completa(xml_bytes: bytes) -> bool:
    """Identifica NFe/nfeProc que contém infNFe."""
    try:
        root = etree.fromstring(xml_bytes)
        tipo = etree.QName(root).localname
        if tipo not in ("NFe", "nfeProc"):
            return False
        return root.find(".//ns:infNFe", NS) is not None
    except Exception:
        return False


# ============================================================================
# CERTIFICADO
# ============================================================================

def extrair_cnpj_do_certificado(cert_path: str, senha: str) -> str:
    try:
        with open(cert_path, "rb") as f:
            dados_pfx = f.read()

        private_key, certificate, additional_certs = pkcs12.load_key_and_certificates(
            dados_pfx,
            senha.encode("utf-8"),
        )

        for attr in certificate.subject:
            if attr.oid == NameOID.SERIAL_NUMBER:
                valor = str(attr.value)
                if len(valor) >= 14 and valor.isdigit():
                    return valor

            elif attr.oid == NameOID.ORGANIZATIONAL_UNIT_NAME:
                valor = str(attr.value)
                if "cnpj" in valor.lower():
                    cnpj = "".join(filter(str.isdigit, valor))
                    if len(cnpj) == 14:
                        return cnpj

            elif attr.oid == NameOID.COMMON_NAME:
                valor = str(attr.value)
                if ":" in valor:
                    parte = valor.split(":")[-1].strip()
                    if len(parte) == 14 and parte.isdigit():
                        return parte

        return None

    except Exception as e:
        logger.error(f"Erro ao ler certificado: {e}")
        return None


def validar_certificado() -> bool:
    if not SENHA_CERTIFICADO:
        logger.error(
            "SENHA_CERTIFICADO não foi definida. "
            "Exemplo: export SENHA_CERTIFICADO='sua_senha'"
        )
        return False

    if not os.path.exists(CERTIFICADO_PFX):
        logger.error(f"Certificado não encontrado: {CERTIFICADO_PFX}")
        return False

    cnpj_cert = extrair_cnpj_do_certificado(
        CERTIFICADO_PFX,
        SENHA_CERTIFICADO,
    )

    if cnpj_cert is None:
        logger.warning("Não foi possível extrair o CNPJ do certificado.")
        return True

    logger.info(f"CNPJ extraído do certificado: {cnpj_cert}")

    if cnpj_cert != CNPJ:
        logger.warning(
            f"ATENÇÃO: CNPJ do certificado ({cnpj_cert}) "
            f"difere do configurado ({CNPJ})"
        )
    else:
        logger.info("CNPJ do certificado confere com o configurado.")

    return True


# ============================================================================
# CONTROLES PERSISTENTES
# ============================================================================

def carregar_json(caminho: str, padrao):
    if not os.path.exists(caminho):
        return padrao

    try:
        with open(caminho, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        logger.error(f"Erro ao ler {caminho}: {e}")
        return padrao


def salvar_json(caminho: str, dados):
    temporario = caminho + ".tmp"

    try:
        with open(temporario, "w", encoding="utf-8") as f:
            json.dump(
                dados,
                f,
                indent=2,
                ensure_ascii=False,
            )

        os.replace(temporario, caminho)

    except Exception as e:
        logger.error(f"Erro ao salvar {caminho}: {e}")
        # Não prosseguir com o histórico desatualizado. A manifestação
        # fiscal pode ter ocorrido e será reconciliada na próxima execução.
        raise


def carregar_ultimo_nsu() -> int:
    dados = carregar_json(ARQUIVO_NSU, {})

    nsu = dados.get("ultimo_nsu", 0)
    ultima_atualizacao = dados.get("ultima_atualizacao", "desconhecida")

    logger.info(
        f"Último NSU carregado: {nsu} "
        f"(atualizado em: {ultima_atualizacao})"
    )

    try:
        return int(nsu)
    except (TypeError, ValueError):
        return 0


def salvar_ultimo_nsu(nsu: int):
    """Grava checkpoint NSU por página, falhando se não puder persistir.

    Nunca avançar consultas sem confirmar o estado local: em erro de escrita
    a exceção interrompe a paginação, sem silenciar a falha.
    """
    nsu = int(nsu)
    if nsu < 0:
        raise ValueError("NSU negativo não pode ser gravado")
    destino = Path(ARQUIVO_NSU)
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporario = destino.with_name(destino.name + ".tmp")
    try:
        with temporario.open("w", encoding="utf-8") as arquivo:
            json.dump(
                {"ultimo_nsu": nsu, "ultima_atualizacao": datetime.now().isoformat()},
                arquivo, indent=2, ensure_ascii=False,
            )
            arquivo.flush()
            os.fsync(arquivo.fileno())
        os.replace(temporario, destino)
    finally:
        temporario.unlink(missing_ok=True)
    logger.info("Checkpoint NSU %s confirmado em %s", nsu, ARQUIVO_NSU)


def carregar_manifestadas() -> dict:
    return carregar_json(ARQUIVO_MANIFESTADAS, {})


def salvar_manifestadas(dados: dict):
    salvar_json(ARQUIVO_MANIFESTADAS, dados)


def carregar_planilhadas() -> dict:
    return carregar_json(ARQUIVO_PLANILHADAS, {})


def salvar_planilhadas(dados: dict):
    salvar_json(ARQUIVO_PLANILHADAS, dados)


# ============================================================================
# DOWNLOAD / DISTRIBUIÇÃO DFe
# ============================================================================

def parse_resposta_dfe(xml_resposta: str) -> tuple:
    documentos = []
    ult_nsu = None
    max_nsu = None
    c_stat = None

    try:
        root = etree.fromstring(xml_resposta.encode("utf-8"))
    except etree.XMLSyntaxError as e:
        logger.error(f"Erro ao fazer parse do XML: {e}")
        return documentos, ult_nsu, max_nsu, c_stat

    c_stat_elem = root.find(".//ns:cStat", namespaces=NS)
    if c_stat_elem is not None:
        c_stat = c_stat_elem.text

        x_motivo = root.find(".//ns:xMotivo", namespaces=NS)
        motivo = x_motivo.text if x_motivo is not None else "Sem motivo"

        logger.info(
            f"  Resposta SEFAZ - cStat: {c_stat} | {motivo}"
        )

    ult_nsu_elem = root.find(".//ns:ultNSU", namespaces=NS)
    if ult_nsu_elem is not None:
        ult_nsu = ult_nsu_elem.text
        logger.info(f"  ultNSU retornado: {ult_nsu}")

    max_nsu_elem = root.find(".//ns:maxNSU", namespaces=NS)
    if max_nsu_elem is not None:
        max_nsu = max_nsu_elem.text
        logger.info(f"  maxNSU retornado: {max_nsu}")

    lote = root.find(".//ns:loteDistDFeInt", namespaces=NS)

    if lote is not None:
        for doc in lote.findall("ns:docZip", namespaces=NS):
            nsu = doc.get("NSU")
            schema = doc.get("schema")
            conteudo_b64 = doc.text

            if not conteudo_b64:
                continue

            try:
                conteudo_gzip = base64.b64decode(conteudo_b64)
                conteudo_xml = gzip.decompress(conteudo_gzip)

                documentos.append(
                    {
                        "nsu": nsu,
                        "schema": schema,
                        "xml": conteudo_xml,
                    }
                )

            except Exception as e:
                logger.error(
                    f"  Erro ao descompactar documento NSU {nsu}: {e}"
                )

    return documentos, ult_nsu, max_nsu, c_stat


def consultar_dfe_ambiente_nacional(
    con,
    cnpj: str,
    nsu_inicial: int,
    pasta: str,
) -> int:
    exigir_integracao_sefaz_habilitada()
    from nsu_guard import verificar_intervalo, registrar_resultado
    # Confere a restrição ANTES de instanciar uma consulta: sem redes.
    verificar_intervalo(ARQUIVO_GUARDA_NSU)

    logger.info("=" * 60)
    logger.info(
        "CONSULTA DFe - NF-e EMITIDAS PARA O CNPJ "
        "(sincronização por NSU)"
    )
    logger.info("=" * 60)

    nsu_atual = nsu_inicial
    total_baixados = 0
    total_resumos = 0
    total_completos = 0
    total_outros = 0
    chaves_processadas = set()
    pagina = 1
    max_paginas = 50  # Lotes grandes continuam em próxima execução autorizada.

    while True:
        logger.info(
            f"--- Página {pagina} | "
            f"Consultando a partir do NSU: {nsu_atual} ---"
        )

        try:
            resposta = con.consulta_distribuicao(
                cnpj=cnpj,
                nsu=nsu_atual,
                consulta_nsu_especifico=False,
            )
            xml_texto = resposta.text
        except Exception as e:
            # Erros de rede/TLS não podem parecer consulta concluída. Pare
            # a rotina fiscal sem avançar NSU ou manifestar documentos.
            logger.error("Falha de comunicação na consulta DFe: %s", e)
            raise RuntimeError("Consulta DFe não concluída; checkpoint preservado.") from e

        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        nome_resposta = (
            f"resposta_dfe_{cnpj}_{timestamp}_nsu{nsu_atual}.xml"
        )
        salvar_xml(xml_texto.encode("utf-8"), nome_resposta, pasta)

        documentos, ult_nsu, max_nsu, c_stat = parse_resposta_dfe(xml_texto)

        # Persistir a suspensão antes de decidir por nova consulta.
        registrar_resultado(
            ARQUIVO_GUARDA_NSU, c_stat, ult_nsu, max_nsu,
        )

        if c_stat == "137":
            logger.info("Nenhum documento localizado (cStat=137).")
            # O Ambiente Nacional exige que a próxima consulta use
            # exatamente o ultNSU retornado, sem somar 1.
            if ult_nsu:
                return int(ult_nsu)
            return nsu_atual

        if c_stat == "656":
            logger.error("Erro 656: Consumo Indevido.")
            logger.error(
                "O NSU informado é menor que o último NSU já consultado."
            )
            logger.error(
                "Verifique o arquivo ultimo_nsu.json antes de reiniciar."
            )
            break

        if c_stat != "138":
            logger.warning(
                f"Resposta inesperada da SEFAZ (cStat={c_stat}). Encerrando."
            )
            # Não retroceder se alguma página já foi validada e persistida.
            return nsu_atual

        if not documentos:
            logger.info("Nenhum documento encontrado nesta página.")
            if ult_nsu:
                novo = int(ult_nsu)
                if novo < nsu_atual:
                    raise RuntimeError("ultNSU retrocedeu; checkpoint preservado")
                nsu_atual = novo
                salvar_ultimo_nsu(nsu_atual)
            break

        logger.info(f"  Documentos nesta página: {len(documentos)}")

        for doc in documentos:
            nsu_doc = doc["nsu"]
            schema = doc["schema"] or ""
            xml_bytes = doc["xml"]
            tipo = tipo_documento_xml(xml_bytes)
            chave = extrair_chave_acesso(xml_bytes)

            logger.info(
                f"  Documento NSU {nsu_doc}: tipo={tipo or 'DESCONHECIDO'} "
                f"| schema={schema or 'sem schema'}"
                + (f" | chave={chave}" if chave else "")
            )

            # Resumo: salva com nome próprio e será tratado na etapa de
            # manifestação. Não usa "-nfe.xml", pois isso dava a impressão
            # de que o arquivo já era uma NF-e completa.
            if tipo == "resNFe":
                total_resumos += 1
                if chave:
                    nome = f"resumo_{chave}.xml"
                else:
                    nome = f"resumo_nsu_{nsu_doc}.xml"

            # NF-e completa: salva pela chave.
            elif tipo in ("nfeProc", "NFe") and eh_nfe_completa(xml_bytes):
                total_completos += 1
                nome = f"{chave or ('nfe_' + str(nsu_doc))}-nfe.xml"

            # Eventos/outros documentos: conserva identificação pelo NSU.
            else:
                total_outros += 1
                if "resEvento" in tipo or "evento" in schema.lower():
                    nome = f"evento_{nsu_doc}.xml"
                else:
                    nome = f"doc_{nsu_doc}_{limpar_nome_arquivo(tipo or schema)}.xml"

            # Evita reescrever repetidamente o mesmo documento/chave na mesma
            # resposta. Isso elimina as duplicidades observadas no log.
            caminho = os.path.join(pasta, nome)
            if chave and chave in chaves_processadas and os.path.exists(caminho):
                logger.info(
                    f"     Duplicado na resposta/NSU: {chave}. "
                    "Não será sobrescrito novamente."
                )
                continue

            salvar_xml(xml_bytes, nome, pasta)
            total_baixados += 1

            if chave:
                chaves_processadas.add(chave)
                if tipo == "resNFe":
                    logger.info(f"     -> RESUMO armazenado para manifestação: {chave}")
                elif tipo in ("nfeProc", "NFe"):
                    logger.info(f"     -> XML COMPLETO armazenado: {chave}")

        if ult_nsu:
            # Próxima consulta deve partir exatamente do ultNSU retornado.
            novo = int(ult_nsu)
            if novo < nsu_atual:
                raise RuntimeError("ultNSU retrocedeu; checkpoint preservado")
            # Somente após salvar os arquivos dessa página avançamos o NSU.
            salvar_ultimo_nsu(novo)
            if novo == nsu_atual and not (
                max_nsu and str(max_nsu).isdigit() and novo == int(max_nsu)
            ):
                logger.warning("NSU não avançou; encerrando para evitar consultas repetidas.")
                break
            nsu_atual = novo
        else:
            break

        if ult_nsu and max_nsu and str(ult_nsu).isdigit() and str(max_nsu).isdigit() and int(ult_nsu) == int(max_nsu):
            logger.info("Sincronização completa (ultNSU == maxNSU).")
            break

        if pagina >= max_paginas:
            logger.info("Limite seguro de %s páginas atingido; restante na próxima execução.", max_paginas)
            break

        pagina += 1
        time.sleep(1)

    logger.info(
        f"Resumo da consulta: baixados={total_baixados} | "
        f"resumos={total_resumos} | completos={total_completos} | "
        f"outros={total_outros}"
    )
    return nsu_atual


# ============================================================================
# MANIFESTAÇÃO
# ============================================================================

def parse_resposta_evento(xml_texto: str) -> tuple:
    try:
        root = etree.fromstring(xml_texto.encode("utf-8"))
    except etree.XMLSyntaxError as e:
        logger.error(
            f"Erro ao fazer parse da resposta de evento: {e}"
        )
        return None, f"Erro de parse: {e}"

    cstat_elem = root.find(
        ".//ns:retEvento/ns:infEvento/ns:cStat",
        namespaces=NS,
    )

    motivo_elem = root.find(
        ".//ns:retEvento/ns:infEvento/ns:xMotivo",
        namespaces=NS,
    )

    cstat = cstat_elem.text if cstat_elem is not None else None
    motivo = (
        motivo_elem.text
        if motivo_elem is not None
        else "Sem motivo informado"
    )

    return cstat, motivo


def manifestar_ciencia(con, cnpj: str, chave: str) -> bool:
    exigir_integracao_sefaz_habilitada()
    from pynfe.processamento.serializacao import SerializacaoXML
    from pynfe.processamento.assinatura import AssinaturaA1
    from pynfe.entidades.evento import EventoManifestacaoDest
    from pynfe.entidades.fonte_dados import _fonte_dados

    logger.info(
        f"  Manifestando Ciência da Operação para a chave {chave}..."
    )

    try:
        manifestacao = EventoManifestacaoDest(
            cnpj=cnpj,
            chave=chave,
            data_emissao=datetime.now(),
            uf="AN",
            operacao=OPERACAO_MANIFESTACAO,
        )

        serializador = SerializacaoXML(
            _fonte_dados,
            homologacao=HOMOLOGACAO,
        )

        evento_xml = serializador.serializar_evento(
            manifestacao
        )

        assinador = AssinaturaA1(
            CERTIFICADO_PFX,
            SENHA_CERTIFICADO,
        )

        evento_assinado = assinador.assinar(evento_xml)

        resposta = con.evento(
            modelo="nfe",
            evento=evento_assinado,
        )

    except Exception as e:
        logger.error(
            f"  Erro ao montar/enviar evento de manifestação: {e}"
        )
        return False

    cstat, motivo = parse_resposta_evento(
        resposta.text
    )

    logger.info(
        f"  Retorno da manifestação - "
        f"cStat: {cstat} | {motivo}"
    )

    if cstat in ("135", "136"):
        return True

    if cstat == "573":
        logger.info(
            "  Evento já havia sido registrado anteriormente "
            "(duplicidade). Prosseguindo."
        )
        return True

    logger.warning(
        f"  Manifestação não confirmada (cStat={cstat}). "
        "Não será possível baixar o XML completo agora."
    )

    return False


def arquivo_e_apenas_resumo(caminho: str) -> bool:
    try:
        root = etree.parse(caminho).getroot()
        return etree.QName(root).localname == "resNFe"
    except Exception as e:
        logger.warning(
            f"  Não foi possível checar {caminho}: {e}"
        )
        return False


def baixar_xml_completo_por_chave(
    con,
    cnpj: str,
    chave: str,
    pasta: str,
) -> bool:
    exigir_integracao_sefaz_habilitada()
    try:
        resposta = con.consulta_distribuicao(
            cnpj=cnpj,
            chave=chave,
        )
        xml_texto = resposta.text
    except Exception as e:
        logger.error(f"  Erro ao consultar chave {chave}: {e}")
        return False

    documentos, ult_nsu, max_nsu, c_stat = parse_resposta_dfe(xml_texto)

    if c_stat == "137":
        logger.info(
            f"  Ainda sem documento completo disponível para {chave} "
            f"(cStat=137)."
        )
        return False

    if c_stat != "138" or not documentos:
        logger.info(
            f"  Consulta por chave não retornou documento novo "
            f"(cStat={c_stat})."
        )
        return False

    for doc in documentos:
        schema = doc["schema"] or ""
        xml_bytes = doc["xml"]
        tipo = tipo_documento_xml(xml_bytes)
        chave_doc = extrair_chave_acesso(xml_bytes) or chave

        logger.info(
            f"  Retorno da consulta por chave: tipo={tipo or 'DESCONHECIDO'} "
            f"| schema={schema or 'sem schema'}"
        )

        if tipo == "resNFe":
            logger.info(
                f"  SEFAZ ainda retornou apenas resumo para {chave}."
            )
            continue

        if tipo not in ("nfeProc", "NFe") or not eh_nfe_completa(xml_bytes):
            continue

        nome = f"{chave_doc}-nfe.xml"
        salvar_xml(xml_bytes, nome, pasta)

        logger.info(
            f"  XML completo obtido para a chave {chave_doc}."
        )
        return True

    return False


def completar_notas_pendentes(
    con,
    cnpj: str,
    pasta: str,
):
    logger.info("=" * 60)
    logger.info(
        "COMPLETANDO NOTAS PENDENTES (resumo -> XML completo)"
    )
    logger.info("=" * 60)

    if not os.path.isdir(pasta):
        logger.info("Pasta de download ainda não existe. Nada a completar.")
        return

    manifestadas = carregar_manifestadas()
    pendentes = {}

    # Procura pelo conteúdo XML, e não pelo sufixo do nome.
    # Assim funciona tanto com arquivos antigos "chave-nfe.xml" quanto com
    # os novos "resumo_chave.xml".
    for caminho in glob.glob(os.path.join(pasta, "**", "*.xml"), recursive=True):
        if not arquivo_e_apenas_resumo(caminho):
            continue

        try:
            xml_bytes = Path(caminho).read_bytes()
            chave = extrair_chave_acesso(xml_bytes)
        except Exception as e:
            logger.warning(
                f"  Não foi possível ler resumo {caminho}: {e}"
            )
            continue

        if not chave:
            logger.warning(
                f"  Resumo sem chave de acesso: {os.path.basename(caminho)}"
            )
            continue

        # Mantém apenas um arquivo por chave.
        pendentes.setdefault(chave, caminho)

    if not pendentes:
        logger.info("Nenhum resumo pendente de complementação.")
        return

    logger.info(
        f"Encontrados {len(pendentes)} resumo(s) pendente(s)."
    )

    for chave, caminho_resumo in sorted(pendentes.items()):
        logger.info(f"--- Chave {chave} ---")

        ja_manifestada = chave in manifestadas

        if not ja_manifestada:
            sucesso = manifestar_ciencia(con, cnpj, chave)

            if not sucesso:
                logger.warning(
                    f"  Pulando chave {chave}: "
                    "manifestação não confirmada."
                )
                continue

            manifestadas[chave] = {
                "data_manifestacao": datetime.now().isoformat(),
                "evento": "Ciencia da Operacao",
            }
            salvar_manifestadas(manifestadas)

            logger.info(
                "  Ciência registrada. Aguardando disponibilização do XML completo..."
            )
            time.sleep(ESPERA_ENTRE_TENTATIVAS)
        else:
            logger.info(
                f"  Chave já manifestada anteriormente em "
                f"{manifestadas[chave]}."
            )

        obtido = False

        for tentativa in range(1, TENTATIVAS_APOS_MANIFESTACAO + 1):
            logger.info(
                f"  Tentativa {tentativa}/{TENTATIVAS_APOS_MANIFESTACAO} "
                "de baixar XML completo..."
            )

            if baixar_xml_completo_por_chave(
                con,
                cnpj,
                chave,
                pasta,
            ):
                obtido = True
                break

            if tentativa < TENTATIVAS_APOS_MANIFESTACAO:
                time.sleep(ESPERA_ENTRE_TENTATIVAS)

        if obtido:
            # O resumo deixa de ser necessário quando o XML completo existe.
            try:
                os.remove(caminho_resumo)
                logger.info(
                    f"  Resumo removido após obtenção do XML completo: "
                    f"{os.path.basename(caminho_resumo)}"
                )
            except OSError as e:
                logger.warning(f"  Não foi possível remover o resumo: {e}")
        else:
            logger.warning(
                f"  Não foi possível obter o XML completo de {chave} agora. "
                "O resumo será mantido para nova tentativa na próxima execução."
            )

        time.sleep(1)


# ============================================================================
# LEITURA DA NF-e COMPLETA
# ============================================================================

def processar_arquivo(caminho_arquivo):
    """
    Lê um XML completo e retorna:
        (linha_nf, lista_de_linhas_produto)

    Retorna:
        (None, [])
    quando não for uma NF-e completa.
    """

    try:
        root = etree.parse(caminho_arquivo).getroot()
    except (etree.XMLSyntaxError, OSError) as e:
        logger.warning(
            f"Ignorando {os.path.basename(caminho_arquivo)}: "
            f"XML inválido/ilegível ({e})"
        )
        return None, []

    inf_nfe = obter_inf_nfe(root)

    if inf_nfe is None:
        return None, []

    ide = inf_nfe.find("ns:ide", NS)
    emit = inf_nfe.find("ns:emit", NS)
    total_icms = inf_nfe.find(
        "ns:total/ns:ICMSTot",
        NS,
    )
    cobr = inf_nfe.find(
        "ns:cobr",
        NS,
    )
    inf_adic = inf_nfe.find(
        "ns:infAdic",
        NS,
    )

    chave = (
        inf_nfe.get("Id", "")
        .replace("NFe", "")
        .strip()
    )

    n_nf = texto(ide, "ns:nNF")
    dh_emi = data_da_string(
        texto(ide, "ns:dhEmi")
    )

    fornecedor = texto(
        emit,
        "ns:xNome",
    )

    cnpj_fornecedor = texto(
        emit,
        "ns:CNPJ",
    )

    valor_total = numero(
        texto(total_icms, "ns:vNF")
    )

    dados_adicionais = (
        texto(inf_adic, "ns:infCpl")
        or ""
    )

    # Parcelas / duplicatas.
    parcelas = []
    if cobr is not None:
        for dup in cobr.findall(
            "ns:dup",
            NS,
        ):
            parcelas.append(
                {
                    "numero": texto(
                        dup,
                        "ns:nDup",
                    ),
                    "vencimento": data_da_string(
                        texto(
                            dup,
                            "ns:dVenc",
                        )
                    ),
                    "valor": numero(
                        texto(
                            dup,
                            "ns:vDup",
                        )
                    ),
                }
            )

    n_parcelas = len(parcelas)

    valores_parcelas = "; ".join(
        f"{p['valor']:.2f}"
        for p in parcelas
        if p["valor"] is not None
    )

    datas_parcelas = "; ".join(
        p["vencimento"].strftime("%d/%m/%Y")
        for p in parcelas
        if p["vencimento"] is not None
    )

    linha_nf = {
        "Chave de Acesso": chave,
        "NF": n_nf,
        "Data de Emissao": dh_emi,
        "Fornecedor": fornecedor,
        "CNPJ Fornecedor": cnpj_fornecedor,
        "Valor Total": valor_total,
        "N de Parcelas": n_parcelas,
        "Valor da(s) Parcela(s)": valores_parcelas,
        "Datas de Pagamento": datas_parcelas,
        "Dados Adicionais": dados_adicionais,
        "Arquivo": os.path.basename(caminho_arquivo),
    }

    linhas_produtos = []

    for det in inf_nfe.findall(
        "ns:det",
        NS,
    ):
        prod = det.find(
            "ns:prod",
            NS,
        )

        imposto = det.find(
            "ns:imposto",
            NS,
        )

        icms_grp = (
            imposto.find("ns:ICMS", NS)
            if imposto is not None
            else None
        )

        ipi_grp = (
            imposto.find("ns:IPI", NS)
            if imposto is not None
            else None
        )

        pis_grp = (
            imposto.find("ns:PIS", NS)
            if imposto is not None
            else None
        )

        cofins_grp = (
            imposto.find("ns:COFINS", NS)
            if imposto is not None
            else None
        )

        ibscbs_grp = (
            imposto.find("ns:IBSCBS", NS)
            if imposto is not None
            else None
        )

        # Busca genérica dentro dos grupos de imposto.
        v_icms = (
            numero(
                texto(
                    icms_grp,
                    ".//ns:vICMS",
                )
            )
            if icms_grp is not None
            else None
        )

        v_icms_st = (
            numero(
                texto(
                    icms_grp,
                    ".//ns:vICMSST",
                )
            )
            if icms_grp is not None
            else None
        )

        v_ipi = (
            numero(
                texto(
                    ipi_grp,
                    ".//ns:vIPI",
                )
            )
            if ipi_grp is not None
            else None
        )

        v_pis = (
            numero(
                texto(
                    pis_grp,
                    ".//ns:vPIS",
                )
            )
            if pis_grp is not None
            else None
        )

        v_cofins = (
            numero(
                texto(
                    cofins_grp,
                    ".//ns:vCOFINS",
                )
            )
            if cofins_grp is not None
            else None
        )

        v_ibs = (
            numero(
                texto(
                    ibscbs_grp,
                    ".//ns:vIBS",
                )
            )
            if ibscbs_grp is not None
            else None
        )

        v_cbs = (
            numero(
                texto(
                    ibscbs_grp,
                    ".//ns:vCBS",
                )
            )
            if ibscbs_grp is not None
            else None
        )

        linhas_produtos.append(
            {
                "Chave de Acesso": chave,
                "NF": n_nf,
                "Data de Emissao": dh_emi,
                "Cod Produto": texto(
                    prod,
                    "ns:cProd",
                ),
                "Nome do Produto": texto(
                    prod,
                    "ns:xProd",
                ),
                "NCM": texto(
                    prod,
                    "ns:NCM",
                ),
                "Quantidade": numero(
                    texto(
                        prod,
                        "ns:qCom",
                    )
                ),
                "Valor Unitario": numero(
                    texto(prod, "ns:vUnCom") or texto(prod, "ns:vUnTrib")
                ),
                "Valor Total Item": numero(
                    texto(
                        prod,
                        "ns:vProd",
                    )
                ),
                "ICMS": v_icms,
                "ICMS ST": v_icms_st,
                "IPI": v_ipi,
                "PIS": v_pis,
                "COFINS": v_cofins,
                "IBS": v_ibs,
                "CBS": v_cbs,
            }
        )

    return linha_nf, linhas_produtos


# ============================================================================
# RENOMEAÇÃO DOS XMLs COMPLETOS
# ============================================================================

def xml_e_completo(caminho: str) -> bool:
    try:
        xml_bytes = Path(caminho).read_bytes()
        return eh_nfe_completa(xml_bytes)
    except Exception:
        return False


def nome_xml_padrao(linha_nf: dict) -> str:
    data_emi = linha_nf.get("Data de Emissao")
    fornecedor = limpar_nome_arquivo(
        linha_nf.get("Fornecedor") or "SEM_RAZAO_SOCIAL"
    )
    n_nf = limpar_nome_arquivo(
        linha_nf.get("NF") or "SEM_NUMERO"
    )

    if isinstance(data_emi, date):
        data_texto = data_emi.strftime("%Y-%m-%d")
    else:
        data_texto = "SEM_DATA"

    return (
        f"{data_texto}_{fornecedor}_{n_nf}.xml"
    )


def renomear_xml_completo(
    caminho_atual: str,
    linha_nf: dict,
) -> str:

    pasta = os.path.dirname(caminho_atual)
    nome_novo = nome_xml_padrao(linha_nf)
    caminho_novo = os.path.join(
        pasta,
        nome_novo,
    )

    if os.path.abspath(caminho_atual) == os.path.abspath(caminho_novo):
        return caminho_novo

    # Se o destino já existe, não sobrescreve.
    if os.path.exists(caminho_novo):
        # Se o destino for a mesma NF pela chave, mantém o existente.
        try:
            linha_destino, _ = processar_arquivo(
                caminho_novo
            )

            if (
                linha_destino
                and linha_destino.get("Chave de Acesso")
                == linha_nf.get("Chave de Acesso")
            ):
                logger.info(
                    f"  XML já está renomeado: {nome_novo}"
                )

                # O arquivo atual pode ser um duplicado.
                if os.path.abspath(caminho_atual) != os.path.abspath(caminho_novo):
                    logger.warning(
                        f"  Duplicado mantido sem sobrescrever: "
                        f"{os.path.basename(caminho_atual)}"
                    )

                return caminho_novo

        except Exception:
            pass

        # Colisão de nome: acrescenta a chave para manter os dois arquivos.
        chave = linha_nf.get("Chave de Acesso") or "SEM_CHAVE"
        caminho_novo = os.path.join(
            pasta,
            (
                f"{os.path.splitext(nome_novo)[0]}"
                f"_{limpar_nome_arquivo(chave)}.xml"
            ),
        )

    try:
        os.replace(
            caminho_atual,
            caminho_novo,
        )

        logger.info(
            f"  XML renomeado: "
            f"{os.path.basename(caminho_atual)} -> "
            f"{os.path.basename(caminho_novo)}"
        )

        return caminho_novo

    except OSError as e:
        logger.error(
            f"  Não foi possível renomear "
            f"{caminho_atual}: {e}"
        )
        return caminho_atual


def renomear_todos_xml_completos(pasta: str):
    """
    Renomeia XMLs completos encontrados na pasta, inclusive os antigos.
    Respostas DFe, resNFe e eventos não entram.
    """

    logger.info("=" * 60)
    logger.info("PADRONIZANDO NOMES DOS XMLs COMPLETOS")
    logger.info("=" * 60)

    caminhos = sorted(
        glob.glob(
            os.path.join(
                pasta,
                "**",
                "*.xml",
            ),
            recursive=True,
        )
    )

    total = 0

    for caminho in caminhos:
        if not xml_e_completo(caminho):
            continue

        linha_nf, _ = processar_arquivo(caminho)

        if linha_nf is None:
            continue

        renomear_xml_completo(
            caminho,
            linha_nf,
        )

        total += 1

    logger.info(
        f"Total de XMLs completos verificados para "
        f"padronização: {total}"
    )


# ============================================================================
# COLETA SOMENTE DAS NFs AINDA NÃO PLANILHADAS
# ============================================================================

def coletar_novas_nfs(
    pasta_xml: str,
    planilhadas: dict,
):
    caminhos = sorted(
        glob.glob(
            os.path.join(
                pasta_xml,
                "**",
                "*.xml",
            ),
            recursive=True,
        )
    )

    logger.info(
        f"Encontrados {len(caminhos)} XML(s) na pasta."
    )

    linhas_nfs = []
    linhas_produtos = []

    chaves_vistas_nesta_execucao = set()

    for caminho in caminhos:
        linha_nf, produtos = processar_arquivo(
            caminho
        )

        if linha_nf is None:
            continue

        chave = linha_nf.get(
            "Chave de Acesso"
        )

        if not chave:
            logger.warning(
                f"NF sem chave de acesso: "
                f"{os.path.basename(caminho)}. "
                "Não será incluída no controle incremental."
            )
            continue

        if chave in planilhadas:
            logger.info(
                f"  NF {linha_nf.get('NF')} "
                f"({chave}) já consta no log de planilhadas. "
                "Pulando."
            )
            continue

        if chave in chaves_vistas_nesta_execucao:
            logger.info(
                f"  Chave {chave} duplicada nesta execução. "
                "Pulando."
            )
            continue

        chaves_vistas_nesta_execucao.add(chave)

        linhas_nfs.append(linha_nf)
        linhas_produtos.extend(produtos)

        logger.info(
            f"  NOVA NF encontrada: "
            f"{linha_nf.get('NF')} | {chave} | "
            f"{linha_nf.get('Fornecedor')}"
        )

    logger.info(
        f"Novas NFs para o Excel: {len(linhas_nfs)} | "
        f"novos itens: {len(linhas_produtos)}"
    )

    return linhas_nfs, linhas_produtos


# ============================================================================
# EXCEL
# ============================================================================

COLUNAS_NFS = [
    "Chave de Acesso",
    "NF",
    "Data de Emissao",
    "Fornecedor",
    "CNPJ Fornecedor",
    "Valor Total",
    "N de Parcelas",
    "Valor da(s) Parcela(s)",
    "Datas de Pagamento",
    "Dados Adicionais",
    "Arquivo",
]

COLUNAS_PRODUTOS = [
    "Chave de Acesso",
    "NF",
    "Data de Emissao",
    "Cod Produto",
    "Nome do Produto",
    "NCM",
    "Quantidade",
    "Valor Unitario",
    "Valor Total Item",
    "ICMS",
    "ICMS ST",
    "IPI",
    "PIS",
    "COFINS",
    "IBS",
    "CBS",
]


def escrever_aba(
    ws,
    colunas,
    linhas,
):
    ws.append(colunas)

    for celula in ws[1]:
        celula.font = Font(bold=True)
        celula.alignment = Alignment(
            horizontal="center"
        )

    for linha in linhas:
        ws.append(
            [
                linha.get(col)
                for col in colunas
            ]
        )

    # Ajuste das larguras.
    for idx, col in enumerate(
        colunas,
        start=1,
    ):
        letra = get_column_letter(idx)
        maior_largura = len(col)

        for linha in linhas:
            valor = linha.get(col)

            if isinstance(valor, date):
                maior_largura = max(
                    maior_largura,
                    10,
                )
            elif valor is not None:
                maior_largura = max(
                    maior_largura,
                    len(str(valor)),
                )

        ws.column_dimensions[
            letra
        ].width = min(
            maior_largura + 2,
            50,
        )

    # Formatação de datas e números.
    for row in ws.iter_rows(
        min_row=2
    ):
        for cell in row:
            if isinstance(
                cell.value,
                date,
            ):
                cell.number_format = "DD/MM/YYYY"

    # Formato monetário para colunas conhecidas.
    for nome_coluna in [
        "Valor Total",
        "Valor Unitario",
        "Valor Total Item",
        "ICMS",
        "ICMS ST",
        "IPI",
        "PIS",
        "COFINS",
        "IBS",
        "CBS",
    ]:
        if nome_coluna not in colunas:
            continue

        idx = colunas.index(
            nome_coluna
        ) + 1

        for cell in ws.iter_rows(
            min_row=2,
            min_col=idx,
            max_col=idx,
        ):
            cell[0].number_format = '#,##0.00'

    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions


def gerar_xlsx(
    linhas_nfs,
    linhas_produtos,
    caminho_saida,
):
    if not OPENPYXL_DISPONIVEL:
        raise RuntimeError(
            "openpyxl não está instalado. "
            "Rode: pip install openpyxl"
        )

    wb = Workbook()

    ws_nfs = wb.active
    ws_nfs.title = "Lista de NFs"

    escrever_aba(
        ws_nfs,
        COLUNAS_NFS,
        linhas_nfs,
    )

    ws_produtos = wb.create_sheet(
        "Lista de Produtos"
    )

    escrever_aba(
        ws_produtos,
        COLUNAS_PRODUTOS,
        linhas_produtos,
    )

    wb.save(caminho_saida)

    logger.info(
        f"Planilha salva em: {caminho_saida}"
    )


def gerar_csv(
    linhas,
    colunas,
    caminho_saida,
):
    with open(
        caminho_saida,
        "w",
        newline="",
        encoding="utf-8-sig",
    ) as f:
        writer = csv.DictWriter(
            f,
            fieldnames=colunas,
            delimiter=";",
        )

        writer.writeheader()

        for linha in linhas:
            linha_formatada = {}

            for col in colunas:
                valor = linha.get(col)

                if isinstance(
                    valor,
                    date,
                ):
                    valor = valor.strftime(
                        "%d/%m/%Y"
                    )

                linha_formatada[col] = (
                    valor
                    if valor is not None
                    else ""
                )

            writer.writerow(
                linha_formatada
            )


# ============================================================================
# NOME DO RELATÓRIO
# ============================================================================

def nome_relatorio_por_datas(
    linhas_nfs,
):
    datas = sorted(
        {
            linha.get("Data de Emissao")
            for linha in linhas_nfs
            if isinstance(
                linha.get("Data de Emissao"),
                date,
            )
        }
    )

    if not datas:
        return "relatorio_nfe_sem_data.xlsx"

    if len(datas) == 1:
        sufixo = datas[0].strftime(
            "%Y-%m-%d"
        )
    else:
        sufixo = (
            f"{datas[0].strftime('%Y-%m-%d')}"
            f"_a_"
            f"{datas[-1].strftime('%Y-%m-%d')}"
        )

    return f"relatorio_nfe_{sufixo}.xlsx"


# ============================================================================
# MARCAÇÃO DO LOG DE PLANILHADAS
# ============================================================================

def registrar_planilhadas(
    planilhadas: dict,
    linhas_nfs,
    nome_relatorio: str,
):
    agora = datetime.now().isoformat()

    for linha in linhas_nfs:
        chave = linha.get(
            "Chave de Acesso"
        )

        if not chave:
            continue

        data_emi = linha.get(
            "Data de Emissao"
        )

        planilhadas[chave] = {
            "data_planilhamento": agora,
            "data_emissao": (
                data_emi.isoformat()
                if isinstance(
                    data_emi,
                    date,
                )
                else None
            ),
            "nf": linha.get("NF"),
            "fornecedor": linha.get(
                "Fornecedor"
            ),
            "arquivo_xml": linha.get(
                "Arquivo"
            ),
            "relatorio": nome_relatorio,
        }

    salvar_planilhadas(
        planilhadas
    )


# ============================================================================
# PROCESSO PRINCIPAL DO RELATÓRIO
# ============================================================================

def gerar_relatorio_incremental():
    logger.info("=" * 60)
    logger.info(
        "GERAÇÃO DO RELATÓRIO INCREMENTAL"
    )
    logger.info("=" * 60)

    criar_pasta(PASTA_SAIDA)

    planilhadas = carregar_planilhadas()

    logger.info(
        f"Chaves já planilhadas no histórico: "
        f"{len(planilhadas)}"
    )

    # Primeiro garante que os XMLs completos tenham o nome padronizado.
    renomear_todos_xml_completos(
        PASTA_DOWNLOAD
    )

    # Depois coleta somente as NFs que ainda não estão no histórico.
    linhas_nfs, linhas_produtos = coletar_novas_nfs(
        PASTA_DOWNLOAD,
        planilhadas,
    )

    if not linhas_nfs:
        logger.info(
            "Nenhuma NF nova para planilhar."
        )
        return

    nome_relatorio = nome_relatorio_por_datas(
        linhas_nfs
    )

    caminho_saida = os.path.join(
        PASTA_SAIDA,
        nome_relatorio,
    )

    # Se por algum motivo já existir um relatório com esse nome,
    # não sobrescreve. Cria uma versão numerada.
    if os.path.exists(caminho_saida):
        base, extensao = os.path.splitext(
            caminho_saida
        )

        contador = 2

        while os.path.exists(
            f"{base}_v{contador}{extensao}"
        ):
            contador += 1

        caminho_saida = (
            f"{base}_v{contador}{extensao}"
        )

        nome_relatorio = os.path.basename(
            caminho_saida
        )

    # O log só é atualizado depois deste save.
    gerar_xlsx(
        linhas_nfs,
        linhas_produtos,
        caminho_saida,
    )

    registrar_planilhadas(
        planilhadas,
        linhas_nfs,
        nome_relatorio,
    )

    logger.info(
        f"Histórico atualizado: "
        f"{ARQUIVO_PLANILHADAS}"
    )

    logger.info(
        f"Relatório novo: {caminho_saida}"
    )


# ============================================================================
# FLUXO INTEGRADO
# ============================================================================

def validar_estado_fiscal_manual():
    """Confere históricos obrigatórios sem rede e sem redefinir o NSU.

    Os arquivos de controle são LOCAIS, não devem ir para o GitHub.
    A presença dos históricos antigos impede o recomeço silencioso em 0
    caso PASTA_PROJETO_NFE aponte para a pasta errada.
    """
    if os.environ.get("SEFAZ_CONSULTA_MANUAL_HABILITADA", "").strip() != "1":
        raise RuntimeError(
            "Consulta fiscal manual bloqueada. Configure "
            "SEFAZ_CONSULTA_MANUAL_HABILITADA=1 na execução do PyCharm."
        )
    if os.environ.get("SEFAZ_AMBIENTE", "").strip().lower() != "producao":
        raise RuntimeError(
            "Informe SEFAZ_AMBIENTE=producao explicitamente, pois os históricos "
            "fornecidos são da SEFAZ de produção. Homologação exige históricos separados."
        )
    if not CNPJ or len(CNPJ) != 14 or not CNPJ.isdigit():
        raise RuntimeError("CNPJ_DESTINATARIO inválido ou ausente.")
    if not CERTIFICADO_PFX or not Path(CERTIFICADO_PFX).is_file():
        raise RuntimeError("CERTIFICADO_PFX não encontrado.")
    if not SENHA_CERTIFICADO:
        raise RuntimeError("SENHA_CERTIFICADO ausente. Nunca grave a senha no código.")

    cnpj_certificado = extrair_cnpj_do_certificado(
        CERTIFICADO_PFX, SENHA_CERTIFICADO
    )
    if not cnpj_certificado or cnpj_certificado != CNPJ:
        raise RuntimeError(
            "CNPJ do certificado não confere com CNPJ_DESTINATARIO "
            "ou certificado ilegível. Consulta fiscal não iniciada."
        )

    estados = {}
    for descricao, arquivo in (
        ("NSU", ARQUIVO_NSU),
        ("manifestações", ARQUIVO_MANIFESTADAS),
        ("relatórios Excel", ARQUIVO_PLANILHADAS),
    ):
        caminho = Path(arquivo)
        if not caminho.is_file():
            raise RuntimeError(
                f"Histórico obrigatório de {descricao} ausente em {caminho}. "
                "Confira PASTA_PROJETO_NFE antes de consultar a SEFAZ."
            )
        try:
            dados = json.loads(caminho.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise RuntimeError(f"Histórico de {descricao} ilegível: {caminho}") from exc
        if not isinstance(dados, dict):
            raise RuntimeError(f"Histórico de {descricao} precisa ser objeto JSON.")
        estados[descricao] = dados

    numero_nsu = estados["NSU"].get("ultimo_nsu")
    if (isinstance(numero_nsu, bool) or
            not str(numero_nsu).isdigit() or int(numero_nsu) < 0):
        raise RuntimeError("Checkpoint NSU inválido. Não reiniciar a consulta em zero.")
    if not estados["manifestações"] or not estados["relatórios Excel"]:
        raise RuntimeError(
            "Históricos de manifestações ou relatórios vazios. "
            "Confira se está usando a pasta original antes de prosseguir."
        )
    for tipo in ("manifestações", "relatórios Excel"):
        chaves_invalidas = [
            chave for chave in estados[tipo]
            if not isinstance(chave, str) or not re.fullmatch(r"\d{44}", chave)
        ]
        if chaves_invalidas:
            raise RuntimeError(f"Histórico de {tipo} contém chaves fiscais inválidas.")

    # Não duplicar o checkpoint para uma nova pasta sem conservar o restante
    # dos controles. Não manipular a agenda: uma execução manual por dia basta.
    from nsu_guard import verificar_intervalo
    verificar_intervalo(ARQUIVO_GUARDA_NSU)
    logger.info(
        "Históricos fiscais preservados: NSU=%s, manifestações=%s, Excel=%s",
        int(numero_nsu), len(estados["manifestações"]), len(estados["relatórios Excel"]),
    )
    return {
        "ultimo_nsu": int(numero_nsu),
        "manifestacoes_registradas": len(estados["manifestações"]),
        "nfs_relatorios": len(estados["relatórios Excel"]),
    }


def main(somente_drive=False, somente_planilha=False, somente_google=False,
         somente_diagnostico_nsu=False, atualizacao_manual=False):
    global HOMOLOGACAO, INTEGRACAO_SEFAZ_HABILITADA

    if atualizacao_manual:
        # O comando sem argumentos continua incapaz de chamar a SEFAZ.
        # O ambiente fiscal original era PRODUÇÃO, não homologação.
        validar_estado_fiscal_manual()
        modo_anterior = HOMOLOGACAO
        try:
            HOMOLOGACAO = False
            INTEGRACAO_SEFAZ_HABILITADA = True
            return _executar_fluxo_fiscal()
        finally:
            INTEGRACAO_SEFAZ_HABILITADA = False
            HOMOLOGACAO = modo_anterior

    if somente_diagnostico_nsu:
        from nsu_guard import diagnosticar
        resultado = diagnosticar(
            ARQUIVO_NSU, ARQUIVO_GUARDA_NSU, INTEGRACAO_SEFAZ_HABILITADA,
            CNPJ, CERTIFICADO_PFX, SENHA_CERTIFICADO,
        )
        logger.info("Diagnóstico local NSU (SEM CONSULTA SEFAZ): %s", resultado)
        return resultado

    if somente_google:
        # Modo único de ensaio: upload de XMLs locais seguido do registro no Sheets.
        from pipeline_google import sincronizar_google
        resumo = sincronizar_google(
            PASTA_DOWNLOAD, eh_nfe_completa, extrair_chave_acesso, processar_arquivo,
        )
        logger.info("Sincronização unificada Google (XMLs locais): %s", resumo)
        return resumo

    if somente_planilha:
        # Sincronização de XMLs locais, independente da consulta SEFAZ.
        from sheets_sync import sincronizar_xmls_planilha
        resumo_sheets = sincronizar_xmls_planilha(PASTA_DOWNLOAD, processar_arquivo)
        logger.info("Sincronização Sheets (XMLs locais): %s", resumo_sheets)
        return resumo_sheets

    if somente_drive:
        # Caminho independente para validar o envio de XMLs locais,
        # mesmo com consultas e manifestações à SEFAZ bloqueadas.
        from drive_upload import sincronizar_xmls_drive
        resumo_drive = sincronizar_xmls_drive(
            PASTA_DOWNLOAD, eh_nfe_completa, extrair_chave_acesso,
        )
        logger.info("Sincronização Drive (XMLs locais): %s", resumo_drive)
        return resumo_drive

    if not INTEGRACAO_SEFAZ_HABILITADA:
        logger.warning(
            "SEFAZ BLOQUEADA por padrão. Para a rotina fiscal diária, "
            "use --atualizar-nfe com opt-in explícito."
        )
        return


def _executar_fluxo_fiscal():
    """Rotina fiscal pré-existente, acionada só mediante comando manual."""
    logger.info("=" * 70)
    logger.info(
        "FLUXO INTEGRADO NF-e - INÍCIO"
    )
    logger.info("=" * 70)

    logger.info(
        f"CNPJ: {CNPJ}"
    )

    logger.info(
        f"UF do autor: {UF.upper()}"
    )

    logger.info(
        f"Ambiente: "
        f"{'HOMOLOGAÇÃO' if HOMOLOGACAO else 'PRODUÇÃO'}"
    )

    logger.info(
        f"Certificado: {CERTIFICADO_PFX}"
    )

    logger.info(
        f"Download XML: {PASTA_DOWNLOAD}"
    )

    logger.info(
        f"Saída Excel: {PASTA_SAIDA}"
    )

    if not CNPJ or len(CNPJ) != 14 or not CNPJ.isdigit():
        logger.error("CNPJ_DESTINATARIO inválido ou ausente. Encerrando.")
        return

    if not validar_certificado():
        logger.error(
            "Certificado/credencial inválido. Encerrando."
        )
        return

    criar_pasta(
        PASTA_DOWNLOAD
    )

    criar_pasta(
        PASTA_SAIDA
    )

    try:
        from sefaz_tls import criar_comunicacao_sefaz_tls
        con = criar_comunicacao_sefaz_tls(
            UF,
            CERTIFICADO_PFX,
            SENHA_CERTIFICADO,
            HOMOLOGACAO,
        )
        logger.info("Transporte SEFAZ: validação HTTPS do servidor habilitada.")
    except Exception as e:
        logger.exception("Erro ao preparar transporte HTTPS seguro da SEFAZ: %s", e)
        raise RuntimeError("Não foi possível preparar conexão segura com a SEFAZ.") from e

    # ------------------------------------------------------------------------
    # ETAPA 1 - Buscar documentos novos por NSU.
    # ------------------------------------------------------------------------

    nsu_inicial = carregar_ultimo_nsu()

    try:
        proximo_nsu = consultar_dfe_ambiente_nacional(
            con=con,
            cnpj=CNPJ,
            nsu_inicial=nsu_inicial,
            pasta=PASTA_DOWNLOAD,
        )

        if proximo_nsu is None or int(proximo_nsu) < nsu_inicial:
            raise RuntimeError(
                "Resposta SEFAZ recuou o NSU. Checkpoint mantido para revisão."
            )

        # A rotina de paginação já gravou cada NSU após salvar seus XMLs.
        # Só gravar aqui se um retorno terminal, como 137, tiver avançado o
        # checkpoint sem passar pelo bloco de persistência por página.
        persistido = carregar_ultimo_nsu()
        if int(proximo_nsu) < persistido:
            raise RuntimeError(
                "Checkpoint em disco está à frente do retorno SEFAZ; não retroceder."
            )
        if int(proximo_nsu) > persistido:
            salvar_ultimo_nsu(int(proximo_nsu))

    except Exception as e:
        logger.exception("Falha na consulta DFe: %s", e)
        raise  # Sem continuar para manifestação/Google após falha fiscal.

    # ------------------------------------------------------------------------
    # ETAPA 2 - Completar resNFe -> XML completo.
    # ------------------------------------------------------------------------

    try:
        completar_notas_pendentes(
            con,
            CNPJ,
            PASTA_DOWNLOAD,
        )

    except Exception as e:
        logger.exception(
            f"Falha ao completar notas pendentes: {e}"
        )

    # ------------------------------------------------------------------------
    # ETAPA 3 - Renomear completos + gerar Excel somente das novas.
    # ------------------------------------------------------------------------

    try:
        gerar_relatorio_incremental()

    except Exception as e:
        logger.exception(
            f"Falha na geração do relatório: {e}"
        )

    # ETAPAS 4+5 - O pipeline coordenado vem após a coleta de XMLs.
    # Ambos habilitados: publica Drive e então Sheets; conflito no Drive
    # bloqueia Sheets. Só um habilitado: mantém a operação independente.
    from drive_upload import integracao_drive_habilitada
    from sheets_sync import integracao_sheets_habilitada

    if integracao_drive_habilitada() and integracao_sheets_habilitada():
        try:
            from pipeline_google import sincronizar_google
            resumo_google = sincronizar_google(
                PASTA_DOWNLOAD, eh_nfe_completa, extrair_chave_acesso, processar_arquivo,
            )
            logger.info("Sincronização Google (Drive + Sheets): %s", resumo_google)
            if resumo_google["status"] not in ("SINCRONIZADO", "SEM_NOVIDADES", "PARCIAL"):
                logger.error("Integrações Google com pendências: %s", resumo_google)
        except Exception as e:
            logger.exception("Falha no pipeline integrado Google: %s", e)
    else:
        if integracao_drive_habilitada():
            try:
                from drive_upload import sincronizar_xmls_drive
                resumo_drive = sincronizar_xmls_drive(
                    PASTA_DOWNLOAD, eh_nfe_completa, extrair_chave_acesso,
                )
                logger.info("Sincronização Drive: %s", resumo_drive)
            except Exception as e:
                logger.exception("Falha na sincronização com Google Drive: %s", e)
        if integracao_sheets_habilitada():
            try:
                from sheets_sync import sincronizar_xmls_planilha
                resumo_sheets = sincronizar_xmls_planilha(PASTA_DOWNLOAD, processar_arquivo)
                logger.info("Sincronização Sheets: %s", resumo_sheets)
            except Exception as e:
                logger.exception("Falha na sincronização incremental Sheets: %s", e)

    logger.info("=" * 70)
    logger.info(
        "FLUXO INTEGRADO NF-e - FIM"
    )
    logger.info(
        f"XMLs: {os.path.abspath(PASTA_DOWNLOAD)}"
    )
    logger.info(
        f"Relatórios: {os.path.abspath(PASTA_SAIDA)}"
    )
    logger.info("=" * 70)


if __name__ == "__main__":
    if sys.argv[1:] == ["--sincronizar-drive"]:
        resultado = main(somente_drive=True)
        if resultado.get("status") == "BLOQUEADO":
            raise SystemExit(2)
    elif sys.argv[1:] == ["--sincronizar-planilha"]:
        resultado = main(somente_planilha=True)
        if resultado.get("status") == "BLOQUEADO":
            raise SystemExit(2)
    elif sys.argv[1:] == ["--sincronizar-google"]:
        resultado = main(somente_google=True)
        if resultado.get("status") not in ("SINCRONIZADO", "SEM_NOVIDADES", "PARCIAL"):
            raise SystemExit(2)
    elif sys.argv[1:] == ["--diagnosticar-nsu"]:
        main(somente_diagnostico_nsu=True)
    elif sys.argv[1:] == ["--atualizar-nfe"]:
        main(atualizacao_manual=True)
    elif len(sys.argv) == 1:
        main()
    else:
        raise SystemExit(
            "Uso: python fluxo_nfe_integrado.py "
            "[--sincronizar-drive | --sincronizar-planilha | "
            "--sincronizar-google | --diagnosticar-nsu | --atualizar-nfe]"
        )
