"""Atualização incremental e opt-in das abas NFs, Pagamentos e Produtos.

Os dados de origem permanecem no computador. Nenhuma rede é acessada
quando GOOGLE_SHEETS_SYNC_HABILITADO não for explicitamente ativado.
"""

import hashlib
import logging
import os
import re
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from xml.etree import ElementTree as ET

logger = logging.getLogger(__name__)

PLANILHA_PADRAO_ID = "1uV-q7QC68hNtILrL189iZ8bmbCguOmKkTt6ircYuQfs"
SCOPES = ["https://www.googleapis.com/auth/spreadsheets"]
NFE_NS = {"n": "http://www.portalfiscal.inf.br/nfe"}
ORIGEM = "Importação SEFAZ (Python)"
EPOCA_SHEETS = date(1899, 12, 30)

CABECALHOS = {
    "NFs": [
        "Emissão", "NF", "Fornecedor", "CNPJ do fornecedor",
        "Valor total da NF", "Parcelas", "Chave de acesso",
        "Dados adicionais", "Arquivo XML", "Relatório de origem",
    ],
    "Pagamentos": [
        "Vencimento", "NF", "Fornecedor", "Parcela", "Valor da parcela",
        "Emissão da NF", "CNPJ do fornecedor", "Chave de acesso",
        "Relatório de origem",
    ],
    "Produtos": [
        "Emissão", "NF", "Fornecedor", "CNPJ do fornecedor",
        "Código do produto", "Descrição do produto", "NCM",
        "Quantidade", "Valor unitário", "Valor total do item",
        "ICMS", "ICMS ST", "IPI", "PIS", "COFINS", "IBS", "CBS",
        "Nº do item no XML", "ID do item da NF", "Chave de acesso",
        "Relatório de origem",
    ],
}

DATAS = {
    "NFs": {0},
    "Pagamentos": {0, 5},
    "Produtos": {0},
}
MOEDAS = {
    "NFs": {4},
    "Pagamentos": {4},
    "Produtos": set(range(8, 17)),
}
NUMEROS = {
    "NFs": {5},
    "Pagamentos": {3},
    "Produtos": {7, 17},
}

def integracao_sheets_habilitada():
    return os.environ.get("GOOGLE_SHEETS_SYNC_HABILITADO", "").strip().lower() in (
        "1", "true", "sim",
    )


def _validar_id(id_planilha):
    if not re.fullmatch(r"[A-Za-z0-9_-]{15,128}", id_planilha or ""):
        raise ValueError("GOOGLE_SHEETS_SPREADSHEET_ID inválido")


