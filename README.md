# ¿Quién sos, vos?

Juego para dos personas del Builder Day San Salvador. Un jugador crea una sala y el otro entra con el código. Cada uno tiene una carta secreta. OpenAI interpreta las preguntas y Postgres descarta las cartas según rasgos registrados. Un intento de adivinar termina la partida.

## Vercel

Importá este repositorio con la rama `main`, el preset Vite y la raíz `.`. El comando de compilación es `npm run build` y la salida es `dist`. Configurá `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` antes de compilar. Si las cambiás, volvé a desplegar.

## Supabase

1. Habilitá Anonymous Sign-ins en Authentication.
2. Con la CLI autenticada, ejecutá `supabase link --project-ref TU_PROJECT_REF` y `supabase db push` desde la raíz contra el proyecto del juego.
3. Guardá `OPENAI_API_KEY` en Edge Functions → Secrets. Desplegá con `supabase functions deploy turn --no-verify-jwt`. La función valida el token de usuario con Auth antes de aceptar una jugada.
4. Subí los retratos listos al bucket `portraits`. Guardá la ruta relativa de cada foto en `game_private.cards.portrait`. Usá el nombre verificado en `name`, un objeto de valores booleanos en `traits` y `fixed=true` solo para las siete cartas obligatorias. Las claves de rasgos están en `supabase/functions/turn/index.ts`. Omití un rasgo si no se puede confirmar. No asignes un valor por defecto.

Los originales en `people/` no se suben a Git. La sala admite dos jugadores sin retratos. Para empezar una partida se necesitan 24 cartas revisadas, incluidas las siete fijas. Se eligen otras 17 al azar por partida.

## Desarrollo

Copiá `.env.example` a `.env.local`, completá las dos variables públicas y ejecutá `npm ci` y `npm run dev`. Para probar dos sesiones diferentes, abrí la segunda en otro navegador o en una ventana privada.
