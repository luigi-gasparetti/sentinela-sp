
import sys
from pathlib import Path

import pandas as pd


MUNICIPIO_SAO_PAULO = "355030"

CAMPOS_DATA = [
	"dt_notific",
	"dt_sin_pri",
	"dt_obito",
	"dt_encerra",
	"dt_digita",
	"dt_invest",
	"dt_soro",
	"dt_ns1",
]


def ler_arquivo(arquivo: Path) -> pd.DataFrame:
	if not arquivo.is_file():
		raise FileNotFoundError(f"Arquivo não encontrado: {arquivo}")

	df = pd.read_parquet(arquivo)

	# Padroniza os nomes das colunas para o formato esperado pelo ETL.
	df.columns = df.columns.str.lower()

	if "id_municip" not in df.columns:
		raise ValueError(f"Coluna id_municip não encontrada em {arquivo}.")

	# Filtra pelo município de notificação, não pelo de residência.
	df = df[df["id_municip"].astype(str).str.strip() == MUNICIPIO_SAO_PAULO]

	for campo in CAMPOS_DATA:
		if campo in df.columns:
			df[campo] = pd.to_datetime(
				df[campo],
				errors="coerce",
			).dt.strftime("%Y-%m-%d")

	return df


def main():
	if len(sys.argv) < 2:
		raise SystemExit("Uso: ler-sinan.py <arquivo1.parquet> [arquivo2.parquet ...]")

	arquivos = [Path(caminho) for caminho in sys.argv[1:]]

	print("[", end="")

	primeiro = True

	for arquivo in arquivos:
		print(f"Lendo {arquivo.name}...", file=sys.stderr)

		df = ler_arquivo(arquivo)
		registros = df.to_json(
			orient="records",
			force_ascii=False,
			date_format="iso",
		)

		# Remove os colchetes externos para concatenar os arrays.
		registros = registros[1:-1].strip()

		if registros:
			if not primeiro:
				print(",", end="")

			print(registros, end="")
			primeiro = False

	print("]")


if __name__ == "__main__":
	main()
