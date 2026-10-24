-- D341 — pièces jointes de messagerie (GED) + envoi de documents.

ALTER TABLE "msg_message" ADD COLUMN "attachment_document_id" UUID;

CREATE INDEX "msg_message_attachment_document_id_idx" ON "msg_message"("attachment_document_id");

ALTER TABLE "msg_message" ADD CONSTRAINT "msg_message_attachment_document_id_fkey" FOREIGN KEY ("attachment_document_id") REFERENCES "doc_document"("id") ON DELETE SET NULL ON UPDATE CASCADE;
