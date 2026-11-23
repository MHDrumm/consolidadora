"""Testes do pipeline Google, sem OAuth, rede, SEFAZ nem planilhas reais."""
import importlib.util
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]

def carregar(nome, arquivo):
    spec = importlib.util.spec_from_file_location(nome, ROOT / arquivo)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo

pipeline = carregar("pipeline_google_test", "pipeline_google.py")
nfe = carregar("nfe_pipeline_test", "fluxo_nfe_integrado.py")
CHAVE = "1" * 44
CHAVE2 = "2" * 44

def xml(chave, produto="PRODUTO TESTE"):
    return f'''<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe>
<infNFe Id="NFe{chave}">
<ide><nNF>123</nNF><dhEmi>2026-11-23T08:00:00-03:00</dhEmi></ide>
<emit><CNPJ>00123456000199</CNPJ><xNome>TESTE</xNome></emit>
<total><ICMSTot><vNF>10</vNF></ICMSTot></total>
<det nItem="1"><prod><cProd>AB</cProd><xProd>{produto}</xProd>
<NCM>52071000</NCM><qCom>1</qCom><vUnCom>10</vUnCom>
<vProd>10</vProd></prod></det>
</infNFe></NFe></nfeProc>'''.encode()


class TestePipelineGoogle(unittest.TestCase):
    def setUp(self):
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        self.pasta = Path(td.name)
        (self.pasta / "nfe.xml").write_bytes(xml(CHAVE))
        self.chamadas = []
        self.drive = {"status": "SINCRONIZACAO_CONCLUIDA", "enviados": 1, "conflitos": 0}
        self.sheets = {
            "status": "SINCRONIZADO", "notas_incluidas": 1,
            "conflitos_locais": 0, "pendentes_limite": 0,
        }
        self.ambiente = {
            "GOOGLE_DRIVE_UPLOAD_HABILITADO": "1",
            "GOOGLE_SHEETS_SYNC_HABILITADO": "1",
            "GOOGLE_DRIVE_CLIENT_SECRET_JSON": "/falso/oauth.json",
            "GOOGLE_SHEETS_CLIENT_SECRET_JSON": "",
        }

    def fazer_pipeline(self, ambiente=None):
        def enviar(*args):
            self.chamadas.append("drive")
            if isinstance(self.drive, Exception):
                raise self.drive
            return dict(self.drive)

        def salvar(*args):
            self.chamadas.append("sheets")
            if isinstance(self.sheets, Exception):
                raise self.sheets
            return dict(self.sheets)

        drive_mod = types.SimpleNamespace(
            integracao_drive_habilitada=lambda: os.getenv("GOOGLE_DRIVE_UPLOAD_HABILITADO") == "1",
            sincronizar_xmls_drive=enviar,
        )
        sheets_mod = types.SimpleNamespace(
            integracao_sheets_habilitada=lambda: os.getenv("GOOGLE_SHEETS_SYNC_HABILITADO") == "1",
            sincronizar_xmls_planilha=salvar,
        )
        with mock.patch.dict(os.environ, ambiente if ambiente is not None else self.ambiente), mock.patch.dict(
            sys.modules, {"drive_upload": drive_mod, "sheets_sync": sheets_mod}
        ):
            return pipeline.sincronizar_google(
                self.pasta, nfe.eh_nfe_completa, nfe.extrair_chave_acesso, nfe.processar_arquivo
            )

    def test_unico_comando_executa_drive_antes_de_sheets(self):
        resultado = self.fazer_pipeline()
        self.assertEqual(resultado["status"], "SINCRONIZADO")
        self.assertEqual(resultado["drive"]["enviados"], 1)
        self.assertEqual(resultado["sheets"]["notas_incluidas"], 1)
        self.assertEqual(self.chamadas, ["drive", "sheets"])
        self.assertFalse((self.pasta / ".sincronizacao_google.lock").exists())

    def test_ambas_flags_precisam_estar_ativas(self):
        for d, s in [("0", "1"), ("1", "0"), ("0", "0")]:
            with self.subTest(d=d, s=s):
                self.chamadas.clear()
                e = dict(self.ambiente, GOOGLE_DRIVE_UPLOAD_HABILITADO=d,
                         GOOGLE_SHEETS_SYNC_HABILITADO=s)
                resultado = self.fazer_pipeline(e)
                self.assertEqual(resultado["status"], "BLOQUEADO")
                self.assertTrue(resultado["sem_escrita"])
                self.assertEqual(self.chamadas, [])

    def test_credencial_ausente_bloqueia_antes_da_rede(self):
        e = dict(self.ambiente, GOOGLE_DRIVE_CLIENT_SECRET_JSON="")
        with self.assertRaisesRegex(ValueError, "GOOGLE_DRIVE_CLIENT_SECRET_JSON"):
            self.fazer_pipeline(e)
        self.assertEqual(self.chamadas, [])

    def test_sem_xmls_completos_nada_autentica(self):
        (self.pasta / "nfe.xml").unlink()
        (self.pasta / "evento.xml").write_text("<resNFe/>")
        resultado = self.fazer_pipeline()
        self.assertEqual(resultado["status"], "SEM_XMLS_COMPLETOS")
        self.assertEqual(self.chamadas, [])

    def test_duplicado_local_identico_nao_interrompe(self):
        (self.pasta / "repetido.xml").write_bytes(xml(CHAVE))
        resultado = self.fazer_pipeline()
        self.assertEqual(resultado["prevalidacao"]["xmls_completos"] if "prevalidacao" in resultado else resultado["status"], "SINCRONIZADO")
        self.assertEqual(self.chamadas, ["drive", "sheets"])

    def test_conflito_local_diferente_bloqueia_antes_da_rede(self):
        (self.pasta / "alterado.xml").write_bytes(xml(CHAVE, produto="OUTRO PRODUTO"))
        with self.assertRaisesRegex(ValueError, "XMLs locais divergentes"):
            self.fazer_pipeline()
        self.assertEqual(self.chamadas, [])

    def test_drive_com_conflito_nao_escreve_sheets(self):
        self.drive["conflitos"] = 1
        resultado = self.fazer_pipeline()
        self.assertEqual(resultado["status"], "CONFLITOS_DRIVE")
        self.assertEqual(self.chamadas, ["drive"])

    def test_drive_bloqueado_nao_escreve_sheets(self):
        self.drive["status"] = "BLOQUEADO"
        resultado = self.fazer_pipeline()
        self.assertEqual(resultado["status"], "BLOQUEADO_DRIVE")
        self.assertEqual(self.chamadas, ["drive"])

    def test_excecao_drive_nao_escreve_sheets_e_soltar_lock(self):
        self.drive = ConnectionError("Drive indisponível")
        with self.assertRaises(ConnectionError):
            self.fazer_pipeline()
        self.assertEqual(self.chamadas, ["drive"])
        self.assertFalse((self.pasta / ".sincronizacao_google.lock").exists())

    def test_excecao_sheets_apos_drive_aceita_retomada(self):
        self.sheets = TimeoutError("Sem resposta do Sheets")
        with self.assertRaises(TimeoutError):
            self.fazer_pipeline()
        self.assertEqual(self.chamadas, ["drive", "sheets"])
        self.drive = {"status": "SINCRONIZACAO_CONCLUIDA", "enviados": 0, "ja_existentes": 1}
        self.sheets = {"status": "SINCRONIZADO", "notas_incluidas": 1}
        resposta = self.fazer_pipeline()
        self.assertEqual(resposta["status"], "SINCRONIZADO")
        self.assertEqual(self.chamadas, ["drive", "sheets", "drive", "sheets"])

    def test_repeticao_sem_novidades(self):
        self.drive["enviados"] = 0
        self.sheets["notas_incluidas"] = 0
        self.sheets["status"] = "SEM_NOVIDADES"
        resultado = self.fazer_pipeline()
        self.assertEqual(resultado["status"], "SEM_NOVIDADES")

    def test_limite_progressivo_sheets(self):
        self.sheets["pendentes_limite"] = 2
        resultado = self.fazer_pipeline()
        self.assertEqual(resultado["status"], "PARCIAL")

    def test_conflitos_sheets_sao_sinalizados(self):
        self.sheets["conflitos_locais"] = 1
        resultado = self.fazer_pipeline()
        self.assertEqual(resultado["status"], "CONFLITOS_PLANILHA")

    def test_lock_global_impede_pipeline_concorrente(self):
        lock = self.pasta / ".sincronizacao_google.lock"
        lock.write_text("outro")
        with self.assertRaisesRegex(RuntimeError, "já em execução"):
            self.fazer_pipeline()
        self.assertEqual(lock.read_text(), "outro")
        self.assertEqual(self.chamadas, [])

    def test_main_integrado_nao_consulta_sefaz(self):
        chamadas = []
        modulo = types.SimpleNamespace(
            sincronizar_google=lambda *args: chamadas.append(args) or {"status": "SEM_NOVIDADES"}
        )
        with mock.patch.dict(sys.modules, {"pipeline_google": modulo}):
            resultado = nfe.main(somente_google=True)
        self.assertFalse(nfe.INTEGRACAO_SEFAZ_HABILITADA)
        self.assertEqual(resultado["status"], "SEM_NOVIDADES")
        self.assertEqual(len(chamadas), 1)
        self.assertEqual(chamadas[0][0], nfe.PASTA_DOWNLOAD)


if __name__ == "__main__":
    unittest.main()
