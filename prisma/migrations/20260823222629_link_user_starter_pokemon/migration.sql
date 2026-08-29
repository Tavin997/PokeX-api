-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_starter_pokemon_fkey" FOREIGN KEY ("starter_pokemon") REFERENCES "pokemon"("id") ON DELETE SET NULL ON UPDATE CASCADE;
