# Migración a TailwindCSS + Sistema de Roles de Usuario

## Contexto

Dos cambios principales:
1. **Reemplazar CSS custom con TailwindCSS v3** (via CDN, sin build step)
2. **Sistema de autenticación con 3 roles**: Administrador, Editor, Solo Lectura

## Proposed Changes

### 1. TailwindCSS Migration

#### [MODIFY] [base.html](file:///c:/Users/JeanPaulCardozoDiaz/Downloads/simulator-operations/templates/base.html)
- Reemplazar `<link rel="stylesheet" href="/static/css/style.css">` con `<script src="https://cdn.tailwindcss.com"></script>` + configuración de tema inline
- Reescribir **todas** las clases CSS a clases Tailwind (cards, KPIs, buttons, forms, modals, badges, tables, timeline, etc.)
- Agregar tab de "Usuarios" visible solo para admin
- Agregar login screen y header con info de usuario/rol

#### [MODIFY] [style.css](file:///c:/Users/JeanPaulCardozoDiaz/Downloads/simulator-operations/static/css/style.css)
- Reducir a solo las animaciones y estilos custom que Tailwind no cubre (keyframes, tab-panel show/hide, spinner)

#### [MODIFY] [app.js](file:///c:/Users/JeanPaulCardozoDiaz/Downloads/simulator-operations/static/js/app.js)
- Actualizar todas las clases CSS generadas dinámicamente en JS (kpiCard, statusBadge, frenteBadge, alerts, timeline, ranking, worker cards, etc.) a clases Tailwind
- Agregar funciones de login/logout y manejo de sesión
- Agregar funciones para gestión de usuarios (CRUD, solo admin)
- Agregar lógica de permisos: ocultar botones de escritura para rol `viewer`

---

### 2. Sistema de Autenticación + Roles

#### [NEW] services/auth.py
- Login con username/password (hashed con bcrypt via hashlib)
- Generación de JWT token con `pyjwt`
- Verificación de token y extracción de rol
- CRUD de usuarios (solo admin)

#### [MODIFY] [api.py](file:///c:/Users/JeanPaulCardozoDiaz/Downloads/simulator-operations/routes/api.py)
- Agregar endpoints: `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/users`, `POST /api/users`, `PUT /api/users/{id}`, `DELETE /api/users/{id}`
- Agregar dependency `get_current_user` que valida JWT del header `Authorization`
- Proteger endpoints de escritura (POST/PUT/DELETE) con roles `admin` o `editor`
- Proteger endpoints de gestión de usuarios con rol `admin`

#### [MODIFY] [requirements.txt](file:///c:/Users/JeanPaulCardozoDiaz/Downloads/simulator-operations/requirements.txt)
- Agregar `PyJWT` y `bcrypt`

#### [MODIFY] [config.py](file:///c:/Users/JeanPaulCardozoDiaz/Downloads/simulator-operations/config.py)
- Agregar `JWT_SECRET`

### Tabla requerida en Supabase

> [!IMPORTANT]
> Se necesita crear esta tabla en tu base de datos Supabase:
> ```sql
> CREATE TABLE public.app_users (
>   id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
>   username text UNIQUE NOT NULL,
>   password_hash text NOT NULL,
>   role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'editor', 'viewer')),
>   nombre text,
>   activo boolean NOT NULL DEFAULT true,
>   created_at timestamptz DEFAULT now()
> );
> ```
> 
> Y un usuario admin inicial:
> ```sql
> -- password: admin123 (bcrypt hash)
> INSERT INTO public.app_users (username, password_hash, role, nombre)
> VALUES ('admin', '$2b$12$LJ3m4ys6Ow8GUfEYL0a0..placeholder..', 'admin', 'Administrador');
> ```
> El hash real se generará con el script de setup.

### Matriz de Permisos

| Acción | Admin | Editor | Viewer |
|---|:---:|:---:|:---:|
| Ver Resumen, Pronósticos, Listas | ✅ | ✅ | ✅ |
| Crear/Editar Asignaciones | ✅ | ✅ | ❌ |
| Crear/Editar Demanda | ✅ | ✅ | ❌ |
| Exportar CSV/JSON | ✅ | ✅ | ✅ |
| Gestionar Usuarios | ✅ | ❌ | ❌ |

---

## Verification Plan

### Automated Tests
1. `pip install -r requirements.txt` — instalar nuevas dependencias
2. `python app.py` — verificar que arranca sin errores
3. Verificar login screen en `http://localhost:8000`
4. Verificar que cada pestaña usa Tailwind correctamente
5. Probar flujo: login → crear usuario → cambiar rol

### Manual Verification
- Verificar que botones de escritura se ocultan para viewer
- Verificar que la pestaña Usuarios solo aparece para admin
