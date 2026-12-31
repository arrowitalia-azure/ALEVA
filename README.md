# ALEVA — Il tuo stile. Il tuo mondo.

Applicazione indipendente, mobile-first, in Alpha ad accesso **riservato**. Il sito può essere pubblico, ma account e dati restano riservati. Non modifica Azure News Hub e non è collegata al suo workflow di pubblicazione.

## Architettura e struttura

- `src/`: React, TypeScript e Vite; CSS con variabili per tema chiaro/scuro, dizionario italiano/inglese, sessione e interfaccia responsive. Nessun dato dimostrativo.
- `src/lib/`: client Supabase, operazioni di guardaroba e immagini, filtri.
- `supabase/migrations/`: schema PostgreSQL, vincoli, funzione transazionale per outfit, RLS e bucket privato. API e Storage sono forniti direttamente da Supabase; non esiste un server ALEVA separato.

La Fase 1 comprende profilo, login riservato, categorie e capi CRUD, immagini originali private, filtri, dettagli, builder 2D ordinabile e salvataggio degli outfit. Per aggiungere un capo basta una foto oppure un nome; tutti gli altri dettagli sono facoltativi. Si può scegliere una foto esistente oppure scattarne una con la fotocamera, previo consenso del browser; l'accesso alla fotocamera richiede un contesto sicuro (HTTPS o localhost). Il contatore di utilizzo è modificabile manualmente e può essere sconosciuto: creare un outfit **non** registra un capo indossato. Il campo per l'immagine elaborata è predisposto nello schema, ma non viene generato o modificato dalla UI.

Il primo blocco della Fase 2 aggiunge la scheda Meteo: meteo attuale e previsioni giornaliere Open-Meteo per una città cercata oppure per la posizione GPS, richiesta solo premendo il pulsante e previa autorizzazione del browser (HTTPS o localhost). Una città selezionata è temporanea; il pulsante GPS permette di tornare alla posizione corrente. Nessuna posizione è salvata in ALEVA o Supabase. La ricerca invia il testo a Open-Meteo, mentre la richiesta meteo invia le coordinate a Open-Meteo; non vengono effettuate richieste meteo automatiche all'apertura.

Il blocco armocromia permette di scegliere, cambiare o rimuovere manualmente una delle quattro stagioni. Colori, alternative e abbinamenti sono esempi orientativi e personali, non regole da seguire. La scelta è salvata nel profilo privato dell'utente ed è protetta dalle stesse policy RLS. Prima di usare questa funzione occorre applicare la migration `202612290001_color_season.sql` al database autorizzato; senza migration la scheda mostra un errore, senza bloccare le altre funzioni.

È predisposto, **disattivato per impostazione predefinita**, un suggerimento facoltativo da selfie tramite Supabase Edge Function e Microsoft Azure OpenAI. Il selfie viene inviato solo previo consenso esplicito; il suggerimento può essere incerto e non viene salvato senza conferma. Non sostituisce una consulenza professionale. Configurazione, costi, privacy e verifiche indispensabili prima dell'attivazione sono descritti in [docs/configurazione.md](docs/configurazione.md); nessun servizio viene abilitato dalla sola presenza del codice.

L'armadio 3D è una vista navigabile nel browser, con ante apribili e i capi e le scarpe esistenti mostrati tramite le foto originali. Le foto non diventano modelli tridimensionali. I capi sono consultabili a pagine anche dall'elenco accessibile, che rimane disponibile se WebGL non funziona; i dettagli e le modifiche usano le funzioni già esistenti. Non vengono aggiunti servizi AI né dati al database.

Il riconoscimento assistito dei capi da una nuova foto è predisposto e **disattivato per impostazione predefinita**. Con consenso esplicito può proporre tipo, colore e possibile materiale; non salva automaticamente i risultati né sovrascrive i campi compilati. Il materiale è solo indicativo e non viene salvato. Privacy, quote separate e prerequisiti per una eventuale attivazione sono in [docs/configurazione.md](docs/configurazione.md).

## Schema e sicurezza

`aleva_profiles` è collegato a `auth.users`; `aleva_categories`, `aleva_garments`, `aleva_outfits` e `aleva_outfit_items` hanno ciascuno `user_id`. I riferimenti compositi impediscono di associare categorie, capi o outfit appartenenti a utenti diversi. Le policy RLS richiedono **sia** `auth.uid() = user_id` **sia** la presenza dell'utente in `aleva_private.alpha_admins` oppure `aleva_private.alpha_users`. Le allowlist sono inizialmente vuote e non sono accessibili ai ruoli anonimo o autenticato. Gli utenti ordinari non ottengono privilegi amministrativi. La funzione di controllo usa un percorso di ricerca fisso e non espone le allowlist. La creazione di un outfit e delle relative righe è atomica; le FK verificano anche la proprietà dei capi.

Il bucket `aleva-wardrobe` non è pubblico: le policy richiedono Alpha e una cartella iniziale corrispondente all'UUID dell'utente. Il client carica JPEG/PNG/WebP fino a 5 MiB con nomi casuali e usa URL firmati temporanei (validi un'ora, rinnovati ogni 45 minuti). Chi possiede un URL firmato può usarlo fino alla scadenza: non condividerlo. La rimozione/sostituzione dell'immagine avviene dopo il salvataggio del database; un eventuale errore di pulizia viene mostrato e richiede la rimozione manuale dell'oggetto orfano da Storage. La disabilitazione dell'account e l'eventuale cancellazione dei file Storage devono essere gestite dall'amministratore.

L'Alpha è protetta da RLS anche se un utente accede direttamente alle API; nascondere la UI non è la barriera di sicurezza. Le chiavi `service_role`, secret e credenziali database bypassano RLS e non devono mai essere inserite nel frontend o nel repository. Le policy non proteggono altri eventuali progetti, bucket o tabelle esistenti in Supabase.
Le istruzioni per utenti, Supabase e GitHub Pages sono in [docs/configurazione.md](docs/configurazione.md).
