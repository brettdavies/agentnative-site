INSERT INTO anc_telemetry_staging_sink
SELECT
  "EventTimestampMs",
  "EventType",
  "Outcome",
  "ScriptName",
  "ScriptVersion",
  "Exceptions",
  "Logs"
FROM anc_telemetry_staging_stream
WHERE
  "ScriptName" = 'agentnative-site-staging'
