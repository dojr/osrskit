# Serve shared account operations through an independent GraphQL Worker

Web, desktop and mobile need different views of the same character data and ship on different schedules. Deploy the shared API independently of web rendering and let each client select fields from one GraphQL schema. Evolve the schema additively so installed clients can keep issuing older operations without parallel API versions.
