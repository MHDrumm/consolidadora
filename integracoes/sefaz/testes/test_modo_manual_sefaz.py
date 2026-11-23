"""Testes do modo fiscal manual, sem consultas à SEFAZ ou Google."""
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]


def carregar(nome, nome_arquivo):
    spec = importlib.util.spec_from_file_location(nome, ROOT / nome_arquivo)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


nfe = carregar("nfe_manual_teste", "fluxo_nfe_integrado.py")
nsu_guard = carregar("nsu_manual_teste", "nsu_guard.py")


class ModoFiscalManual(unittest.TestCase):
    def setUp(self):
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        self.pasta = Path(td.name)
        self.certificado = self.pasta / "certificado-ficticio.pfx"
        self.certificado.write_bytes(b"NENHUM CERTIFICADO REAL")
        self.nsu = self.pasta / "ultimo_nsu.json"
        self.manifestadas = self.pasta / "chaves_manifestadas.json"
        self.planilhadas = self.pasta / "chaves_planilhadas.json"
        self.cooldown = self.pasta / "controle_intervalo_nsu.json"
        self.nsu.write_text(json.dumps({"ultimo_nsu": 3295}), encoding="utf-8")
        self.manifestadas.write_text(json.dumps({
            "1" * 44: "2026-09-15T10:00:00",
            "2" * 44: {"evento": "Ciencia da Operacao"},
        }), encoding="utf-8")
        self.planilhadas.write_text(json.dumps({
            "2" * 44: {"nf": "123", "relatorio": "modelo.xlsx"},
        }), encoding="utf-8")

        self.env = {
            "SEFAZ_CONSULTA_MANUAL_HABILITADA": "1",
            "SEFAZ_AMBIENTE": "producao",
        }

    def ambiente(self, env=None):
        # Usado somente para preparar o teste local, sem certificado verdadeiro.
        return mock.patch.multiple(
            nfe,
            CNPJ="00123456000199",
            CERTIFICADO_PFX=str(self.certificado),
            SENHA_CERTIFICADO="SENHA_FICTICIA",
            ARQUIVO_NSU=str(self.nsu),
            ARQUIVO_MANIFESTADAS=str(self.manifestadas),
            ARQUIVO_PLANILHADAS=str(self.planilhadas),
            ARQUIVO_GUARDA_NSU=str(self.cooldown),
        )

    def testar_comando(self, env=None, executor=None):
        env = self.env if env is None else env
        with mock.patch.dict(sys.modules, {"nsu_guard": nsu_guard}), mock.patch.dict(
            os.environ, env
        ), self.ambiente(), mock.patch.object(
            nfe, "extrair_cnpj_do_certificado", return_value="00123456000199",
        ), mock.patch.object(
            nfe, "_executar_fluxo_fiscal", side_effect=executor or (lambda: {"teste": "ok"}),
        ) as fake:
            resposta = nfe.main(atualizacao_manual=True)
            return resposta, fake.call_count

    def test_historicos_antigos_com_valores_str_e_dict_aceitos(self):
        resposta, chamadas = self.testar_comando()
        self.assertEqual(resposta, {"teste": "ok"})
        self.assertEqual(chamadas, 1)
        self.assertFalse(nfe.INTEGRACAO_SEFAZ_HABILITADA)
        self.assertTrue(nfe.HOMOLOGACAO)

    def test_falha_se_nao_houver_opt_in(self):
        for env in (
            {"SEFAZ_CONSULTA_MANUAL_HABILITADA": "0", "SEFAZ_AMBIENTE": "producao"},
            {"SEFAZ_CONSULTA_MANUAL_HABILITADA": "1", "SEFAZ_AMBIENTE": "homologacao"},
            {"SEFAZ_CONSULTA_MANUAL_HABILITADA": "1", "SEFAZ_AMBIENTE": ""},
        ):
            with self.subTest(env=env):
                with self.assertRaises(RuntimeError):
                    self.testar_comando(env)
                self.assertFalse(nfe.INTEGRACAO_SEFAZ_HABILITADA)

    def test_ausencia_dos_historicos_bloqueia(self):
        for arquivo in (self.nsu, self.manifestadas, self.planilhadas):
            with self.subTest(arquivo=arquivo.name):
                antes = arquivo.read_bytes()
                arquivo.unlink()
                with self.assertRaisesRegex(RuntimeError, "ausente"):
                    self.testar_comando()
                arquivo.write_bytes(antes)

    def test_nsu_corrompido_nao_reinicia_em_zero(self):
        self.nsu.write_text('{"ultimo_nsu":"erro"}', encoding="utf-8")
        with self.assertRaisesRegex(RuntimeError, "NSU inválido"):
            self.testar_comando()

    def test_historico_corrompido_bloqueia(self):
        self.manifestadas.write_text("não é JSON", encoding="utf-8")
        with self.assertRaisesRegex(RuntimeError, "ilegível"):
            self.testar_comando()

    def test_controles_vazios_bloqueiam(self):
        self.planilhadas.write_text("{}", encoding="utf-8")
        with self.assertRaisesRegex(RuntimeError, "vazios"):
            self.testar_comando()

    def test_cooldown_impede_consulta_fiscal_manual(self):
        self.cooldown.write_text(json.dumps({
            "cstat": "137",
            "proxima_consulta_utc": (
                datetime.now(timezone.utc) + timedelta(minutes=65)
            ).isoformat(),
        }), encoding="utf-8")
        with self.assertRaisesRegex(RuntimeError, "suspensa"):
            self.testar_comando()

    def test_certificado_inconsistente_bloqueia(self):
        with self.ambiente(), mock.patch.dict(os.environ, self.env), mock.patch.object(
            nfe, "extrair_cnpj_do_certificado", return_value="99999999999999"
        ), mock.patch.object(nfe, "_executar_fluxo_fiscal") as execucao:
            with self.assertRaisesRegex(RuntimeError, "CNPJ do certificado"):
                nfe.main(atualizacao_manual=True)
            execucao.assert_not_called()

    def test_flag_fiscal_desliga_apos_excecao(self):
        with self.assertRaisesRegex(RuntimeError, "simulacao falha"):
            self.testar_comando(executor=lambda: (_ for _ in ()).throw(
                RuntimeError("simulacao falha")
            ))
        self.assertFalse(nfe.INTEGRACAO_SEFAZ_HABILITADA)
        self.assertTrue(nfe.HOMOLOGACAO)

    def test_salvar_json_nao_silencia_erro(self):
        destino = self.pasta / "controle.json"
        with mock.patch.object(nfe.os, "replace", side_effect=OSError("disco cheio")):
            with self.assertRaisesRegex(OSError, "disco cheio"):
                nfe.salvar_json(str(destino), {"teste": True})

    def test_comando_sem_args_sefaz_permanece_bloqueado(self):
        self.assertIsNone(nfe.main())
        self.assertFalse(nfe.INTEGRACAO_SEFAZ_HABILITADA)


if __name__ == "__main__":
    unittest.main()
