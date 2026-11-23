"""Testes locais isolados: dados simulados e nenhum tráfego de rede."""
import importlib.util
import sys
import tempfile
import types
import unittest
from unittest import mock
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "fluxo_nfe_integrado.py"
spec = importlib.util.spec_from_file_location("fluxo_nfe_integrado", SCRIPT)
nfe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nfe)

CHAVE = "1" * 44
XML_COMPLETO = f'''<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe{CHAVE}">
<ide><nNF>321</nNF><dhEmi>2026-11-17T08:00:00-03:00</dhEmi></ide>
<emit><CNPJ>11111111000111</CNPJ><xNome>FORNECEDOR TESTE</xNome></emit>
<total><ICMSTot><vNF>20.50</vNF></ICMSTot></total>
<cobr><dup><nDup>001</nDup><dVenc>2026-12-01</dVenc><vDup>20.50</vDup></dup></cobr>
<det><prod><cProd>AB-1</cProd><xProd>PRODUTO TESTE</xProd><qCom>2</qCom><vUnTrib>10.25</vUnTrib><vProd>20.50</vProd></prod></det>
</infNFe></NFe></nfeProc>'''.encode("utf-8")


class TesteOffline(unittest.TestCase):
    def test_bloqueio_sefaz(self):
        self.assertFalse(nfe.INTEGRACAO_SEFAZ_HABILITADA)
        with self.assertRaises(RuntimeError):
            nfe.exigir_integracao_sefaz_habilitada()
        with self.assertRaises(RuntimeError):
            nfe.manifestar_ciencia(None, "", CHAVE)
        with self.assertRaises(RuntimeError):
            nfe.baixar_xml_completo_por_chave(None, "", CHAVE, "")
        with self.assertRaises(RuntimeError):
            nfe.consultar_dfe_ambiente_nacional(None, "", 0, "")
        self.assertIsNone(nfe.main())

    def test_modo_somente_drive_nao_consulta_sefaz(self):
        chamadas = []
        def enviar(*args):
            chamadas.append(args)
            return {"status": "SINCRONIZACAO_CONCLUIDA", "enviados": 1}
        modulo_drive = types.SimpleNamespace(sincronizar_xmls_drive=enviar)
        with mock.patch.dict(sys.modules, {"drive_upload": modulo_drive}):
            resultado = nfe.main(somente_drive=True)
        self.assertFalse(nfe.INTEGRACAO_SEFAZ_HABILITADA)
        self.assertEqual(resultado["enviados"], 1)
        self.assertEqual(len(chamadas), 1)
        self.assertEqual(chamadas[0][0], nfe.PASTA_DOWNLOAD)

    def test_modo_somente_planilha_nao_consulta_sefaz(self):
        chamadas = []
        def sincronizar(*args):
            chamadas.append(args)
            return {"status": "SINCRONIZADO", "notas_incluidas": 2}
        modulo = types.SimpleNamespace(sincronizar_xmls_planilha=sincronizar)
        with mock.patch.dict(sys.modules, {"sheets_sync": modulo}):
            resultado = nfe.main(somente_planilha=True)
        self.assertFalse(nfe.INTEGRACAO_SEFAZ_HABILITADA)
        self.assertEqual(resultado["notas_incluidas"], 2)
        self.assertEqual(len(chamadas), 1)
        self.assertEqual(chamadas[0][0], nfe.PASTA_DOWNLOAD)

    def test_extrair_e_ler_xml_completo(self):
        self.assertEqual(nfe.extrair_chave_acesso(XML_COMPLETO), CHAVE)
        self.assertTrue(nfe.eh_nfe_completa(XML_COMPLETO))
        with tempfile.TemporaryDirectory() as td:
            caminho = Path(td) / "simulacao.xml"
            caminho.write_bytes(XML_COMPLETO)
            nf, produtos = nfe.processar_arquivo(str(caminho))
        self.assertEqual(nf["Chave de Acesso"], CHAVE)
        self.assertEqual(nf["NF"], "321")
        self.assertEqual(nf["N de Parcelas"], 1)
        self.assertEqual(produtos[0]["Cod Produto"], "AB-1")
        self.assertEqual(produtos[0]["Quantidade"], 2.0)

    def test_relatorio_incremental_sem_duplicatas(self):
        with tempfile.TemporaryDirectory() as td:
            pasta = Path(td)
            (pasta / "simulacao.xml").write_bytes(XML_COMPLETO)
            (pasta / "simulacao_duplicada.xml").write_bytes(XML_COMPLETO)
            novas, itens = nfe.coletar_novas_nfs(td, {})
            self.assertEqual((len(novas), len(itens)), (1, 1))
            ignoradas, _ = nfe.coletar_novas_nfs(td, {CHAVE: {"historico": True}})
            self.assertEqual(len(ignoradas), 0)
            saida = pasta / "teste.xlsx"
            nfe.gerar_xlsx(novas, itens, str(saida))
            self.assertTrue(saida.is_file())
            from openpyxl import load_workbook
            wb = load_workbook(saida, read_only=True)
            self.assertEqual(wb.sheetnames, ["Lista de NFs", "Lista de Produtos"])
            self.assertEqual(wb["Lista de NFs"].max_row, 2)
            wb.close()


if __name__ == "__main__":
    unittest.main()
