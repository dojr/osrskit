# Refresh current data after GraphQL subscription notifications

Use GraphQL subscriptions to tell connected clients which account data changed. Clients can recover missed notifications by refetching current views, while historical queries run against the selected history store. This avoids maintaining a replay log and per-device sync cursors at the cost of occasionally fetching unchanged data. Revisit incremental sync for individual datasets if measurements justify it.
