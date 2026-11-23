"""Testes sem bibliotecas Google, credenciais ou chamadas de rede."""
import importlib.util
import os
import sys
import tempfile
import types
import unittest
from unittest import mock
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec_drive = importlib.util.spec_from_file_location("drive_upload", ROOT / "drive_upload.py")
drive = importlib.util.module_from_spec(spec_drive)
spec_drive.loader.exec_module(drive)
spec_nfe = importlib.util.spec_from_file_location("fluxo_nfe_integrado", ROOT / "fluxo_nfe_integrado.py")
nfe = importlib.util.module_from_spec(spec_nfe)
spec_nfe.loader.exec_module(nfe)

CHAVE = "1" * 44
XML = f'''<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe{CHAVE}"><ide><nNF>123</nNF></ide></infNFe></NFe></nfeProc>'''.encode()


class RequisicaoFalsa:
    def __init__(self, callback):
        self.callback = callback

    def execute(self, num_retries=0):
        return self.callback()


class ArquivosFalsos:
    def __init__(self, servico):
        self.servico = servico

    def list(self, **kwargs):
        self.servico.consultas.append(kwargs)

        def consultar():
            # Emular o filtro por chave OU nome definido na API.
            chave = kwargs["q"].split("value='")[1].split("'")[0]
            nome = kwargs["q"].split("or name = '")[1].rsplit("')", 1)[0]
            return {"files": [x for x in self.servico.remotos
                              if x.get("name") == nome or
                              x.get("appProperties", {}).get("chave_nfe") == chave]}
        return RequisicaoFalsa(consultar)

    def get_media(self, **kwargs):
        self.servico.downloads.append(kwargs)
        return RequisicaoFalsa(lambda: self.servico.conteudo_remoto[kwargs["fileId"]])

    def create(self, **kwargs):
        self.servico.criacoes.append(kwargs)
        def criar():
            remoto = dict(kwargs["body"], id=f"drive-{len(self.servico.remotos)+1}")
            self.servico.remotos.append(remoto)
            return remoto
        return RequisicaoFalsa(criar)


class ServicoFalso:
    def __init__(self, remotos=None, conteudo_remoto=None):
        self.remotos = list(remotos or [])
        self.consultas = []
        self.criacoes = []
        self.downloads = []
        self.conteudo_remoto = dict(conteudo_remoto or {})

    def files(self):
        return ArquivosFalsos(self)


def media_falsa(caminho, **kw):
    return {"caminho": caminho, **kw}


