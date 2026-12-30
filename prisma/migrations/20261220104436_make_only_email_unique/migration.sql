/*
  Warnings:

  - A unique constraint covering the columns `[Email]` on the table `Users` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "Users_Email_Password_key";

-- CreateIndex
CREATE UNIQUE INDEX "Users_Email_key" ON "Users"("Email");
