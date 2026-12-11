CREATE TABLE "iam_recovery_code" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "code_hash" TEXT NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "iam_recovery_code_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "iam_recovery_code_user_id_used_at_idx" ON "iam_recovery_code"("user_id", "used_at");

ALTER TABLE "iam_recovery_code" ADD CONSTRAINT "iam_recovery_code_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "iam_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
