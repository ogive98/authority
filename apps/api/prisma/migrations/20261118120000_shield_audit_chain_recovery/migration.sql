-- SHIELD Phase 5/6 — audit hash chain, signed checkpoints, recovery drills.
-- Additive only: nullable columns + new tables, no drops, no data loss.

ALTER TABLE "aud_event" ADD COLUMN "chain_seq" BIGINT,
ADD COLUMN "hash" TEXT,
ADD COLUMN "prev_hash" TEXT;

CREATE TABLE "aud_chain_head" (
    "company_id" UUID NOT NULL,
    "seq" BIGINT NOT NULL DEFAULT 0,
    "hash" TEXT NOT NULL DEFAULT '',
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aud_chain_head_pkey" PRIMARY KEY ("company_id")
);

CREATE TABLE "shd_audit_checkpoint" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "seq" BIGINT NOT NULL,
    "hash" TEXT NOT NULL,
    "signing_key_id" UUID,
    "signature" TEXT,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shd_audit_checkpoint_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shd_recovery_drill" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "backup_id" UUID,
    "status" TEXT NOT NULL,
    "checks_json" JSONB NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(6),
    "created_by_user_id" UUID,

    CONSTRAINT "shd_recovery_drill_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "shd_audit_checkpoint_company_id_seq_idx" ON "shd_audit_checkpoint"("company_id", "seq" DESC);
CREATE INDEX "shd_recovery_drill_company_id_started_at_idx" ON "shd_recovery_drill"("company_id", "started_at" DESC);
CREATE INDEX "aud_event_company_id_chain_seq_idx" ON "aud_event"("company_id", "chain_seq");
