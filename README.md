# Organizador de Torneos (Padel)

Monorepo con:
- `backend/`: API Node.js (Express + MySQL + JWT). Usa `mysql2` y Sequelize.
- `web/`: React (React Router + Axios).
- `mobile/`: React Native (Expo) para jugadores.

## Requisitos
- Node.js LTS
- MySQL 8.x

## Backend
1. Crear DB en MySQL (ej.: `padel_tournaments`).
   - Opcional: ejecutar `backend/database/schema.sql` para crear tablas/FKs.
   - Alternativa dev: el backend hace `sequelize.sync()` y crea tablas automáticamente.
   - Si querés que Sequelize intente ajustar la estructura en dev, seteá `DB_SYNC_ALTER=true` en `backend/.env`.
     (En MySQL puede fallar si tu DB acumuló demasiados índices/keys; en ese caso conviene recrear la DB).
2. Copiar variables:
   - `backend/.env.example` -> `backend/.env`
3. Instalar y correr:
   - `cd backend`
   - `npm install`
   - `npm run dev`

Si al iniciar ves un error MySQL tipo "Too many keys specified; max 64 keys allowed" (suele pasar si se acumuló basura de índices en dev), podés limpiar índices duplicados con:
- `npm run db:cleanup-indexes -- --apply`

Endpoints (base `/api`):
- `POST /auth/register`, `POST /auth/login`
- `GET /users/me`
- `GET /users` (admin/organizer)
- `POST /users` (admin: crea usuario y define rol)
- `PATCH /users/:id/role` (admin)
- `GET/POST/PUT/DELETE /tournaments`
- `GET/POST/DELETE /tournaments/:id/registrations`
- `GET /tournaments/:id/groups`
- `POST /tournaments/:id/groups/generate` (asigna equipos inscriptos a grupos)
- `POST /tournaments/:id/groups/schedule` (crea partidos round-robin por grupo)
- `POST /tournaments/:id/standings/recalculate`
- `GET /tournaments/:id/bracket` (lista partidos KO)
- `POST /tournaments/:id/bracket/generate` (genera y persiste la primera ronda KO)
- `POST /tournaments/:id/bracket/advance` (crea la siguiente ronda cuando ya hay ganadores)
- `GET/POST/PUT/DELETE /teams`
- `GET/POST/PUT/DELETE /matches` (soporta `?tournamentId=...`)

Roles:
- Los usuarios registrados con `POST /auth/register` se crean siempre como `player`.
- El `admin` puede crear usuarios y definir su rol vía `POST /users`.
- Para crear el PRIMER `admin` (bootstrap), actualizá el campo `users.role` directamente en MySQL.
- Acciones de administración de torneos (crear/editar/borrar torneos/equipos, inscripciones, generar/schedule grupos, generar/avanzar bracket) requieren rol `admin` o `organizer`.

Convención para fase de grupos:
- Para que los standings por grupo se calculen, cargá partidos de grupo con `round = group:<LETRA>`.
   Ejemplo: `group:A`, `group:B` (coincide con el `name` del grupo).

Disponibilidad y generación de grupos:
- Al generar grupos, el backend intenta agrupar equipos con mayor solapamiento de disponibilidad (mismo día y horas).
- Si cambiás disponibilidades o querés que el algoritmo re-agruppe, volvé a ejecutar "Generar grupos".

Convención para eliminatorias (Bracket KO):
- Los partidos KO se guardan en `matches` con `round = ko:<stage>:<n>`.
   - `stage` puede ser: `round_of_16`, `quarterfinal`, `semifinal`, `final` (según tamaño del bracket).
   - Ejemplo: `ko:quarterfinal:1`
- `POST /tournaments/:id/bracket/generate` elige participantes desde grupos si existen (si no, desde inscripciones).
- `POST /tournaments/:id/bracket/advance` solo puede avanzar una ronda si los partidos previos ya tienen `winnerId`.

## Web
- `cd web`
- `npm install`
- `cp .env.example .env` (opcional)
- `npm run dev`

## Mobile (Expo)
- `cd mobile`
- `npm install`
- `npm start`

> Nota: Configurá la URL del backend:
> - Web: `web/.env` con `VITE_API_URL` (ej.: `http://localhost:3001/api`)
> - Mobile: `mobile/.env` con `EXPO_PUBLIC_API_URL` (en dispositivos reales usá la IP de tu PC)
