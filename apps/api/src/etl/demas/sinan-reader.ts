import { readFile } from "node:fs/promises";

import type { RegistroBruto } from "./types.ts";

export async function* lerRegistrosSinan(
	caminhoArquivo: string,
): AsyncGenerator<RegistroBruto> {
	const conteudo = await readFile(caminhoArquivo, "utf-8");
	const dados: unknown = JSON.parse(conteudo);

	if (!Array.isArray(dados)) {
		throw new Error("O arquivo do SINAN deve conter uma lista de registros.");
	}

	for (const registro of dados) {
		if (
			registro === null ||
			typeof registro !== "object" ||
			Array.isArray(registro)
		) {
			throw new Error("Registro inválido encontrado no arquivo do SINAN.");
		}

		yield registro as RegistroBruto;
	}
}
