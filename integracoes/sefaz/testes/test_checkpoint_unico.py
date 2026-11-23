"""Regressões offline para checkpoint NSU na rotina fiscal completa."""
import importlib.util
import sys
import types
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("nfe_checkpoints_teste", ROOT / "fluxo_nfe_integrado.py")
nfe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nfe)


class TesteCheckpointUmaVez(unittest.TestCase):
    def setUp(self):
        modulos = {
            "sefaz_tls": types.SimpleNamespace(
                criar_comunicacao_sefaz_tls=lambda *args: mock.Mock()
            ),
            "drive_upload": types.SimpleNamespace(
                integracao_drive_habilitada=lambda: False
            ),
            "sheets_sync": types.SimpleNamespace(
                integracao_sheets_habilitada=lambda: False
            ),
        }
        ctx = mock.patch.dict(sys.modules, modulos)
        ctx.start()
        self.addCleanup(ctx.stop)
        self.valida = mock.patch.object(nfe, "validar_certificado", return_value=True)
        self.valida.start()
        self.addCleanup(self.valida.stop)
        self.cnpj = mock.patch.object(nfe, "CNPJ", "00123456000199")
        self.cnpj.start()
        self.addCleanup(self.cnpj.stop)
        self.criar = mock.patch.object(nfe, "criar_pasta")
        self.criar.start()
        self.addCleanup(self.criar.stop)
        self.renomear = mock.patch.object(nfe, "gerar_relatorio_incremental")
        self.renomear.start()
        self.addCleanup(self.renomear.stop)
        self.manifestar = mock.patch.object(nfe, "completar_notas_pendentes")
        self.manifestar.start()
        self.addCleanup(self.manifestar.stop)

    def _executar(self, leituras, retorno=3296, erro=None):
        with mock.patch.object(
            nfe, "carregar_ultimo_nsu", side_effect=leituras
        ), mock.patch.object(
            nfe, "salvar_ultimo_nsu"
        ) as salvar, mock.patch.object(
            nfe, "consultar_dfe_ambiente_nacional",
            side_effect=erro if erro else None,
            return_value=retorno,
        ) as consultar:
            if erro:
                with self.assertRaises(RuntimeError):
                    nfe._executar_fluxo_fiscal()
            else:
                nfe._executar_fluxo_fiscal()
            return salvar.call_args_list, consultar.call_count

    def test_pagina_ja_salvou_3296_nao_grava_novamente(self):
        chamadas, quantidade = self._executar([3295, 3296])
        self.assertEqual(chamadas, [])
        self.assertEqual(quantidade, 1)

    def test_cstat_137_avancou_sem_pagina_grava_uma_vez(self):
        chamadas, quantidade = self._executar([3295, 3295])
        self.assertEqual(len(chamadas), 1)
        self.assertEqual(chamadas[0].args, (3296,))
        self.assertEqual(quantidade, 1)

    def test_cstat_137_que_nao_avanca_nao_grava(self):
        chamadas, _ = self._executar([3295, 3295], retorno=3295)
        self.assertEqual(chamadas, [])

    def test_falha_https_interrompe_antes_da_manifestacao(self):
        self.manifestar.stop()
        with mock.patch.object(nfe, "completar_notas_pendentes") as manifestar:
            chamadas, quantidade = self._executar(
                [3295], erro=RuntimeError("Falha de validação HTTPS")
            )
            self.assertEqual(chamadas, [])
            self.assertEqual(quantidade, 1)
            manifestar.assert_not_called()

    def test_checkpoint_em_disco_maior_nao_retrocede(self):
        with mock.patch.object(
            nfe, "carregar_ultimo_nsu", side_effect=[3295, 3297]
        ), mock.patch.object(
            nfe, "consultar_dfe_ambiente_nacional", return_value=3296
        ), mock.patch.object(nfe, "salvar_ultimo_nsu") as salvar:
            with self.assertRaisesRegex(RuntimeError, "à frente"):
                nfe._executar_fluxo_fiscal()
            salvar.assert_not_called()


if __name__ == "__main__":
    unittest.main()
