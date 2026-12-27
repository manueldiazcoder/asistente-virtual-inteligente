# Architecture Decision Records (ADR)

Registro de decisiones de arquitectura del proyecto, en el formato de
Michael Nygard (*Documenting Architecture Decisions*, 2011): cada ADR
captura el **por qué** de una decisión — contexto, alternativas y
consecuencias — no solo el qué. Un ADR aceptado no se edita: si la
opinión cambia, se escribe un ADR nuevo que lo reemplaza.

## Índice

| ADR | Estado | Decisión |
|-----|--------|----------|
| [0001](0001-arquitectura-hexagonal.md) | Aceptado | Arquitectura hexagonal (puertos y adaptadores) |
| [0002](0002-sistema-de-perfiles.md) | Aceptado | Sistema de perfiles para la plantilla genérica |
| [0003](0003-gemini-en-servidor-y-fin-del-byok.md) | Aceptado | Gemini en servidor, fin del BYOK y endpoint único `POST /api/chat` |
| [0004](0004-entorno-contenedorizado.md) | Aceptado | Entorno de desarrollo y ejecución contenedorizados (Devcontainer + Dockerfile) |
| [0005](0005-rate-limit-por-ip.md) | Aceptado | Rate limiting por IP con ventana diaria, Upstash o memoria, fail-open |
| [0006](0006-solo-gemini-free-tier.md) | Reemplazado por ADR-0007 | Solo Gemini free tier: sin otros proveedores LLM |
| [0007](0007-alibaba-reemplaza-a-gemini.md) | Aceptado | Alibaba (Model Studio) como único proveedor LLM: reemplaza al ADR-0006 |

## Convenciones

- Se crean **junto a** la implementación que los respalda (mismo PR de la fase).
- El estado inicial es `Aceptado`; si se descarta, se marca `Reemplazado por ADR-XXXX`.
- Numeración correlativa a 4 dígitos, sin huecos.
