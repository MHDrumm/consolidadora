"""Regressão do Sheets incremental: sem rede, conta Google ou SEFAZ."""
import importlib.util
import os
import sys
import tempfile
import types
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]

def carregar(nome, caminho):
    spec = importlib.util.spec_from_file_location(nome, ROOT / caminho)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo

sheets = carregar("sheets_sync", "sheets_sync.py")
nfe = carregar("fluxo_nfe_integrado_sheets_test", "fluxo_nfe_integrado.py")
CHAVE1 = "1" * 44
CHAVE2 = "2" * 44

def montar_xml(chave, com_parcela=True):
    duplicata = (
        '<cobr><dup><nDup>001</nDup><dVenc>2026-12-11</dVenc>'
        '<vDup>20.00</vDup></dup></cobr>'
        if com_parcela else ""
    )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">
<NFe><infNFe Id="NFe{chave}">
<ide><nNF>000123</nNF><dhEmi>2026-11-20T09:00:00-03:00</dhEmi></ide>
<emit><CNPJ>00123456000199</CNPJ><xNome>FORNECEDOR TESTE</xNome></emit>
<total><ICMSTot><vNF>20.00</vNF></ICMSTot></total>
{duplicata}
<det nItem="1"><prod>
<cProd>001.0001</cProd><xProd>PRODUTO TESTE</xProd><NCM>52071000</NCM>
<qCom>2.0000</qCom><vUnCom>10.00</vUnCom><vUnTrib>99.00</vUnTrib><vProd>20.00</vProd>
</prod><imposto><ICMS><ICMS00><vICMS>2.00</vICMS></ICMS00></ICMS></imposto></det>
</infNFe></NFe>
</nfeProc>""".encode("utf-8")


class Requisicao:
    def __init__(self, callback):
        self.callback = callback
    def execute(self, num_retries=0):
        return self.callback()


class ServicoFalso:
    def __init__(self):
        self.ids = {"NFs": 101, "Pagamentos": 102, "Produtos": 103}
        self.headers = {k: list(v) for k, v in sheets.CABECALHOS.items()}
        self.dados = {k: [] for k in sheets.CABECALHOS}
        self.escritas = 0
        self.falha_apos_gravar = False
        self.planilha_lida = []
    def spreadsheets(self):
        return self
    def values(self):
        return self
    def get(self, **kwargs):
        self.planilha_lida.append(kwargs["spreadsheetId"])
        return Requisicao(lambda: {
            "sheets": [{"properties": {"title": k, "sheetId": v}} for k, v in self.ids.items()]
        })
    def batchGet(self, **kwargs):
        self.planilha_lida.append(kwargs["spreadsheetId"])
        chaves = [
            [x[6]["userEnteredValue"]["stringValue"]]
            for x in self.dados["NFs"]
        ]
        return Requisicao(lambda: {
            "valueRanges": [
                {"values": [self.headers[k]]} for k in sheets.CABECALHOS
            ] + [{"values": chaves}]
        })
    def batchUpdate(self, **kwargs):
        self.planilha_lida.append(kwargs["spreadsheetId"])
        def gravar():
            for pedido in kwargs["body"]["requests"]:
                op = pedido["appendCells"]
                tab = next(k for k, v in self.ids.items() if v == op["sheetId"])
                self.dados[tab].extend([r["values"] for r in op["rows"]])
            self.escritas += 1
            if self.falha_apos_gravar:
                self.falha_apos_gravar = False
                raise TimeoutError("Resposta perdida depois da gravação")
            return {"replies": []}
        return Requisicao(gravar)


class TestesIncrementaisSheets(unittest.TestCase):
    def setUp(self):
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        self.pasta = Path(td.name)
        (self.pasta / "1.xml").write_bytes(montar_xml(CHAVE1))
        self.servico = ServicoFalso()

    def sincronizar(self, limite=50):
        return sheets._sincronizar_com_servico(
            self.servico, self.pasta, sheets.PLANILHA_PADRAO_ID,
            nfe.processar_arquivo, limite=limite,
        )

    def test_destino_e_bloqueio_por_padrao(self):
        self.assertEqual(
            sheets.PLANILHA_PADRAO_ID,
            "1uV-q7QC68hNtILrL189iZ8bmbCguOmKkTt6ircYuQfs",
        )
        with mock.patch.dict(os.environ, {"GOOGLE_SHEETS_SYNC_HABILITADO": "0"}):
            self.assertEqual(
                sheets.sincronizar_xmls_planilha(self.pasta, nfe.processar_arquivo),
                {"status": "BLOQUEADO", "notas_incluidas": 0},
            )
        self.assertEqual(self.servico.escritas, 0)

    def test_tres_abas_e_tipos_fiscais_corretos(self):
        resultado = self.sincronizar()
        self.assertEqual(resultado["status"], "SINCRONIZADO")
        self.assertEqual(
            (resultado["notas_incluidas"], resultado["pagamentos_incluidos"], resultado["produtos_incluidos"]),
            (1, 1, 1),
        )
        self.assertEqual(self.servico.escritas, 1)
        nota = self.servico.dados["NFs"][0]
        item = self.servico.dados["Produtos"][0]
        pagto = self.servico.dados["Pagamentos"][0]
        self.assertEqual(nota[3]["userEnteredValue"]["stringValue"], "00123456000199")
        self.assertEqual(nota[1]["userEnteredValue"]["stringValue"], "000123")
        self.assertEqual(nota[6]["userEnteredValue"]["stringValue"], CHAVE1)
        self.assertEqual(nota[0]["userEnteredValue"]["numberValue"], (date(2026, 11, 20) - sheets.EPOCA_SHEETS).days)
        self.assertEqual(item[4]["userEnteredValue"]["stringValue"], "001.0001")
        self.assertEqual(item[8]["userEnteredValue"]["numberValue"], 10.0)  # vUnCom, não vUnTrib
        self.assertEqual(item[17]["userEnteredValue"]["numberValue"], 1.0)
        self.assertEqual(item[18]["userEnteredValue"]["stringValue"], CHAVE1 + ":1")
        self.assertEqual(pagto[3]["userEnteredValue"]["numberValue"], 1.0)
        self.assertEqual(pagto[0]["userEnteredFormat"]["numberFormat"]["type"], "DATE")
        self.assertFalse((self.pasta / ".sheets_sync.lock").exists())

    def test_reeexecucao_sem_duplicatas(self):
        self.sincronizar()
        anterior = {k: len(v) for k, v in self.servico.dados.items()}
        segundo = self.sincronizar()
        self.assertEqual(segundo["status"], "SEM_NOVIDADES")
        self.assertEqual(segundo["notas_ja_existentes"], 1)
        self.assertEqual(self.servico.escritas, 1)
        self.assertEqual(anterior, {k: len(v) for k, v in self.servico.dados.items()})

    def test_sem_duplicatas_xml_locais_iguais(self):
        (self.pasta / "duplicado.xml").write_bytes(montar_xml(CHAVE1))
        resultado = self.sincronizar()
        self.assertEqual(resultado["notas_incluidas"], 1)
        self.assertEqual(resultado["conflitos_locais"], 0)

    def test_mesma_chave_com_xml_diferente_bloqueia(self):
        (self.pasta / "outro.xml").write_bytes(montar_xml(CHAVE1).replace(b"PRODUTO TESTE", b"PRODUTO ALTERADO"))
        resultado = self.sincronizar()
        self.assertEqual(resultado["conflitos_locais"], 1)
        self.assertEqual(resultado["notas_incluidas"], 0)
        self.assertEqual(self.servico.escritas, 0)

    def test_sem_dup_nao_cria_pagamento_ficticio(self):
        (self.pasta / "2.xml").write_bytes(montar_xml(CHAVE2, com_parcela=False))
        resultado = self.sincronizar()
        self.assertEqual(resultado["notas_incluidas"], 2)
        self.assertEqual(resultado["pagamentos_incluidos"], 1)
        self.assertEqual(resultado["produtos_incluidos"], 2)

    def test_limite_progressivo_de_notas(self):
        (self.pasta / "2.xml").write_bytes(montar_xml(CHAVE2))
        primeiro = self.sincronizar(limite=1)
        segundo = self.sincronizar(limite=1)
        self.assertEqual(primeiro["notas_incluidas"], 1)
        self.assertEqual(primeiro["pendentes_limite"], 1)
        self.assertEqual(segundo["notas_incluidas"], 1)
        self.assertEqual(segundo["pendentes_limite"], 0)
        self.assertEqual(len(self.servico.dados["NFs"]), 2)

    def test_cabecalho_incompativel_impede_escrita(self):
        self.servico.headers["Produtos"][7] = "ESTOQUE"
        with self.assertRaisesRegex(ValueError, "Cabeçalho incompatível"):
            self.sincronizar()
        self.assertEqual(self.servico.escritas, 0)

    def test_resposta_perdida_depois_do_commit_reexecucao_idempotente(self):
        self.servico.falha_apos_gravar = True
        with self.assertRaises(TimeoutError):
            self.sincronizar()
        self.assertEqual(self.servico.escritas, 1)
        resultado = self.sincronizar()
        self.assertEqual(resultado["status"], "SEM_NOVIDADES")
        self.assertEqual(self.servico.escritas, 1)

    def test_opt_in_publico_usa_servico_mock_sem_google(self):
        ambiente = {
            "GOOGLE_SHEETS_SYNC_HABILITADO": "1",
            "GOOGLE_SHEETS_CLIENT_SECRET_JSON": "/falso/cliente.json",
            "GOOGLE_SHEETS_SPREADSHEET_ID": "",
        }
        with mock.patch.dict(os.environ, ambiente), mock.patch.object(
            sheets, "_criar_servico_oauth", return_value=self.servico
        ):
            resultado = sheets.sincronizar_xmls_planilha(self.pasta, nfe.processar_arquivo)
        self.assertEqual(resultado["notas_incluidas"], 1)
        self.assertEqual(set(self.servico.planilha_lida), {sheets.PLANILHA_PADRAO_ID})

    def test_bloqueio_de_concorrencia_local(self):
        bloqueio = self.pasta / ".sheets_sync.lock"
        bloqueio.write_text("outro-processo")
        with self.assertRaises(RuntimeError):
            self.sincronizar()
        self.assertEqual(bloqueio.read_text(), "outro-processo")


if __name__ == "__main__":
    unittest.main()
