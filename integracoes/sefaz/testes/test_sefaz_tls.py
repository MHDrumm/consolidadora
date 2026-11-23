"""Testes offline: transporte TLS SEFAZ, sem certificado e sem rede."""
import importlib.util
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

from lxml import etree


class FakeSSLError(Exception):
    pass


class FakeHTTPError(Exception):
    pass


fake_requests = types.ModuleType("requests")
fake_requests.exceptions = types.SimpleNamespace(
    SSLError=FakeSSLError, HTTPError=FakeHTTPError,
)
fake_requests.post = mock.Mock()

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("sefaz_tls_test", ROOT / "sefaz_tls.py")
seguro = importlib.util.module_from_spec(spec)
spec.loader.exec_module(seguro)


class FakeCertificadoA1:
    instancias = []

    def __init__(self, caminho):
        self.caminho = caminho
        self.encerrado = False
        self.chamadas = []
        self.instancias.append(self)

    def separar_arquivo(self, senha, caminho):
        self.chamadas.append((senha, caminho))
        return ("/tmp/chave-ficticia.pem", "/tmp/cert-ficticio.pem")

    def excluir(self):
        self.encerrado = True


class FakeComunicacaoSefaz:
    def __init__(self, uf, certificado, certificado_senha, homologacao=False):
        self.uf = uf
        self.certificado = certificado
        self.certificado_senha = certificado_senha
        self._ambiente = 2 if homologacao else 1

    def _post_header(self):
        return {"content-type": "application/soap+xml; charset=utf-8;"}


def modulos_pynfe_falsos():
    nomes = (
        "pynfe",
        "pynfe.entidades",
        "pynfe.entidades.certificado",
        "pynfe.processamento",
        "pynfe.processamento.comunicacao",
    )
    modulos = {}
    for nome in nomes:
        modulo = types.ModuleType(nome)
        if nome != "pynfe.entidades.certificado" and nome != "pynfe.processamento.comunicacao":
            modulo.__path__ = []
        modulos[nome] = modulo
    modulos["pynfe.entidades.certificado"].CertificadoA1 = FakeCertificadoA1
    modulos["pynfe.processamento.comunicacao"].ComunicacaoSefaz = FakeComunicacaoSefaz
    modulos["requests"] = fake_requests
    return modulos


class TesteTransporteSeguro(unittest.TestCase):
    def setUp(self):
        FakeCertificadoA1.instancias.clear()
        self.pynfe_mock = mock.patch.dict(sys.modules, modulos_pynfe_falsos())
        self.pynfe_mock.start()
        self.addCleanup(self.pynfe_mock.stop)
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.caminho_ca = Path(self.temp.name) / "cadeia-confiavel.pem"
        self.caminho_ca.write_text("CERTIFICADO FICTICIO", encoding="utf-8")
        self.url = "https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe"
        self.soap = etree.Element("Envelope")
        etree.SubElement(self.soap, "Body").text = "TESTE"

    def _cliente(self, ca_bundle=None):
        return seguro.criar_comunicacao_sefaz_tls(
            "rs", "/certificado-ficticio.pfx", "senha-ficticia",
            homologacao=False, ca_bundle=ca_bundle,
        )

    def test_verifica_servidor_por_padrao_e_preserva_certificado_cliente(self):
        resposta = mock.Mock()
        with mock.patch.dict(os.environ, {"SEFAZ_CA_BUNDLE": ""}), mock.patch.object(
            fake_requests, "post", return_value=resposta
        ) as requisicao:
            cliente = self._cliente()
            self.assertEqual(cliente._ambiente, 1)
            self.assertIsInstance(cliente, FakeComunicacaoSefaz)
            retorno = cliente._post(self.url, self.soap)
            self.assertIs(retorno, resposta)
            self.assertEqual(requisicao.call_count, 1)
            args, kwargs = requisicao.call_args
            self.assertEqual(args[0], self.url)
            self.assertIn("<Envelope>", args[1])
            self.assertIn("TESTE", args[1])
            self.assertEqual(kwargs["cert"], (
                "/tmp/cert-ficticio.pem", "/tmp/chave-ficticia.pem",
            ))
            self.assertIs(kwargs["verify"], True)
            self.assertEqual(kwargs["timeout"], 120)
            self.assertEqual(retorno.encoding, "utf-8")
            self.assertEqual(FakeCertificadoA1.instancias[-1].chamadas,
                             [("senha-ficticia", True)])
            self.assertTrue(FakeCertificadoA1.instancias[-1].encerrado)

    def test_cadeia_ca_personalizada_sem_desabilitar_tlS(self):
        resposta = mock.Mock()
        with mock.patch.object(fake_requests, "post", return_value=resposta) as requisicao:
            cliente = self._cliente(str(self.caminho_ca))
            cliente._post(self.url, self.soap, timeout=45)
            self.assertEqual(
                requisicao.call_args.kwargs["verify"], str(self.caminho_ca)
            )
            self.assertEqual(requisicao.call_args.kwargs["timeout"], 45)

    def test_cadeia_ca_por_ambiente(self):
        resposta = mock.Mock()
        with mock.patch.dict(os.environ, {
            "SEFAZ_CA_BUNDLE": str(self.caminho_ca)
        }), mock.patch.object(fake_requests, "post", return_value=resposta) as requisicao:
            self._cliente()._post(self.url, self.soap)
            self.assertEqual(
                requisicao.call_args.kwargs["verify"], str(self.caminho_ca)
            )

    def test_cadeia_ca_inexistente_falha_antes_da_rede(self):
        with mock.patch.dict(os.environ, {"SEFAZ_CA_BUNDLE": ""}), mock.patch.object(
            fake_requests, "post"
        ) as requisicao:
            with self.assertRaisesRegex(RuntimeError, "SEFAZ_CA_BUNDLE"):
                self._cliente("/arquivo-inexistente.pem")
            requisicao.assert_not_called()

    def test_https_obrigatorio(self):
        with mock.patch.object(fake_requests, "post") as requisicao:
            cliente = self._cliente()
            with self.assertRaisesRegex(RuntimeError, "exige HTTPS"):
                cliente._post("http://www1.nfe.fazenda.gov.br/", self.soap)
            requisicao.assert_not_called()
            self.assertEqual(FakeCertificadoA1.instancias, [])

    def test_erro_de_certificado_interrompe_e_limpa_temporarios(self):
        with mock.patch.object(fake_requests, "post", side_effect=FakeSSLError(
            "certificate verify failed"
        )):
            cliente = self._cliente()
            with self.assertRaisesRegex(RuntimeError, "validação HTTPS"):
                cliente._post(self.url, self.soap)
            self.assertTrue(FakeCertificadoA1.instancias[-1].encerrado)

    def test_erro_http_propaga_e_limpa_temporarios(self):
        resposta = mock.Mock()
        resposta.raise_for_status.side_effect = FakeHTTPError("503")
        with mock.patch.object(fake_requests, "post", return_value=resposta):
            cliente = self._cliente()
            with self.assertRaises(FakeHTTPError):
                cliente._post(self.url, self.soap)
            self.assertTrue(FakeCertificadoA1.instancias[-1].encerrado)


if __name__ == "__main__":
    unittest.main()
