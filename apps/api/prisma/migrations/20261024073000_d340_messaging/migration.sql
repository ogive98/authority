-- D340 — Messagerie 1-à-1 staff ↔ employés / clients.

CREATE TYPE "MsgThreadKind" AS ENUM ('EMPLOYEE', 'CUSTOMER');
CREATE TYPE "MsgSenderKind" AS ENUM ('STAFF', 'EMPLOYEE', 'CUSTOMER');

CREATE TABLE "msg_thread" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "kind" "MsgThreadKind" NOT NULL,
    "employee_id" UUID,
    "customer_id" UUID,
    "subject" TEXT,
    "last_message_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "msg_thread_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "msg_message" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "thread_id" UUID NOT NULL,
    "sender_kind" "MsgSenderKind" NOT NULL,
    "sender_user_id" UUID,
    "sender_name" TEXT,
    "body" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "msg_message_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "msg_thread_company_id_employee_id_key" ON "msg_thread"("company_id", "employee_id");
CREATE UNIQUE INDEX "msg_thread_company_id_customer_id_key" ON "msg_thread"("company_id", "customer_id");
CREATE INDEX "msg_thread_company_id_kind_last_message_at_idx" ON "msg_thread"("company_id", "kind", "last_message_at" DESC);
CREATE INDEX "msg_message_thread_id_created_at_idx" ON "msg_message"("thread_id", "created_at");
CREATE INDEX "msg_message_company_id_created_at_idx" ON "msg_message"("company_id", "created_at" DESC);

ALTER TABLE "msg_thread" ADD CONSTRAINT "msg_thread_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "hr_employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "msg_thread" ADD CONSTRAINT "msg_thread_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "cus_customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "msg_message" ADD CONSTRAINT "msg_message_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "msg_thread"("id") ON DELETE CASCADE ON UPDATE CASCADE;
