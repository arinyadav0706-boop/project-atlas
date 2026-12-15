-- Customize Home (ADR-0068, 02_home BR-26): one layout per person, row order
-- and hidden panels as a small JSON document. A new table only; nothing
-- existing changes. Reset is a soft delete (deletedAt).
-- CreateTable
CREATE TABLE "home_layouts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "layout" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "home_layouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "home_layouts_userId_key" ON "home_layouts"("userId");

-- AddForeignKey
ALTER TABLE "home_layouts" ADD CONSTRAINT "home_layouts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
