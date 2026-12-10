# Guía Práctica en Español — Customer Discovery CRM

Esta guía explica paso a paso cómo usar **Customer Discovery CRM** para ejecutar campañas de *customer discovery* con rigor: outbound **masivo pero sniper** desde tu dominio propio, **acotamiento progresivo de océanos**, entrevistas sin sesgo y cumplimiento estricto de los Terms of Service de Google/Gmail/Gemini y proveedores de correo.

---

## 1. Filosofía: ¿Por qué "Masivo pero Sniper"?

Cuando haces *customer discovery* en frío sin red previa:
- **No puedes mandar spam genérico ("AI slop"):** Destruyes la reputación de tu dominio y nadie responde.
- **No puedes escribir 100% artesanal sin sistema:** Necesitas llegar a `n = 15–30` entrevistas `VALID_SIGNAL` por campaña en semanas, no en años.

El CRM resuelve esto obligando a que **cada contacto tenga un trigger público verificable** (ej. vacante activa, cambio regulatorio, señal operativa) y separando:
1. **Cohortes (`PRIMARY_ICP` vs. `CHANNEL_PARTNER`)**: Las entrevistas con brokers o partners nunca inflan tu denominador de ICP primario.
2. **Idiomas (`ES` + `EN`)**: Puedes correr campañas bilingües (ej. México/España en `ES` y EE. UU./UE en `EN`) dentro del mismo embudo.
3. **Océanos (`BROAD_OCEAN -> SUB_SEGMENT -> WEDGE_COHORT -> SNIPER_BATCH`)**: Empiezas amplio y acotas el mercado con base en datos reales de dolor y conversión.

---

## 2. Primeros Pasos (Modo Seguro `DRY_RUN`)

Por defecto, **`CRM_TRANSPORT=DRY_RUN`**. Ningún comando enviará correos reales hasta que configures explícitamente un dominio secundario verificado y credenciales activas.

```bash
# 1. Instalar dependencias (requiere Node.js >= 24)
npm install
cp .env.example .env

# 2. Inicializar base de datos y cargar campaña de ejemplo
node src/cli.ts init
node src/cli.ts import-sample

# 3. Verificar todo el flujo de punta a punta sin enviar correos reales
npm run verify:dry-run
```

Si ya tienes un directorio de campañas en Markdown (como `discovery/campaigns/` con `CAMP-000`..`CAMP-004`), impórtalo directamente:

```bash
node src/cli.ts import-discovery --dir /ruta/a/discovery
```

---

## 3. Configurar tu Dominio Propio sin Romper los ToS de Google

Antes de cambiar a envío real (`GMAIL_OAUTH2_API` o `CUSTOM_SMTP`):

1. **Usa un dominio secundario dedicado** (ej. `outreach.tudominio.com`), nunca `@gmail.com` / `@outlook.com` ni tu dominio corporativo principal.
2. **Verifica DNS (`SPF`, `DKIM`, `DMARC`)** en tu proveedor de DNS y registra el dominio en el CRM:
   ```bash
   node src/cli.ts domain add --domain outreach.tudominio.com --address "Tu Dirección Física"
   node src/cli.ts domain verify --domain outreach.tudominio.com --spf --dkim --dmarc
   ```
3. **Respeta el calentamiento (*warm-up*) automático:**
   - Días 1–7: máximo `5` correos/día por buzón.
   - Días 8–14: máximo `10` correos/día.
   - Días 15–21: máximo `20` correos/día.
   - Día 22+: hasta `daily_limit` configurado (por defecto `25/día` y `6/hora`).
   - Las pruebas en `DRY_RUN` **no consumen** tu cuota real de warm-up.
4. **Higiene obligatoria del Touch 1:**
   - Cero links externos y cero links de Calendly/Cal.com en el Touch 1.
   - Pie con dirección física e instrucción clara de baja (*"Si prefieres que no vuelva a escribirte, solo dime 'no' y te retiro al instante"*).
   - Cualquier respuesta con *"no"*, *"baja"*, *"no gracias"* o *"unsubscribe"* activa la supresión automática y cancela todos los follow-ups pendientes.

---

## 4. Flujo Diario de Trabajo

1. **Acotar el océano:** Filtra un océano amplio hacia una cohorte concreta por región, idioma, tamaño de empresa, tags o exclusión ITAR/EAR:
   ```bash
   node src/cli.ts ocean narrow --campaign CAMP-001 --parent OCN-... --name "Nearshoring MX T-MEC" --level WEDGE_COHORT --region MX --lang ES
   ```
2. **Previsualizar y despachar secuencias sniper:**
   - Touch 1 (Día 0), Touch 2 (Día 3 mismo hilo), Touch 3 (Día 7 mismo hilo), Touch 4 (Día 14 canal alterno), Touch 5 (Post-llamada pidiendo 2 intros).
   - Si un prospecto responde o agenda entrevista, los follow-ups fríos (Touches 2–4) se bloquean automáticamente.
3. **Registrar entrevistas y evaluar Checkpoint:**
   - Registra `pain_score` (`0–5`), `commitment_level` (`0–5`), `signal_verdict` (`VALID_SIGNAL`, `CONTAMINATED`, `WARM_FAVOR`, `OUT_OF_ICP`) y costo anual del status quo.
   - Ejecuta `node src/cli.ts campaign scorecard --campaign CAMP-001` para verificar si estás en `INSUFFICIENT_SAMPLE`, `HOLD_END_USER_ONLY` (si falta `ECONOMIC_BUYER`), `ITERATE_WEDGE`, `FALSIFY_KILL` o `GO_PROMOTE`.
4. **Revisar diagnósticos y retención de datos (Nivel 3):**
   ```bash
   node src/cli.ts diagnostics
   ```
   Detecta experimentos bajo NDA cuya fecha límite de purga (30 días) esté vencida.

---

## 5. Interfaz Web Local y MCP

- **Dashboard Web Bilingüe (`ES`/`EN`):** Ejecuta `npm run web` y abre `http://127.0.0.1:4310`.
- **Servidor MCP Oficial:** Ejecuta `npm run mcp` para conectar Claude Desktop, Cursor o Gemini CLI (ver [`docs/MCP_INTEGRATION.md`](MCP_INTEGRATION.md)).
