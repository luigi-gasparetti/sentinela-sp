.PHONY: check-years db-up db-schema db-seed db-setup data-update db-status db-down demo-setup demo-api demo-down
.NOTPARALLEL: db-setup data-update

check-years:
	$(if $(strip $(ANOS)),,$(error Informe ANOS, por exemplo: make data-update ANOS=2025-2026))

db-up:
	docker compose up -d --wait

db-schema: db-up
	npm run db:push -w @sentinela/api

db-seed: db-schema
	npm run db:seed -w @sentinela/api

db-setup: check-years db-schema
	$(MAKE) data-update ANOS="$(ANOS)"

data-update: check-years db-up
	npm run etl:arboviroses -w @sentinela/api -- --anos $(ANOS)
	npm run etl:facilities -w @sentinela/api
	npm run db:refresh-notifications -w @sentinela/api

db-status:
	docker compose ps

db-down:
	docker compose down

demo-setup:
	npm run demo:setup

demo-api:
	npm run demo:api

demo-down:
	docker compose -p sentinela-sp-demo -f compose.demo.yaml down