class TestesDriveOffline(unittest.TestCase):
    def setUp(self):
        self.temporario = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporario.cleanup)
        self.pasta = Path(self.temporario.name)
        self.arquivo = self.pasta / "2026-11-17_FORNECEDOR_123.xml"
        self.arquivo.write_bytes(XML)
        self.pasta_id = "pasta_teste_12345"

    def sincronizar(self, servico):
        return drive._sincronizar_com_servico(
            servico, self.pasta, self.pasta_id,
            nfe.eh_nfe_completa, nfe.extrair_chave_acesso, media_falsa,
        )

    def test_destino_padrao_confirmado_sem_autorizacao(self):
        self.assertEqual(
            drive.PASTA_DRIVE_PADRAO,
            "1EC43U2jyUUBV9aM2a-TzuV5exoqsNKIF",
        )
        drive._validar_pasta_drive(drive.PASTA_DRIVE_PADRAO)
        with mock.patch.dict(os.environ, {"GOOGLE_DRIVE_UPLOAD_HABILITADO": "0"}):
            self.assertFalse(drive.integracao_drive_habilitada())

    def test_integracao_desativada_por_padrao_ou_flag_invalida(self):
        for valor in ("", "0", "nao", "yes"):
            with self.subTest(valor=valor):
                with mock.patch.dict(os.environ, {"GOOGLE_DRIVE_UPLOAD_HABILITADO": valor}):
                    self.assertFalse(drive.integracao_drive_habilitada())
                    self.assertEqual(
                        drive.sincronizar_xmls_drive(self.pasta, None, None),
                        {"status": "BLOQUEADO", "enviados": 0},
                    )

    def test_habilitacao_explicita_e_envio_publico_offline(self):
        servico = ServicoFalso()
        pacote_google = types.ModuleType("googleapiclient")
        modulo_http = types.ModuleType("googleapiclient.http")
        modulo_http.MediaFileUpload = media_falsa
        pacote_google.http = modulo_http
        ambiente = {
            "GOOGLE_DRIVE_UPLOAD_HABILITADO": "1",
            "GOOGLE_DRIVE_CLIENT_SECRET_JSON": "/falso/cliente.json",
        }
        with mock.patch.dict(os.environ, ambiente), mock.patch.dict(
            sys.modules, {"googleapiclient": pacote_google, "googleapiclient.http": modulo_http}
        ), mock.patch.object(drive, "_criar_servico_oauth", return_value=servico):
            self.assertTrue(drive.integracao_drive_habilitada())
            # Sem override usa sempre a pasta configurada pelo usuário.
            with mock.patch.dict(os.environ, {"GOOGLE_DRIVE_FOLDER_ID": ""}):
                resultado = drive.sincronizar_xmls_drive(
                    self.pasta, nfe.eh_nfe_completa, nfe.extrair_chave_acesso,
                )
        self.assertEqual(resultado["enviados"], 1)
        self.assertEqual(servico.criacoes[0]["body"]["parents"], [drive.PASTA_DRIVE_PADRAO])
        self.assertEqual(self.arquivo.read_bytes(), XML)

    def test_destino_customizado_por_variavel(self):
        servico = ServicoFalso()
        with mock.patch.dict(os.environ, {"GOOGLE_DRIVE_FOLDER_ID": self.pasta_id}):
            destino = os.environ.get("GOOGLE_DRIVE_FOLDER_ID") or drive.PASTA_DRIVE_PADRAO
            resultado = drive._sincronizar_com_servico(
                servico, self.pasta, destino,
                nfe.eh_nfe_completa, nfe.extrair_chave_acesso, media_falsa,
            )
        self.assertEqual(resultado["enviados"], 1)
        self.assertEqual(servico.criacoes[0]["body"]["parents"], [self.pasta_id])

    def test_upload_unico_e_idempotente_em_reexecucao(self):
        servico = ServicoFalso()
        primeiro = self.sincronizar(servico)
        segundo = self.sincronizar(servico)
        self.assertEqual(primeiro["enviados"], 1)
        self.assertEqual(segundo["enviados"], 0)
        self.assertEqual(segundo["ja_existentes"], 1)
        self.assertEqual(len(servico.criacoes), 1)
        self.assertEqual(servico.criacoes[0]["body"]["parents"], [self.pasta_id])
        self.assertEqual(servico.criacoes[0]["body"]["appProperties"]["chave_nfe"], CHAVE)
        self.assertEqual(self.arquivo.read_bytes(), XML)
        self.assertFalse((self.pasta / ".drive_upload.lock").exists())

    def test_resumos_e_duplicatas_locais_nao_enviados(self):
        (self.pasta / "duplicado.xml").write_bytes(XML)
        (self.pasta / "resumo.xml").write_text('<resNFe xmlns="http://www.portalfiscal.inf.br/nfe"/>')
        servico = ServicoFalso()
        resultado = self.sincronizar(servico)
        self.assertEqual(resultado["enviados"], 1)
        self.assertEqual(resultado["ignorados"], 2)
        self.assertEqual(len(servico.criacoes), 1)

    def test_colisao_nome_drive_nao_sobrescreve(self):
        servico = ServicoFalso([{
            "id": "existente",
            "name": self.arquivo.name,
            "appProperties": {"chave_nfe": "2" * 44},
        }])
        resultado = self.sincronizar(servico)
        self.assertEqual(resultado["conflitos"], 1)
        self.assertEqual(resultado["enviados"], 0)
        self.assertEqual(len(servico.criacoes), 0)


    def test_xml_manual_com_mesmo_nome_e_bytes_identicos_nao_e_conflito(self):
        """Cenário real de arquivo movido ou enviado manualmente ao Drive."""
        servico = ServicoFalso(
            remotos=[{
                "id": "arquivo-manual",
                "name": self.arquivo.name,
                "size": str(len(XML)),
                # appProperties ausente: nada para comparar além dos bytes.
            }],
            conteudo_remoto={"arquivo-manual": XML},
        )
        resultado = self.sincronizar(servico)
        self.assertEqual(resultado["ja_existentes"], 1)
        self.assertEqual(resultado["conflitos"], 0)
        self.assertEqual(resultado["enviados"], 0)
        self.assertEqual(len(servico.criacoes), 0)
        self.assertEqual(len(servico.downloads), 1)
        self.assertEqual(servico.downloads[0]["fileId"], "arquivo-manual")
        self.assertEqual(self.arquivo.read_bytes(), XML)

    def test_xml_manual_com_mesmo_nome_e_bytes_diferentes_e_conflito(self):
        arquivo_diferente = XML.replace(b"<nNF>123</nNF>", b"<nNF>124</nNF>")
        self.assertEqual(len(XML), len(arquivo_diferente))
        servico = ServicoFalso(
            remotos=[{"id": "diferente", "name": self.arquivo.name, "size": len(XML)}],
            conteudo_remoto={"diferente": arquivo_diferente},
        )
        resultado = self.sincronizar(servico)
        self.assertEqual(resultado["conflitos"], 1)
        self.assertEqual(resultado["ja_existentes"], 0)
        self.assertEqual(resultado["enviados"], 0)
        self.assertEqual(len(servico.downloads), 1)
        self.assertEqual(len(servico.criacoes), 0)

    def test_metadados_de_outra_chave_bloqueiam_mesmo_com_conteudo_igual(self):
        servico = ServicoFalso(
            remotos=[{
                "id": "outra-chave",
                "name": self.arquivo.name,
                "size": len(XML),
                "appProperties": {"chave_nfe": "2" * 44},
            }],
            conteudo_remoto={"outra-chave": XML},
        )
        resultado = self.sincronizar(servico)
        self.assertEqual(resultado["conflitos"], 1)
        self.assertEqual(servico.downloads, [])

    def test_metadados_com_sha_divergente_bloqueiam(self):
        servico = ServicoFalso(
            remotos=[{
                "id": "sha-inconsistente",
                "name": self.arquivo.name,
                "size": len(XML),
                "appProperties": {"chave_nfe": CHAVE, "sha256": "0" * 64},
            }],
            conteudo_remoto={"sha-inconsistente": XML},
        )
        resultado = self.sincronizar(servico)
        self.assertEqual(resultado["conflitos"], 1)
        self.assertEqual(servico.downloads, [])

    def test_chave_metadados_correta_sha_ausente_compara_bytes(self):
        servico = ServicoFalso(
            remotos=[{
                "id": "renomeado",
                "name": "outro_nome.xml",
                "size": len(XML),
                "appProperties": {"chave_nfe": CHAVE},
            }],
            conteudo_remoto={"renomeado": XML},
        )
        resultado = self.sincronizar(servico)
        self.assertEqual(resultado["ja_existentes"], 1)
        self.assertEqual(len(servico.downloads), 1)

    def test_arquivo_manual_acima_limite_nao_e_baixado(self):
        servico = ServicoFalso(
            remotos=[{
                "id": "muito-grande",
                "name": self.arquivo.name,
                "size": drive.MAX_XML_COMPARACAO_BYTES + 1,
            }],
        )
        resultado = self.sincronizar(servico)
        self.assertEqual(resultado["conflitos"], 1)
        self.assertEqual(servico.downloads, [])

    def test_duplicados_no_drive_mantem_conflito(self):
        servico = ServicoFalso(
            remotos=[
                {"id": "primeiro", "name": self.arquivo.name, "size": len(XML)},
                {"id": "segundo", "name": self.arquivo.name, "size": len(XML)},
            ],
            conteudo_remoto={"primeiro": XML, "segundo": XML},
        )
        resultado = self.sincronizar(servico)
        self.assertEqual(resultado["conflitos"], 1)
        self.assertEqual(servico.downloads, [])

    def test_metadados_completos_nao_baixam_xml_remoto(self):
        import hashlib
        servico = ServicoFalso(remotos=[{
            "id": "registro-script",
            "name": self.arquivo.name,
            "appProperties": {
                "chave_nfe": CHAVE,
                "sha256": hashlib.sha256(XML).hexdigest(),
            },
        }])
        resultado = self.sincronizar(servico)
        self.assertEqual(resultado["ja_existentes"], 1)
        self.assertEqual(servico.downloads, [])

    def test_bloqueio_de_concorrencia_local(self):
        lock = self.pasta / ".drive_upload.lock"
        lock.write_text("outra-execucao")
        with self.assertRaises(RuntimeError):
            self.sincronizar(ServicoFalso())
        self.assertEqual(lock.read_text(), "outra-execucao")

    def test_id_pasta_invalido(self):
        with self.assertRaises(ValueError):
            drive._sincronizar_com_servico(
                ServicoFalso(), self.pasta, "' in parents",
                nfe.eh_nfe_completa, nfe.extrair_chave_acesso, media_falsa,
            )


if __name__ == "__main__":
    unittest.main()