@contextmanager
def _bloqueio_local(pasta):
    caminho = pasta / ".sheets_sync.lock"
    try:
        fd = os.open(caminho, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as exc:
        raise RuntimeError("Outra sincronização local está ativa: " + str(caminho)) from exc
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as arq:
            arq.write(str(os.getpid()))
        yield
    finally:
        caminho.unlink(missing_ok=True)


def _sha256(caminho):
    digest = hashlib.sha256()
    with caminho.open("rb") as arquivo:
        for bloco in iter(lambda: arquivo.read(1024 * 1024), b""):
            digest.update(bloco)
    return digest.hexdigest()


def _dados_xml(caminho, linha_nf, produtos):
    """Extrai parcelas e nItem real sem alterar o contrato do parser Excel."""
    raiz = ET.parse(str(caminho)).getroot()
    inf_nfe = raiz.find(".//n:infNFe", NFE_NS)
    if inf_nfe is None and raiz.tag.endswith("}infNFe"):
        inf_nfe = raiz
    if inf_nfe is None:
        raise ValueError("NF-e completa sem infNFe: " + caminho.name)

    chave = linha_nf["Chave de Acesso"]
    n_nf = linha_nf.get("NF")
    emissao = linha_nf.get("Data de Emissao")
    fornecedor = linha_nf.get("Fornecedor")
    cnpj = linha_nf.get("CNPJ Fornecedor")

    pagamentos = []
    cobr = inf_nfe.find("n:cobr", NFE_NS)
    if cobr is not None:
        for indice, dup in enumerate(cobr.findall("n:dup", NFE_NS), start=1):
            numero_txt = (dup.findtext("n:nDup", default="", namespaces=NFE_NS) or "").strip()
            parcela = int(numero_txt) if numero_txt.isdigit() else (numero_txt or indice)
            venc_txt = (dup.findtext("n:dVenc", default="", namespaces=NFE_NS) or "").strip()
            vencimento = None
            if venc_txt:
                try:
                    vencimento = date.fromisoformat(venc_txt[:10])
                except ValueError:
                    raise ValueError("Vencimento de duplicata inválido em " + caminho.name)
            valor_txt = (dup.findtext("n:vDup", default="", namespaces=NFE_NS) or "").strip()
            valor = float(valor_txt) if valor_txt else None
            pagamentos.append([
                vencimento, n_nf, fornecedor, parcela, valor,
                emissao, cnpj, chave, ORIGEM,
            ])

    itens_xml = inf_nfe.findall("n:det", NFE_NS)
    if len(itens_xml) != len(produtos):
        raise ValueError("Número de itens XML divergente do parser: " + caminho.name)

    linhas_produtos = []
    itens_vistos = set()
    for indice, (det, produto) in enumerate(zip(itens_xml, produtos), start=1):
        item_txt = (det.get("nItem") or str(indice)).strip()
        if not item_txt.isdigit() or int(item_txt) in itens_vistos:
            raise ValueError("nItem inválido ou duplicado no XML: " + caminho.name)
        n_item = int(item_txt)
        itens_vistos.add(n_item)
        linhas_produtos.append([
            emissao, n_nf, fornecedor, cnpj,
            produto.get("Cod Produto"), produto.get("Nome do Produto"),
            produto.get("NCM"), produto.get("Quantidade"),
            produto.get("Valor Unitario"), produto.get("Valor Total Item"),
            produto.get("ICMS"), produto.get("ICMS ST"), produto.get("IPI"),
            produto.get("PIS"), produto.get("COFINS"), produto.get("IBS"),
            produto.get("CBS"), n_item, f"{chave}:{n_item}", chave, ORIGEM,
        ])

    nota = [
        emissao, n_nf, fornecedor, cnpj, linha_nf.get("Valor Total"),
        linha_nf.get("N de Parcelas"), chave,
        linha_nf.get("Dados Adicionais"), linha_nf.get("Arquivo"), ORIGEM,
    ]
    return {"NFs": [nota], "Pagamentos": pagamentos, "Produtos": linhas_produtos}


def _celula(valor, tab, indice):
    if isinstance(valor, date):
        entrada = {"numberValue": (valor - EPOCA_SHEETS).days}
        fmt = {"type": "DATE", "pattern": "dd/mm/yyyy"}
    elif indice in MOEDAS[tab]:
        entrada = {"numberValue": float(valor)} if valor is not None else None
        fmt = {"type": "NUMBER", "pattern": '"R$" #,##0.00'}
    elif indice in NUMEROS[tab]:
        entrada = {"numberValue": float(valor)} if valor is not None else None
        fmt = {"type": "NUMBER", "pattern": "#,##0.####"}
    else:
        entrada = {"stringValue": str(valor)} if valor is not None else None
        fmt = {"type": "TEXT", "pattern": "@"}
    celula = {"userEnteredFormat": {"numberFormat": fmt}}
    if entrada is not None:
        celula["userEnteredValue"] = entrada
    return celula


def _lista_para_rows(tab, linhas):
    return [
        {"values": [_celula(v, tab, i) for i, v in enumerate(linha)]}
        for linha in linhas
    ]


def _metadados_e_chaves(servico, planilha_id):
    obj = servico.spreadsheets()
    info = obj.get(
        spreadsheetId=planilha_id,
        fields="sheets(properties(sheetId,title))",
    ).execute(num_retries=2)
    ids = {
        item["properties"]["title"]: item["properties"]["sheetId"]
        for item in info.get("sheets", [])
    }
    if not set(CABECALHOS).issubset(ids):
        raise ValueError("Planilha de destino precisa das abas NFs, Pagamentos e Produtos")

    ranges = ["'NFs'!A1:J1", "'Pagamentos'!A1:I1", "'Produtos'!A1:U1", "'NFs'!G2:G"]
    resposta = obj.values().batchGet(
        spreadsheetId=planilha_id,
        ranges=ranges,
        valueRenderOption="FORMATTED_VALUE",
    ).execute(num_retries=2)
    valores = resposta.get("valueRanges", [])
    if len(valores) != 4:
        raise RuntimeError("Google Sheets não retornou todos os intervalos esperados")
    for indice, tab in enumerate(CABECALHOS):
        cabecalho = (valores[indice].get("values") or [[]])[0]
        if cabecalho != CABECALHOS[tab]:
            raise ValueError(f"Cabeçalho incompatível na aba {tab}. Nada foi gravado.")
    chaves = {
        str(linha[0]).strip()
        for linha in valores[3].get("values", [])
        if linha and re.fullmatch(r"\d{44}", str(linha[0]).strip())
    }
    return ids, chaves


def _sincronizar_com_servico(servico, pasta_xml, planilha_id, processar_arquivo, limite=50):
    """Lê estado remoto e acrescenta somente novas chaves, com escrita atômica."""
    _validar_id(planilha_id)
    pasta = Path(pasta_xml).resolve()
    if not pasta.is_dir():
        raise FileNotFoundError("Pasta local de XMLs não encontrada: " + str(pasta))
    if not isinstance(limite, int) or not 1 <= limite <= 500:
        raise ValueError("GOOGLE_SHEETS_MAX_NFS_POR_EXECUCAO deve estar entre 1 e 500")

    resultado = {
        "status": "SEM_NOVIDADES", "notas_incluidas": 0,
        "pagamentos_incluidos": 0, "produtos_incluidos": 0,
        "notas_ja_existentes": 0, "ignorados": 0,
        "conflitos_locais": 0, "pendentes_limite": 0,
    }

    with _bloqueio_local(pasta):
        ids, existentes = _metadados_e_chaves(servico, planilha_id)
        candidatos = {}
        conflitos = set()
        for caminho in sorted(pasta.rglob("*.xml")):
            if not caminho.is_file() or caminho.is_symlink():
                resultado["ignorados"] += 1
                continue
            linha_nf, produtos = processar_arquivo(str(caminho))
            if not linha_nf:
                resultado["ignorados"] += 1
                continue
            chave = str(linha_nf.get("Chave de Acesso") or "")
            if not re.fullmatch(r"\d{44}", chave):
                resultado["ignorados"] += 1
                continue
            if chave in existentes:
                # Uma chave gravada na aba NFs é a unidade transacional completa:
                # as três abas foram escritas em um único batchUpdate.
                resultado["notas_ja_existentes"] += 1
                continue
            digest = _sha256(caminho)
            if chave in candidatos and candidatos[chave][0] != digest:
                conflitos.add(chave)
            else:
                candidatos.setdefault(chave, (digest, caminho, linha_nf, produtos))

        resultado["conflitos_locais"] = len(conflitos)
        novas = {tab: [] for tab in CABECALHOS}
        chaves = [chave for chave in sorted(candidatos) if chave not in conflitos]
        resultado["pendentes_limite"] = max(0, len(chaves) - limite)
        for chave in chaves[:limite]:
            _, caminho, linha_nf, produtos = candidatos[chave]
            linhas = _dados_xml(caminho, linha_nf, produtos)
            for tab in CABECALHOS:
                novas[tab].extend(linhas[tab])

        if not novas["NFs"]:
            return resultado

        requisicoes = [
            {
                "appendCells": {
                    "sheetId": ids[tab],
                    "rows": _lista_para_rows(tab, novas[tab]),
                    "fields": "userEnteredValue,userEnteredFormat.numberFormat",
                }
            }
            for tab in CABECALHOS if novas[tab]
        ]
        # Um só batchUpdate para que NF, parcelas e itens tenham sucesso ou
        # falha juntos. Após falha de resposta, reexecute: a chave já gravada
        # evita reenvio, mesmo se o servidor gravou mas a resposta se perdeu.
        servico.spreadsheets().batchUpdate(
            spreadsheetId=planilha_id,
            body={"requests": requisicoes},
        ).execute(num_retries=0)
        resultado.update({
            "status": "SINCRONIZADO",
            "notas_incluidas": len(novas["NFs"]),
            "pagamentos_incluidos": len(novas["Pagamentos"]),
            "produtos_incluidos": len(novas["Produtos"]),
        })
    return resultado


def _criar_servico_oauth(caminho_cliente, caminho_token):
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    from google_auth_oauthlib.flow import InstalledAppFlow
    from googleapiclient.discovery import build

    if not Path(caminho_cliente).is_file():
        raise FileNotFoundError("JSON OAuth do Google não encontrado")
    token = Path(caminho_token)
    credenciais = None
    if token.is_file():
        credenciais = Credentials.from_authorized_user_file(str(token), SCOPES)
    if not credenciais or not credenciais.valid:
        if credenciais and credenciais.expired and credenciais.refresh_token:
            credenciais.refresh(Request())
        else:
            fluxo = InstalledAppFlow.from_client_secrets_file(caminho_cliente, SCOPES)
            credenciais = fluxo.run_local_server(port=0)
        token.parent.mkdir(parents=True, exist_ok=True)
        tmp = token.with_name(token.name + ".tmp")
        with tmp.open("w", encoding="utf-8") as arquivo:
            arquivo.write(credenciais.to_json())
        os.chmod(tmp, 0o600)
        os.replace(tmp, token)
    return build("sheets", "v4", credentials=credenciais, cache_discovery=False)


def sincronizar_xmls_planilha(pasta_xml, processar_arquivo):
    """Nenhuma chamada externa ocorre sem GOOGLE_SHEETS_SYNC_HABILITADO=1."""
    if not integracao_sheets_habilitada():
        logger.info("Google Sheets desativado. Configure GOOGLE_SHEETS_SYNC_HABILITADO=1.")
        return {"status": "BLOQUEADO", "notas_incluidas": 0}
    planilha_id = os.environ.get("GOOGLE_SHEETS_SPREADSHEET_ID") or PLANILHA_PADRAO_ID
    _validar_id(planilha_id)
    cliente = os.environ.get("GOOGLE_SHEETS_CLIENT_SECRET_JSON") or os.environ.get(
        "GOOGLE_DRIVE_CLIENT_SECRET_JSON", ""
    )
    if not cliente:
        raise ValueError("Defina GOOGLE_SHEETS_CLIENT_SECRET_JSON ou GOOGLE_DRIVE_CLIENT_SECRET_JSON")
    token = os.environ.get(
        "GOOGLE_SHEETS_TOKEN_JSON",
        str(Path(pasta_xml).resolve().parent / "google_sheets_token.json"),
    )
    limite = int(os.environ.get("GOOGLE_SHEETS_MAX_NFS_POR_EXECUCAO", "50"))
    servico = _criar_servico_oauth(cliente, token)
    return _sincronizar_com_servico(
        servico, pasta_xml, planilha_id, processar_arquivo, limite=limite,
    )
