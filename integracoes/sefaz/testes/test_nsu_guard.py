"""Ensaios de guarda NSU, paginação, checkpoint e pausa sem redes."""
import base64
import gzip
import importlib.util
import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]

def carregar(nome, arquivo):
    spec = importlib.util.spec_from_file_location(nome, ROOT / arquivo)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo

nsu_guard = carregar("nsu_guard_teste", "nsu_guard.py")
nfe = carregar("nfe_nsu_teste", "fluxo_nfe_integrado.py")
HORA = datetime(2026, 11, 23, 12, 0, tzinfo=timezone.utc)
CHAVE = "1" * 44
XML_NOTA = f'''<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">
<NFe><infNFe Id="NFe{CHAVE}"/></NFe></nfeProc>'''.encode()

def resposta(cstat, ult="000000000000010", max_nsu="000000000000100", doc=None):
    d = ""
    if doc:
        comprimido = base64.b64encode(gzip.compress(doc)).decode()
        d = f'<loteDistDFeInt><docZip NSU="{ult}" schema="procNFe_v4.00.xsd">{comprimido}</docZip></loteDistDFeInt>'
    return (
        '<retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe">'
        f'<cStat>{cstat}</cStat><xMotivo>TESTE</xMotivo><ultNSU>{ult}</ultNSU>'
        f'<maxNSU>{max_nsu}</maxNSU>{d}</retDistDFeInt>'
    )


class FakeCon:
    def __init__(self, respostas):
        self.respostas = list(respostas)
        self.chamadas = []
    def consulta_distribuicao(self, **kwargs):
        self.chamadas.append(kwargs)
        return SimpleNamespace(text=self.respostas.pop(0))


class TestesGuardaNSU(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.pasta = Path(temp.name)
        self.guard = self.pasta / "guarda.json"
        self.ckp = self.pasta / "nsu.json"

    def _executar_consulta(self, con, inicial=0):
        # Injeção somente de ambiente e serviços simulados.
        with mock.patch.object(nfe, "INTEGRACAO_SEFAZ_HABILITADA", True), mock.patch.object(
            nfe, "ARQUIVO_NSU", str(self.ckp)
        ), mock.patch.object(
            nfe, "ARQUIVO_GUARDA_NSU", str(self.guard)
        ), mock.patch.dict(
            sys.modules, {"nsu_guard": nsu_guard}
        ), mock.patch.object(
            nfe.time, "sleep"
        ):
            return nfe.consultar_dfe_ambiente_nacional(
                con, "00123456000199", inicial, str(self.pasta)
            )

    def test_137_bloqueia_por_65_minutos(self):
        self.assertTrue(nsu_guard.registrar_resultado(self.guard, "137", "10", "10", agora=HORA))
        with self.assertRaisesRegex(RuntimeError, "suspensa"):
            nsu_guard.verificar_intervalo(self.guard, agora=HORA + timedelta(minutes=64))
        nsu_guard.verificar_intervalo(self.guard, agora=HORA + timedelta(minutes=65))

    def test_656_bloqueia(self):
        self.assertTrue(nsu_guard.registrar_resultado(self.guard, "656", "10", "20", agora=HORA))
        with self.assertRaisesRegex(RuntimeError, "656"):
            nsu_guard.verificar_intervalo(self.guard, agora=HORA)

    def test_138_no_max_nsu_bloqueia(self):
        self.assertTrue(nsu_guard.registrar_resultado(self.guard, "138", "00011", "11", agora=HORA))
        self.assertEqual(nsu_guard.ler_estado(self.guard)["cstat"], "138")

    def test_138_intermediario_nao_bloqueia(self):
        self.assertFalse(nsu_guard.registrar_resultado(self.guard, "138", "10", "20", agora=HORA))
        self.assertEqual(nsu_guard.ler_estado(self.guard), {})

    def test_estado_corrompido_bloqueia_nova_consulta(self):
        self.guard.write_text("{corrompido")
        with self.assertRaisesRegex(RuntimeError, "ilegível"):
            nsu_guard.verificar_intervalo(self.guard)

    def test_estado_nsu_invalido_informa_avisos_sem_acessar_sefaz(self):
        self.ckp.write_text('{"ultimo_nsu": "inválido"}')
        dado = nsu_guard.diagnosticar(
            self.ckp, self.guard, False, "", "/nao/existe/pfx", ""
        )
        self.assertEqual(dado["status"], "SOMENTE_DIAGNOSTICO")
        self.assertEqual(dado["consultas_sefaz_realizadas"], 0)
        self.assertEqual(dado["checkpoint_nsu"], None)
        self.assertTrue(any("Checkpoint NSU inválido" in a for a in dado["avisos"]))

    def test_retorno_137_grava_guarda_sem_nova_consulta(self):
        con = FakeCon([resposta("137", ult="000000000000010", max_nsu="000000000000010")])
        resultado = self._executar_consulta(con)
        self.assertEqual(resultado, 10)
        self.assertEqual(len(con.chamadas), 1)
        self.assertTrue(self.guard.is_file())
        self.assertEqual(nsu_guard.ler_estado(self.guard)["cstat"], "137")

    def test_retorno_138_grava_xml_e_checkpoint_a_cada_pagina(self):
        con = FakeCon([resposta("138", ult="000000000000010", max_nsu="000000000000010", doc=XML_NOTA)])
        resultado = self._executar_consulta(con)
        self.assertEqual(resultado, 10)
        self.assertEqual(json.loads(self.ckp.read_text())["ultimo_nsu"], 10)
        self.assertTrue((self.pasta / (CHAVE + "-nfe.xml")).is_file())
        self.assertEqual(len(con.chamadas), 1)

    def test_erro_apos_primeira_pagina_nao_regride_checkpoint(self):
        con = FakeCon([
            resposta("138", ult="000000000000010", max_nsu="000000000000020", doc=XML_NOTA),
            resposta("999", ult="000000000000010", max_nsu="000000000000020"),
        ])
        resultado = self._executar_consulta(con)
        self.assertEqual(resultado, 10)
        self.assertEqual(json.loads(self.ckp.read_text())["ultimo_nsu"], 10)
        self.assertEqual([c["nsu"] for c in con.chamadas], [0, 10])

    def test_erro_gravando_checkpoint_impede_pagina_seguinte(self):
        con = FakeCon([
            resposta("138", ult="000000000000010", max_nsu="000000000000020", doc=XML_NOTA),
            resposta("138", ult="000000000000020", max_nsu="000000000000020", doc=XML_NOTA),
        ])
        with mock.patch.object(nfe, "salvar_ultimo_nsu", side_effect=OSError("erro de escrita")):
            with self.assertRaisesRegex(OSError, "erro de escrita"):
                self._executar_consulta(con)
        self.assertEqual(len(con.chamadas), 1)

    def test_nsu_sem_avanco_nao_consulta_indefinidamente(self):
        con = FakeCon([
            resposta("138", ult="000000000000000", max_nsu="000000000000020", doc=XML_NOTA),
            resposta("138", ult="000000000000001", max_nsu="000000000000020"),
        ])
        self.assertEqual(self._executar_consulta(con), 0)
        self.assertEqual(len(con.chamadas), 1)


if __name__ == "__main__":
    unittest.main()
