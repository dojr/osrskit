# Derive daily snapshots from meaningful observations

Keeping only the final state of each day loses changes within a session and makes some corrections impossible. Preserve meaningful observations and their provenance independently of DuckDB files so daily snapshots and analytics can be recomputed on device or in the cloud. Accept the additional storage cost and reduce it through compression and deduplication.
