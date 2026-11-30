#!/usr/bin/env bash
# Test automatici del database su un Postgres VUOTO (mai su quello vero).
#
# 1. crea da zero il database $PGDATABASE (default: dsp_test)
# 2. ricrea la parte di Supabase che serve (supabase/ci/shim.sql)
# 3. esegue le migrazioni in ordine; al posto della 0004 (nomi reali, non nel
#    repository) carica dati inventati e un amministratore di prova
#    (supabase/ci/seed_0004_fake.sql)
# 4. PRIMO GIRO: ogni file di supabase/tests subito dopo la sua migrazione,
#    come è stato fatto sul database vero
# 5. SECONDO GIRO: di nuovo tutti i test sul database completo, per scoprire
#    se una migrazione successiva ha rotto qualcosa che prima funzionava
#    (tranne 0001: crea 5 amministratori, quindi vale solo su un database nuovo)
#
# Ogni test termina con un "errore voluto" che contiene l'elenco dei
# risultati (OK / FALLITO) e annulla i dati di prova.
# Lo script esce con errore se una migrazione non va, se un test non arriva
# in fondo o se compare anche un solo FALLITO.
#
# Connessione con le variabili standard di psql: PGHOST, PGPORT, PGUSER, PGPASSWORD.
# Le finte estensioni pg_cron e pg_net (supabase/ci/extensions) devono essere
# già copiate nella cartella delle estensioni del server (lo fa il workflow).
set -uo pipefail

cd "$(dirname "$0")/.."
export PGDATABASE="${PGDATABASE:-dsp_test}"
PSQL=(psql -X -q -v ON_ERROR_STOP=1)
ONLY_FRESH="0001"   # test che valgono solo subito dopo la loro migrazione

if [[ "$PGDATABASE" != *test* ]]; then
  echo "Per sicurezza il nome del database deve contenere 'test' (ora: $PGDATABASE)." >&2
  exit 2
fi

fail=0; checks=0

run_sql() { # file
  local out
  if ! out=$("${PSQL[@]}" -f "$1" 2>&1 >/dev/null); then
    echo "ERRORE in $1:"; echo "$out"; exit 1
  fi
}

run_test() { # file
  local f=$1 name out ok ko
  name=$(basename "$f")
  out=$("${PSQL[@]}" -f "$f" 2>&1)
  ok=$(grep -c '^OK ' <<<"$out")
  ko=$(grep -c '^FALLITO' <<<"$out")
  checks=$((checks + ok + ko))
  if ! grep -q '=== RISULTATO TEST' <<<"$out"; then
    echo "   NON COMPLETATO  $name"
    grep -E 'ERROR|ERRORE' <<<"$out" | sed 's/^/                    /'
    fail=1
  elif [[ "$ko" -gt 0 ]]; then
    echo "   FALLITO         $name ($ok OK, $ko FALLITI)"
    grep '^FALLITO' <<<"$out" | sed 's/^/                    /'
    fail=1
  else
    echo "   OK              $name ($ok)"
  fi
}

echo "== Database $PGDATABASE (ricreato da zero)"
dropdb --if-exists "$PGDATABASE" && createdb "$PGDATABASE" || exit 1

echo "== Strato Supabase"
run_sql supabase/ci/shim.sql

echo "== Migrazioni, ognuna seguita dal suo test"
seeded=0
for f in supabase/migrations/*.sql; do
  n=$(basename "$f" | cut -c1-4)
  if [[ "$n" > "0004" && $seeded -eq 0 ]]; then
    echo "0004 (dati inventati per i test)"
    run_sql supabase/ci/seed_0004_fake.sql
    seeded=1
  fi
  echo "$(basename "$f")"
  run_sql "$f"
  for t in supabase/tests/"${n}"_*.sql; do [[ -f "$t" ]] && run_test "$t"; done
done

echo "== Tutti i test sul database completo"
for t in supabase/tests/*.sql; do
  [[ " $ONLY_FRESH " == *" $(basename "$t" | cut -c1-4) "* ]] && continue
  run_test "$t"
done

echo
if [[ $fail -eq 0 ]]; then echo "Tutti i test superati ($checks controlli)."; else echo "Ci sono test non superati."; fi
exit $fail
