from __future__ import annotations
import argparse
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


def ler_arquivo(arquivo: Path, limite: int | None = None, residencia: str | None = None) -> pd.DataFrame:
	if not arquivo.is_file():
		raise FileNotFoundError(f"Arquivo não encontrado: {arquivo}")

	df = pd.read_parquet(arquivo)

	# Padroniza os nomes das colunas para o formato esperado pelo ETL.
	df.columns = df.columns.str.lower()

	if "id_municip" not in df.columns:
		raise ValueError(f"Coluna id_municip não encontrada em {arquivo}.")

	# Filtra pelo município de notificação, não pelo de residência.
	df = df[df["id_municip"].astype(str).str.strip() == MUNICIPIO_SAO_PAULO]
	if residencia is not None:
		if "id_mn_resi" not in df.columns:
			raise ValueError(f"Coluna id_mn_resi não encontrada em {arquivo}.")
		df = df[df["id_mn_resi"].astype(str).str.strip() == residencia]
	if limite is not None:
		df = df.head(limite)

	for campo in CAMPOS_DATA:
		if campo in df.columns:
			df[campo] = pd.to_datetime(
				df[campo],
				errors="coerce",
			).dt.strftime("%Y-%m-%d")

	return df


def main():
	parser = argparse.ArgumentParser()
	parser.add_argument("--limite", type=int)
	parser.add_argument("--residencia")
	parser.add_argument("arquivos", nargs="+", type=Path)
	args = parser.parse_args()
	if args.limite is not None and args.limite < 1:
		parser.error("--limite deve ser positivo")
	arquivos = args.arquivos
	restantes = args.limite

	print("[", end="")

	primeiro = True

	for arquivo in arquivos:
		print(f"Lendo {arquivo.name}...", file=sys.stderr)

		df = ler_arquivo(arquivo, restantes, args.residencia)
		if restantes is not None:
			restantes -= len(df)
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
		if restantes == 0:
			break

	print("]")


if __name__ == "__main__":
	main()
