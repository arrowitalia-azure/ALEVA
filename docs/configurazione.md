# Configurazione ALEVA

Prerequisiti: Node.js 20.19+ o 22.12+, npm e un progetto Supabase dedicato. Usare inizialmente un progetto di test; le migration creano oggetti nello schema `public` e nel bucket Storage. Non salvare credenziali riservate nel repository.

1. In Supabase Authentication, disabilitare **Allow new users to sign up** e verificare che nessun provider permetta registrazione autonoma. Gli account devono essere creati da un amministratore. La sola esistenza di un account Auth non concede accesso ai dati ALEVA, neanche se il signup viene riattivato accidentalmente.
2. Applicare nell'ordine le migration non ancora applicate in `supabase/migrations/` tramite Supabase CLI o SQL Editor con privilegi amministrativi; non riapplicare quelle già presenti. Per la scelta manuale dell'armocromia è necessaria `202612290001_color_season.sql`: aggiunge un campo opzionale al profilo, protetto dalla policy RLS esistente per il proprietario Alpha. Applicarla solo dopo verifica e autorizzazione sul progetto interessato; senza la migration la scheda armocromia mostra un errore e il resto dell'app resta utilizzabile. Verificare che il bucket `aleva-wardrobe` sia privato e le policy siano presenti. La allowlist parte vuota; gli amministratori già presenti restano abilitati.
3. Per abilitare un utente Auth già creato, copiare il suo UUID dalla dashboard Supabase Authentication e, nel SQL Editor amministrativo, sostituire l'UUID di esempio:

   ```sql
   insert into aleva_private.alpha_users (user_id)
   values ('00000000-0000-0000-0000-000000000000')
   on conflict (user_id) do nothing;
   ```

   Non usare l'UUID di esempio. Ripetere solo per gli account selezionati. Per revocare un utente ordinario, eseguire `delete from aleva_private.alpha_users where user_id = 'UUID-DELL-UTENTE';` nel SQL Editor, sostituendo l'UUID. Se è presente anche in `aleva_private.alpha_admins`, rimuoverlo anche da lì quando si vuole revocarne completamente l'accesso. Revocare inoltre le sessioni Auth secondo le procedure Supabase: gli URL Storage già firmati possono rimanere utilizzabili fino alla scadenza. Non concedere accesso allo schema privato ai ruoli applicativi.
4. Copiare `.env.example` in `.env` **nella root del repository**; impostare `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` con URL e chiave pubblicabile/anon del progetto. Entrambi sono incorporati nel bundle e non sono segreti. Non usare la chiave service role.
5. Dalla root del repository: `npm install`, `npm run dev`; Vite serve l'app sotto `/ALEVA/`. Eseguire `npm test` e `npm run build` per i controlli locali. `supabase/tests/alpha_rls.test.sql` e `supabase/tests/color_season_rls.test.sql` contengono test pgTAP da eseguire con Supabase CLI su un database locale usa-e-getta dopo aver applicato tutte le migration; richiedono Supabase locale/Docker e non sostituiscono le prove end-to-end.

## GitHub Pages

1. In GitHub, aprire **Settings → Secrets and variables → Actions → Variables** e creare le variabili repository `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`, rispettivamente con l'URL HTTPS del progetto e la sua chiave **publishable** o **anon legacy**. Questi valori sono pubblici nel sito generato: non usare né inserire chiavi `secret`, `service_role`, password o credenziali del database. Il workflow rifiuta configurazioni mancanti e chiavi non riconosciute.
2. In **Settings → Pages**, selezionare **GitHub Actions** come source. Il workflow `.github/workflows/pages.yml` esegue test e build e distribuisce su ogni push a `main`; può anche essere lanciato da **Actions → Deploy GitHub Pages → Run workflow** dopo aver configurato le variabili. L'indirizzo previsto è `https://arrowitalia-azure.github.io/ALEVA/`. Il sito e il codice sono pubblici; soltanto gli account esplicitamente autorizzati possono accedere ai dati.
3. In Supabase **Authentication → URL Configuration**, impostare il Site URL su `https://arrowitalia-azure.github.io/ALEVA/` e, se si usano flussi che prevedono redirect, consentire esattamente lo stesso URL nei Redirect URLs, evitando wildcard non necessarie. Il login email/password attuale non richiede redirect. Se in futuro si attivano provider esterni, configurare anche i loro origin e redirect esatti secondo le istruzioni Supabase; non abilitarli senza valutarne registrazione e sicurezza. Gli origin/CORS non sostituiscono RLS.

Senza configurazione valida l'app mostra lo stato di setup e non simula autenticazione o dati. Prima dell'uso, verificare su Supabase di test login dell'amministratore e di un utente abilitato, rifiuto di un account non abilitato anche via API/Storage, upload e lettura delle immagini, isolamento degli UUID, creazione outfit e revoca. La pubblicazione del frontend non è un controllo di accesso: RLS, allowlist e bucket privato devono essere verificati sul progetto effettivamente utilizzato.
