-- Allow Marketing Ingest Report generation to use the persisted MKT job queue.

ALTER TABLE mkt_processing_jobs
  DROP CONSTRAINT IF EXISTS mkt_processing_jobs_categoria_check;

ALTER TABLE mkt_processing_jobs
  ADD CONSTRAINT mkt_processing_jobs_categoria_check
  CHECK (categoria IN (
    'upload',
    'extracao',
    'geracao_estrategia',
    'copy',
    'calendario',
    'export',
    'fbr_click_delivery',
    'report_outputs',
    'mir_generation'
  ));
