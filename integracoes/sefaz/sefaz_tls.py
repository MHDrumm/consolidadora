"""Transporte HTTPS estrito para o fluxo de NF-e com a PyNFe.

A PyNFe usa verify=False em ComunicacaoSefaz._post. Substituímos somente
esse método na instância do fluxo fiscal; não alteramos a biblioteca instalada,
não interceptamos requests globalmente e não desabilitamos avisos SSL.

A autenticação com certificado A1 continua via CertificadoA1 da PyNFe.
A verificação do certificado do SERVIDOR é independente do certificado A1.
"""
import os
import re
from pathlib import Path
from urllib.parse import urlsplit


def resolver_ca_sefaz(caminho=None):
    """True usa o CA bundle normal de requests; arquivo PEM opcional usa CA local."""
    if caminho is None:
        caminho = os.environ.get("SEFAZ_CA_BUNDLE", "")
    caminho = str(caminho).strip()
    if not caminho:
        return True
    arquivo = Path(caminho).expanduser()
    if not arquivo.is_file():
        raise RuntimeError(
            "SEFAZ_CA_BUNDLE não aponta para um arquivo PEM existente. "
            "Não será desativada a validação HTTPS."
        )
    return str(arquivo.resolve())


def criar_comunicacao_sefaz_tls(uf, certificado, senha, homologacao=False,
                               ca_bundle=None):
    """Cria cliente PyNFe com TLS verificado, preservando o SOAP original.

    A biblioteca só é carregada quando a integração fiscal manual foi
    autorizada, mantendo os modos Google e os testes offline independentes.
    """
    import requests
    from lxml import etree
    from pynfe.entidades.certificado import CertificadoA1
    from pynfe.processamento.comunicacao import ComunicacaoSefaz

    verificar = resolver_ca_sefaz(ca_bundle)

    class ComunicacaoSefazTLS(ComunicacaoSefaz):
        def _post(self, url, xml, timeout=None):
            alvo = urlsplit(url)
            if alvo.scheme.lower() != "https" or not alvo.hostname:
                raise RuntimeError(
                    "Endpoint SEFAZ inseguro: a comunicação fiscal exige HTTPS."
                )
            certificado_a1 = CertificadoA1(self.certificado)
            try:
                chave, cert = certificado_a1.separar_arquivo(
                    self.certificado_senha, caminho=True,
                )
                # Mantém a serialização SOAP de ComunicacaoSefaz._post.
                corpo = re.sub(
                    r"<qrCode>(.*?)</qrCode>",
                    lambda achado: (
                        achado.group(0)
                        .replace("&lt;", "<")
                        .replace("&gt;", ">")
                        .replace("&amp;", "")
                    ),
                    etree.tostring(xml, encoding="unicode").replace("\n", ""),
                )
                conteudo = '<?xml version="1.0" encoding="UTF-8"?>' + corpo
                try:
                    resposta = requests.post(
                        url,
                        conteudo,
                        headers=self._post_header(),
                        cert=(cert, chave),
                        verify=verificar,
                        timeout=timeout if timeout is not None else 120,
                    )
                    resposta.raise_for_status()
                except requests.exceptions.SSLError as exc:
                    raise RuntimeError(
                        "Falha na validação HTTPS do servidor SEFAZ. "
                        "Verifique o certificado do servidor e, se necessário, "
                        "configure SEFAZ_CA_BUNDLE com a cadeia de ACs confiável. "
                        "Não use verify=False."
                    ) from exc
                resposta.encoding = "utf-8"
                return resposta
            finally:
                certificado_a1.excluir()

    return ComunicacaoSefazTLS(uf, certificado, senha, homologacao)
