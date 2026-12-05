-- AI travel planner schema. Idempotent: safe to run repeatedly.

CREATE TABLE IF NOT EXISTS trips (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title                 TEXT NOT NULL,
  destination           TEXT NOT NULL,          -- as shown to the user, e.g. "Lisbon, Portugal"
  destination_place_id  TEXT,                   -- Google place ID, when known
  start_date            DATE,                   -- NULL when the dates are flexible
  days                  SMALLINT NOT NULL CHECK (days BETWEEN 1 AND 14),
  travelers             SMALLINT NOT NULL CHECK (travelers BETWEEN 1 AND 12),
  budget                NUMERIC(12, 2) NOT NULL CHECK (budget > 0),
  currency              CHAR(3) NOT NULL,
  preferences           JSONB NOT NULL,         -- { interests, pace, notes }
  plan                  JSONB NOT NULL,         -- generated itinerary, checked against Google Maps
  model                 TEXT,                   -- OpenAI model that wrote the plan
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trips_created_at_idx ON trips (created_at DESC);
