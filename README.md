# ALEVA — Il tuo stile. Il tuo mondo.

Applicazione indipendente, mobile-first, in Alpha **privata**. Non modifica Azure News Hub e non è collegata al suo workflow di pubblicazione.

## Architettura e struttura

- `src/`: React, TypeScript e Vite; CSS con variabili per tema chiaro/scuro, dizionario italiano/inglese, sessione e interfaccia responsive. Nessun servizio AI o dato fittizio.
- `src/lib/`: client Supabase, operazioni di guardaroba e immagini, filtri. La chiave nel browser è esclusivamente quella pubblicabile (anon).
- `supabase/migrations/`: schema PostgreSQL, vincoli, funzione transazionale per outfit, RLS e bucket privato. API e Storage sono forniti direttamente da Supabase; non esiste un server ALEVA separato.

La Fase 1 comprende profilo, login riservato, categorie e capi CRUD, immagini originali private, filtri, dettagli, builder 2D ordinabile e salvataggio degli outfit. Per aggiungere un capo basta una foto oppure un nome; tutti gli altri dettagli sono facoltativi. Si può scegliere una foto esistente oppure scattarne una con la fotocamera, previo consenso del browser; l'accesso alla fotocamera richiede un contesto sicuro (HTTPS o localhost). Il contatore di utilizzo è modificabile manualmente e può essere sconosciuto: creare un outfit **non** registra un capo indossato. Il campo per l'immagine elaborata è predisposto nello schema, ma non viene generato o modificato dalla UI.

## Schema e sicurezza

`aleva_profiles` è collegato a `auth.users`; `aleva_categories`, `aleva_garments`, `aleva_outfits` e `aleva_outfit_items` hanno ciascuno `user_id`. I riferimenti compositi impediscono di associare categorie, capi o outfit appartenenti a utenti diversi. Le policy RLS richiedono **sia** `auth.uid() = user_id` **sia** la presenza dell'utente nella tabella privata `aleva_private.alpha_admins`. L'allowlist è inizialmente vuota e non è modificabile dai ruoli anonimo o autenticato. La funzione di controllo usa un percorso di ricerca fisso e non espone l'allowlist. La creazione di un outfit e delle relative righe è atomica; le FK verificano anche la proprietà dei capi.

Il bucket `aleva-wardrobe` non è pubblico: le policy richiedono Alpha e una cartella iniziale corrispondente all'UUID dell'utente. Il client carica JPEG/PNG/WebP fino a 5 MiB con nomi casuali e usa URL firmati temporanei (validi un'ora, rinnovati ogni 45 minuti). Chi possiede un URL firmato può usarlo fino alla scadenza: non condividerlo. La rimozione/sostituzione dell'immagine avviene dopo il salvataggio del database; un eventuale errore di pulizia viene mostrato e richiede la rimozione manuale dell'oggetto orfano da Storage. La disabilitazione dell'account e l'eventuale cancellazione dei file Storage devono essere gestite dall'amministratore.

L'Alpha è protetta da RLS anche se un utente accede direttamente alle API; nascondere la UI non è la barriera di sicurezza. Le chiavi `service_role`, secret e credenziali database bypassano RLS e non devono mai essere inserite nel frontend o nel repository. Le policy non proteggono altri eventuali progetti, bucket o tabelle esistenti in Supabase.

## Configurazione

Prerequisiti: Node.js 20.19+ o 22.12+, npm e un progetto Supabase dedicato. Usare inizialmente un progetto di test; questa migration crea oggetti nello schema `public` e nel bucket Storage. Non configurare un progetto o credenziali reali nel repository.

1. In Supabase, disabilitare **Allow new users to sign up** nelle impostazioni Authentication e verificare che nessun provider permetta registrazione autonoma. Creare manualmente l'account amministratore con email e password tramite la dashboard/Auth Admin, senza pubblicare credenziali. Limitare provider, redirect URL e impostazioni Auth a quelli effettivamente necessari.
2. Applicare nell'ordine le migration in `supabase/migrations/` tramite Supabase CLI o SQL Editor con privilegi amministrativi. Il bucket viene creato dalla prima migration. Verificare che sia privato e che le policy siano presenti. L'allowlist vuota nega tutti gli utenti.
3. Nel SQL Editor, sostituire l'UUID con l'ID dell'account amministratore appena creato e lanciare:

   ```sql
   insert into aleva_private.alpha_admins (user_id)
   values ('00000000-0000-0000-0000-000000000000');
   ```

   Non usare l'UUID di esempio. Per revocare l'accesso, eliminare la riga dall'allowlist e revocare anche le sessioni Auth secondo le procedure Supabase. Non concedere accesso allo schema privato a ruoli applicativi.
4. Copiare `.env.example` in `.env` **nella root del repository**; impostare `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` con URL e chiave pubblicabile/anon del progetto. Entrambi sono incorporati nel bundle e non sono segreti. Non usare la chiave service role.
5. Dalla root del repository: `npm install`, `npm run dev`. Eseguire `npm test` e `npm run build` per i controlli locali. `supabase/tests/alpha_rls.test.sql` contiene test pgTAP da eseguire con Supabase CLI su un database locale usa-e-getta dopo aver applicato la migration; richiede Supabase locale/Docker e non sostituisce le prove end-to-end.

Senza configurazione valida l'app mostra lo stato di setup e non simula autenticazione o dati. Prima dell'uso, verificare su Supabase di test login dell'amministratore, rifiuto di un altro utente anche via API/Storage, upload e lettura delle immagini, isolamento degli UUID, creazione outfit e revoca. Non pubblicare l'app su hosting pubblico: usare un ambiente di distribuzione privato con ulteriori controlli di accesso; la sola presenza del codice nel browser non è un controllo di accesso.

## Roadmap e limiti

La Fase 1 non implementa AI, analisi o rimozione dello sfondo, meteo, armocromia, acquisti né Virtual Try-On. Roadmap indicativa: consolidare prima provisioning multiutente, ruoli, lifecycle Storage, test di integrazione e policy; valutare poi servizi di stylist e analisi immagini; infine eventuali integrazioni meteo, acquisti e Virtual Try-On. Ogni fase richiede progettazione separata di consenso, privacy, costi, sicurezza e servizi esterni; nessuna è simulata qui.
