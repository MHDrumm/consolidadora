"""Resguardo local da distribuição DF-e (NSU), sem agendador nem SEFAZ.

Regras cautelosas para preparar futuras consultas controladas:
- parar após cStat=137, 656 ou quando ultNSU == maxNSU;
- aguardar ao menos 65 minutos antes de outra consulta por NSU;
- persistir o bloqueio e falhar fechado se seu estado estiver ilegível.

Não inicia conexões nem habilita a SEFAZ. O guarda não substitui uma
coordenação entre computadores/sistemas diferentes para o mesmo CNPJ.
"""
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

ESPERA_MINUTOS = 65


def _agora_utc(agora=None):
    valor = agora or datetime.now(timezone.utc)
    if valor.tzinfo is None:
        raise ValueError("Data/hora de NSU deve ter fuso horário")
    return valor.astimezone(timezone.utc)


def ler_estado(caminho):
    arquivo = Path(caminho)
    if not arquivo.exists():
        return {}
    try:
        dado = json.loads(arquivo.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise RuntimeError("Estado de restrição NSU ilegível; não consultar SEFAZ: " + str(arquivo)) from exc
    if not isinstance(dado, dict):
        raise RuntimeError("Estado NSU inválido: esperado objeto JSON")
    if dado and ("proxima_consulta_utc" not in dado or "cstat" not in dado):
        raise RuntimeError("Estado NSU incompleto; revisar manualmente antes de consultar")
    if "proxima_consulta_utc" in dado:
        try:
            proxima = datetime.fromisoformat(dado["proxima_consulta_utc"])
            if proxima.tzinfo is None:
                raise ValueError("sem fuso")
        except (ValueError, TypeError, KeyError) as exc:
            raise RuntimeError("Data de bloqueio NSU inválida") from exc
    return dado


def verificar_intervalo(caminho, agora=None):
    """Falha fechada antes de consultar NSU se houver janela de espera."""
    estado = ler_estado(caminho)
    proxima = estado.get("proxima_consulta_utc")
    if proxima and _agora_utc(agora) < datetime.fromisoformat(proxima).astimezone(timezone.utc):
        raise RuntimeError(
            f"Consulta NSU suspensa até {proxima} (último cStat={estado.get('cstat')})."
        )
    return estado


def registrar_resultado(caminho, cstat, ult_nsu=None, max_nsu=None, agora=None):
    """Persistir bloqueio após resposta terminal, sem interferir em retornos intermediários."""
    terminal = str(cstat) in ("137", "656") or (
        str(cstat) == "138"
        and ult_nsu is not None and max_nsu is not None
        and str(ult_nsu).strip().isdigit() and str(max_nsu).strip().isdigit()
        and int(ult_nsu) == int(max_nsu)
    )
    if not terminal:
        return False
    proxima = (_agora_utc(agora) + timedelta(minutes=ESPERA_MINUTOS)).isoformat()
    conteudo = {
        "cstat": str(cstat),
        "proxima_consulta_utc": proxima,
        "ult_nsu": str(ult_nsu or ""),
        "max_nsu": str(max_nsu or ""),
    }
    destino = Path(caminho)
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporario = destino.with_name(destino.name + ".tmp")
    try:
        with temporario.open("w", encoding="utf-8") as arquivo:
            json.dump(conteudo, arquivo, ensure_ascii=False, indent=2)
            arquivo.flush()
            os.fsync(arquivo.fileno())
        os.replace(temporario, destino)
    finally:
        temporario.unlink(missing_ok=True)
    return True


def diagnosticar(arquivo_nsu, arquivo_cooldown, sefaz_habilitada, cnpj, certificado, senha):
    """Checklist somente local para preparar consulta por NSU. Sem dados sensíveis."""
    checkpoint = Path(arquivo_nsu)
    ultimo_nsu = None
    avisos = []
    if checkpoint.exists():
        try:
            conteudo = json.loads(checkpoint.read_text(encoding="utf-8"))
            valor = conteudo["ultimo_nsu"]
            if isinstance(valor, bool) or not str(valor).isdigit() or int(valor) < 0:
                raise ValueError("não numérico")
            ultimo_nsu = int(valor)
        except (OSError, ValueError, TypeError, KeyError) as exc:
            avisos.append("Checkpoint NSU inválido: exige revisão manual")
    else:
        avisos.append("Checkpoint NSU ausente: revisar ponto inicial e histórico externo")

    try:
        estado = ler_estado(arquivo_cooldown)
    except RuntimeError:
        estado = None
        avisos.append("Controle de intervalo NSU inválido: bloqueia futuras consultas")

    if not cnpj or len(cnpj) != 14 or not cnpj.isdigit():
        avisos.append("CNPJ_DESTINATARIO ausente ou inválido")
    if not certificado or not Path(certificado).is_file():
        avisos.append("CERTIFICADO_PFX não localizado")
    if not senha:
        avisos.append("SENHA_CERTIFICADO não configurada")
    if not sefaz_habilitada:
        avisos.append("Consulta fiscal não iniciada nesta execução; use --atualizar-nfe com autorização manual")

    if estado is not None:
        try:
            verificar_intervalo(arquivo_cooldown)
        except RuntimeError:
            avisos.append("Janela de espera NSU em vigor")
    return {
        "status": "SOMENTE_DIAGNOSTICO",
        "consultas_sefaz_realizadas": 0,
        "sefaz_habilitada": bool(sefaz_habilitada),
        "checkpoint_nsu": ultimo_nsu,
        "ultimo_cstat": estado.get("cstat") if estado else None,
        "proxima_consulta_utc": estado.get("proxima_consulta_utc") if estado else None,
        "avisos": avisos,
        "agendamento_instalado_por_este_script": False,
    }
