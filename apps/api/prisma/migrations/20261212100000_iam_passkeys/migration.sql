-- Passkeys WebAuthn du super-admin unique (accès en ligne via tailnet).

CREATE TABLE "iam_passkey_credential" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "credential_id" TEXT NOT NULL,
    "public_key" BYTEA NOT NULL,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "transports" TEXT,
    "device_label" TEXT NOT NULL,
    "device_type" TEXT,
    "backed_up" BOOLEAN NOT NULL DEFAULT false,
    "last_used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "status" "IamLifecycleStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),

    CONSTRAINT "iam_passkey_credential_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "iam_passkey_credential_credential_id_key" ON "iam_passkey_credential"("credential_id");
CREATE INDEX "iam_passkey_credential_user_id_status_idx" ON "iam_passkey_credential"("user_id", "status");

ALTER TABLE "iam_passkey_credential" ADD CONSTRAINT "iam_passkey_credential_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "iam_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "iam_passkey_enrollment" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_ip" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),

    CONSTRAINT "iam_passkey_enrollment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "iam_passkey_enrollment_token_hash_key" ON "iam_passkey_enrollment"("token_hash");
CREATE INDEX "iam_passkey_enrollment_user_id_used_at_idx" ON "iam_passkey_enrollment"("user_id", "used_at");

ALTER TABLE "iam_passkey_enrollment" ADD CONSTRAINT "iam_passkey_enrollment_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "iam_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "iam_passkey_challenge" (
    "id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "user_id" UUID,
    "enrollment_id" UUID,
    "challenge" TEXT NOT NULL,
    "rp_id" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),

    CONSTRAINT "iam_passkey_challenge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "iam_passkey_challenge_expires_at_idx" ON "iam_passkey_challenge"("expires_at");
