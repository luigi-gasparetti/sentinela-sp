
import sys
from pathlib import Path

import pandas as pd


MUNICIPIO_SAO_PAULO = "355030"


def main():
	if len(sys.argv) != 2:
		raise SystemExit("Uso: ler-sinan.py <arquivo.parquet>")

	arquivo = Path(sys.argv[1])

	if not arquivo.is_file():
		raise FileNotFoundError(f"Arquivo não encontrado: {arquivo}")

	df = pd.read_parquet(arquivo)

	# Padroniza os nomes das colunas para o formato esperado pelo ETL.
	df.columns = df.columns.str.lower()

	if "id_municip" not in df.columns:
		raise ValueError("Coluna id_municip não encontrada no arquivo.")

	# Filtra pelo município de notificação, não pelo de residência.
	df = df[df["id_municip"].astype(str).str.strip() == MUNICIPIO_SAO_PAULO]

	campos_data = [
		"dt_notific",
		"dt_sin_pri",
		"dt_obito",
		"dt_encerra",
		"dt_digita",
		"dt_invest",
		"dt_soro",
		"dt_ns1"
	]

	for campo in campos_data:
		if campo in df.columns:
			df[campo] = pd.to_datetime(
				df[campo],
				errors="coerce",
			).dt.strftime("%Y-%m-%d")
    

	# Preserva os valores como strings quando já são strings e converte
	# valores ausentes para null no JSON.
	df.to_json(
		sys.stdout,
		orient="records",
		force_ascii=False,
		date_format="iso",
	)


if __name__ == "__main__":
	main()
