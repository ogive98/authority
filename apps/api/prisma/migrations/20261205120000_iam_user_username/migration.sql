-- Optional login handle for IAM users. Login accepts e-mail or username.
ALTER TABLE "iam_user"
  ADD COLUMN IF NOT EXISTS "username" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "iam_user_username_key" ON "iam_user"("username");
