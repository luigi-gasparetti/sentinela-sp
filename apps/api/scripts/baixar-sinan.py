
import argparse
import re
import shutil
import urllib.request
import zipfile
from pathlib import Path

URL_BASE = "https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/SINAN/Dengue/parquet"
PASTA_PROJETO = Path(__file__).resolve().parents[3]
PASTA_DADOS = PASTA_PROJETO / "data" / "raw" / "sinan"


def parquet_valido(caminho: Path) -> bool:
	if not caminho.is_file() or caminho.stat().st_size < 8:
		return False

	with caminho.open("rb") as arquivo:
		inicio = arquivo.read(4)
		arquivo.seek(-4, 2)
		fim = arquivo.read(4)

	return inicio == b"PAR1" and fim == b"PAR1"


def baixar_sinan(ano: int, usar_cache: bool = False) -> Path:
	sufixo = str(ano)[-2:]
	nome_arquivo = f"DENGBR{sufixo}.parquet"
	caminho_parquet = PASTA_DADOS / nome_arquivo
	caminho_zip = PASTA_DADOS / f"{nome_arquivo}.zip.tmp"
	caminho_parquet_temporario = PASTA_DADOS / f"{nome_arquivo}.tmp"

	if usar_cache and parquet_valido(caminho_parquet):
		print(f"Usando Parquet existente de {ano}: {caminho_parquet}")
		return caminho_parquet

	url = f"{URL_BASE}/{nome_arquivo}.zip"
	PASTA_DADOS.mkdir(parents=True, exist_ok=True)

	print(f"Baixando dados de {ano}: {url}")

	try:
		requisicao = urllib.request.Request(
			url,
			headers={"User-Agent": "SentinelaSP/1.0"},
		)

		with urllib.request.urlopen(requisicao, timeout=60) as resposta:
			with caminho_zip.open("wb") as arquivo:
				shutil.copyfileobj(resposta, arquivo)

		with zipfile.ZipFile(caminho_zip) as arquivo_zip:
			if arquivo_zip.testzip() is not None:
				raise ValueError("O arquivo ZIP contém dados corrompidos.")

			membro = next(
				(
					nome for nome in arquivo_zip.namelist()
					if Path(nome).name == nome_arquivo
				),
				None,
			)

			if membro is None:
				raise ValueError(f"{nome_arquivo} não encontrado no ZIP.")

			with arquivo_zip.open(membro) as origem:
				with caminho_parquet_temporario.open("wb") as destino:
					shutil.copyfileobj(origem, destino)

		if not parquet_valido(caminho_parquet_temporario):
			raise ValueError("O arquivo extraído não é um Parquet válido.")

		caminho_parquet_temporario.replace(caminho_parquet)

	except Exception:
		raise
	finally:
		caminho_zip.unlink(missing_ok=True)
		caminho_parquet_temporario.unlink(missing_ok=True)

	print(f"Download concluído: {caminho_parquet}")
	return caminho_parquet


def interpretar_anos(valor: str) -> range:
	if not re.fullmatch(r"\d{4}(-\d{4})?", valor):
		raise ValueError("Informe um ano ou intervalo no formato AAAA ou AAAA-AAAA.")

	partes = [int(parte) for parte in valor.split("-")]

	inicio = partes[0]
	fim = partes[-1]

	if not 2000 <= inicio <= fim <= 2099:
		raise ValueError("O intervalo deve estar entre 2000 e 2099.")

	return range(inicio, fim + 1)


def main():
	parser = argparse.ArgumentParser()
	parser.add_argument("--anos", required=True, help="Ano ou intervalo, por exemplo 2026 ou 2024-2026.")
	parser.add_argument("--usar-cache", action="store_true")
	args = parser.parse_args()

	try:
		anos = interpretar_anos(args.anos)

		for ano in anos:
			baixar_sinan(ano, args.usar_cache)

	except Exception as erro:
		raise SystemExit(f"Falha ao obter dados do SINAN: {erro}") from erro


if __name__ == "__main__":
	main()
